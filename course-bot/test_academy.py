import hashlib
import hmac
import json
import os
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock,patch
from urllib.parse import urlencode
from aiohttp.test_utils import TestClient,TestServer
from bot import school_app,paid,approve,admin_panel,start
from academy import database
from contextlib import closing

def signed(uid,stamp=None):
    d={"auth_date":str(stamp or int(time.time())),"user":json.dumps({"id":uid,"first_name":"Test","is_bot":False})}
    secret=hmac.digest(b"WebAppData",b"test-token","sha256")
    d["hash"]=hmac.new(secret,"\n".join(k+"="+d[k] for k in sorted(d)).encode(),hashlib.sha256).hexdigest()
    return urlencode(d)

class AcademyFlow(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.env=patch.dict(os.environ,{"ACADEMY_DB":str(Path(self.tmp.name)/"orders.db"),"ACADEMY_FILES":self.tmp.name,"COURSE_OWNER_ID":"5","ACADEMY_ADMIN_IDS":"7,8","ACADEMY_SALES":"1","COURSE_SUPPORT":"test"})
        self.env.start()
        self.bot=AsyncMock()
        self.bot.create_invoice_link.return_value="https://t.me/test-invoice"
        self.client=TestClient(TestServer(school_app("test-token",self.bot)))
        await self.client.start_server()
    async def asyncTearDown(self):
        await self.client.close()
        self.env.stop()
        self.tmp.cleanup()
    async def post(self,op,uid=7,**body):
        return await self.client.post("/academy-api/"+op,json=body,headers={"X-Telegram-Init-Data":signed(uid)})
    async def test_purchase_access_progress(self):
        for auth in ("invalid",signed(7,int(time.time())-90000)):
            r=await self.client.post("/academy-api/session",headers={"X-Telegram-Init-Data":auth})
            self.assertEqual(r.status,401)
        self.assertEqual((await self.post("lesson",lesson=1)).status,403)
        self.assertEqual((await self.post("admin")).status,403)
        self.assertEqual((await self.post("invoice",tier=0)).status,200)
        self.assertFalse((await (await self.post("session")).json())["active"])
        self.assertEqual(self.bot.create_invoice_link.await_args.kwargs["payload"],"academy:7:0")
        p=SimpleNamespace(invoice_payload="academy:7:0",currency="XTR",total_amount=299,telegram_payment_charge_id="test-charge")
        msg=SimpleNamespace(from_user=SimpleNamespace(id=7),successful_payment=p,answer=AsyncMock())
        q=SimpleNamespace(**vars(p),from_user=msg.from_user,answer=AsyncMock())
        await approve(q);self.assertTrue(q.answer.await_args.kwargs["ok"])
        q.total_amount=1
        await approve(q);self.assertFalse(q.answer.await_args.kwargs["ok"])
        await paid(msg);await paid(msg)
        self.assertEqual((await self.post("invoice",tier=0)).status,409)
        q.total_amount=299
        await approve(q)
        self.assertFalse(q.answer.await_args.kwargs["ok"])
        with closing(database()) as db:self.assertEqual(db.execute("SELECT count(*) FROM orders").fetchone()[0],1)
        self.assertTrue((await (await self.post("session")).json())["active"])
        self.assertEqual((await self.post("lesson",uid=8,lesson=1)).status,403)
        self.assertEqual((await self.post("lesson",lesson=1)).status,200)
        self.assertEqual((await self.post("complete",lesson=1)).status,409)
        self.assertEqual((await (await self.post("attempt",lesson=1,task=2,answer=0)).json())["status"],"retry")
        self.assertEqual((await (await self.post("attempt",lesson=1,task=2,answer=1)).json())["status"],"passed")
        self.assertEqual((await self.post("complete",lesson=1)).status,200)
        self.assertEqual((await (await self.post("session")).json())["progress"][0]["done"],1)
        r=await self.client.post("/academy-api/admin",json={"action":"access","uid":7,"grant":False},headers={"X-Telegram-Init-Data":signed(5)})
        self.assertEqual(r.status,200)
        self.assertEqual((await self.post("library")).status,403)

    async def test_owner_only(self):
        for uid in (7, 5):
            msg = SimpleNamespace(from_user=SimpleNamespace(id=uid), answer=AsyncMock())
            with patch.dict(os.environ, {"COURSE_APP_URL":"https://school.example"}):
                await admin_panel(msg)
            self.assertEqual((await (await self.post("access",uid=uid)).json())["admin"], uid==5)
            if uid==7:
                msg.answer.assert_not_awaited()
                self.assertEqual((await self.post("sales-report",uid=7,rate=10)).status,403)
            else:
                button=msg.answer.await_args.kwargs["reply_markup"].inline_keyboard[0][0]
                self.assertEqual(button.web_app.url,"https://school.example?screen=sales")
            await start(msg,self.bot)
            self.assertEqual(self.bot.set_my_commands.await_count,int(uid==5))
        self.assertEqual(self.bot.set_my_commands.await_args.kwargs["scope"].chat_id,5)
        for value in ("","5,7","0","@owner"):
            with patch.dict(os.environ,{"COURSE_OWNER_ID":value}):
                self.assertEqual((await self.post("sales-report",uid=5)).status,403)
        with patch.dict(os.environ,{"COURSE_OWNER_ID":"10001"}):
            async with TestClient(TestServer(school_app("",sandbox=True))) as demo:
                r=await demo.post("/academy-api/sales-report",json={},headers={"X-Telegram-Init-Data":""})
                self.assertEqual(r.status,403)

    async def test_sales(self):
        self.assertEqual((await self.post("sales-report")).status,403)
        with closing(database()) as db,db:
            db.executemany("INSERT INTO orders VALUES(?,?,?,?)",[("demo-7-0",7,0,50),("real",8,1,50)])
        r=await (await self.post("sales-report",uid=5,rate="1.25")).json()
        self.assertEqual((r["buyers"],r["demo"],r["plans"][1]["stars"],r["rate"]),(1,1,999,"1.25"))
        self.assertEqual((await self.post("sales-report",uid=5,rate=-1)).status,400)

    async def test_course_files(self):
        self.assertEqual((await self.post("course-file",project="emoji")).status,403)
        for tier in range(3):
            with closing(database()) as db,db:
                db.execute("INSERT INTO orders VALUES(?,?,?,?)",(f"test{tier}",7,tier,time.time()+300))
            for key,minimum in [("ava",1),("emoji",2)]:
                res=await self.post("course-file",project=key)
                self.assertEqual(res.status,200 if tier>=minimum else 403)
                if res.status==200:
                    self.assertTrue((await res.read()).startswith(b"PK"))
            self.assertEqual("Emoji Studio Lite" in await (await self.post("start-library")).json(),tier==2)
        self.assertEqual((await self.post("course-file",project="../bot.py")).status,404)

    async def test_bot_catalog(self):
        import io,zipfile,academy
        self.assertEqual(len({a["repo"] for a in academy.BOT_SOURCES}),30)
        for tier,limit in [(0,0),(1,10),(2,30)]:
            with closing(database()) as db,db:
                db.execute("INSERT INTO orders VALUES(?,?,?,?)",(f"bots{tier}",7,tier,time.time()+300))
            catalog=await self.post("bot-sources")
            if tier:self.assertEqual(len(await catalog.json()),limit)
            else:self.assertEqual(catalog.status,403)
            for i,bot in enumerate(academy.BOT_SOURCES):
                res=await self.post("course-file",project=f"github-{i}")
                self.assertEqual(res.status,200 if i<limit else 403)
                if i<limit:
                    data=await res.read()
                    self.assertEqual(hashlib.sha256(data).hexdigest(),bot["hash"])
                    with zipfile.ZipFile(io.BytesIO(data)) as archive:
                        self.assertIsNone(archive.testzip())
                        self.assertTrue(any("license" in n.lower() for n in archive.namelist()))
            self.assertEqual((await self.post("course-file",project="pulse")).status,200 if tier==2 else 403)

    async def test_ton_invoices(self):
        from external_sale import issue, confirm, Decimal
        await self.post("access")
        wallet="EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c"
        amount=Decimal("1.234567891")
        for method,dest in [("ton",wallet),("send","https://t.me/send?start=test"),("xrocket","https://t.me/xrocket?start=test")]:
            code,page=issue(7,1,method,amount,"TON",dest)
            self.assertIn("amount=1234567891&amp;text="+code if method=="ton" else dest,page)
            confirm(code,method+"-test",amount,"TON")
            with self.assertRaises(ValueError):
                confirm(code,method+"-test",amount,"TON")
        report=await (await self.post("sales-report",uid=5)).json()
        self.assertEqual((report["rate"],report["other"],report["plans"][1]["stars"]),("1",{"TON":"3.703703673"},0))
        for method,dest in [("ton",wallet[:-1]+"Q"),("send","https://t.me/other?start=test"),("xrocket","https://example.org/xrocket?start=test")]:
            with self.assertRaises(ValueError):
                issue(7,1,method,amount,"TON",dest)

    async def test_external(self):
        from external_sale import issue, confirm, Decimal
        await self.post("access")
        for method, unit in [("card","RUB"),("crypto","TEST network")]:
            code,_=issue(7,1,method,Decimal("10"),unit,"test")
            with self.assertRaises(ValueError):confirm(code,"abc",Decimal("9"),unit)
            confirm(code,"abc",Decimal("10"),unit)
            with self.assertRaises(ValueError):confirm(code,"abc",Decimal("10"),unit)
            self.assertEqual((await (await self.post("access")).json())["tier"],1)

if __name__=="__main__":unittest.main()
