"""Solutions Academy: authenticated, same-origin API and private media."""
import json
from decimal import Decimal, InvalidOperation
import asyncio
import logging
import os
import sqlite3
import time
import uuid
import workshop
from contextlib import closing
from pathlib import Path

from aiohttp import web
from aiogram.types import LabeledPrice
from aiogram.utils.web_app import safe_parse_webapp_init_data

ROOT = Path(__file__).resolve().parent
PLANS = [("Старт", 299), ("Практика", 999), ("Студия", 2999)]
MODULES = ["Telegram-боты с ИИ", "Telegram Mini Apps", "Графический дизайн", "Эмодзи и стикеры", "Полезные инструменты"]
DEMO_BLOCKS = [
    {"type": "text", "text": "Демонстрационный урок. Здесь появится материал автора."},
    {"type": "steps", "items": ["Откройте карточку", "Проверьте ответ", "Отметьте урок завершённым"]},
    {"type": "quiz", "text": "Как сохранить результат этого демоурока?", "items": ["Закрыть приложение", "Нажать «Завершить урок»"], "answer": 1},
]
SCHEMA = """
CREATE TABLE IF NOT EXISTS workshop_progress(uid INTEGER, step INTEGER, PRIMARY KEY(uid,step));
CREATE TABLE IF NOT EXISTS receipts(charge TEXT PRIMARY KEY, stars INTEGER, paid_at INTEGER);
CREATE TABLE IF NOT EXISTS sales_settings(id INTEGER PRIMARY KEY, rate TEXT);
CREATE TABLE IF NOT EXISTS orders(charge TEXT PRIMARY KEY, uid INTEGER, tier INTEGER, expires INTEGER);
CREATE TABLE IF NOT EXISTS members(uid INTEGER PRIMARY KEY,name TEXT,manual INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS modules(id INTEGER PRIMARY KEY,title TEXT,position INTEGER,published INTEGER);
CREATE TABLE IF NOT EXISTS lessons(id INTEGER PRIMARY KEY,module INTEGER REFERENCES modules(id),title TEXT,position INTEGER,published INTEGER,blocks TEXT);
CREATE TABLE IF NOT EXISTS library(id INTEGER PRIMARY KEY,title TEXT,category TEXT,description TEXT,blocks TEXT,published INTEGER);
CREATE TABLE IF NOT EXISTS progress(uid INTEGER,lesson INTEGER,seen INTEGER,done INTEGER DEFAULT 0,PRIMARY KEY(uid,lesson));
CREATE TABLE IF NOT EXISTS attempts(id INTEGER PRIMARY KEY,uid INTEGER,lesson INTEGER,task INTEGER,result TEXT,asset TEXT,status TEXT);
CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,owner INTEGER,name TEXT,submission INTEGER);
"""
CATALOG = ROOT/"course_files"/"catalog.json"
BOT_SOURCES = json.loads(CATALOG.read_text(encoding="utf8")) if CATALOG.exists() else []

def database():
    db = sqlite3.connect(os.getenv("ACADEMY_DB", ROOT / "orders.sqlite3"), timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db

def migrate():
    with closing(database()) as db, db:
        db.executescript(SCHEMA)
        db.execute("BEGIN IMMEDIATE")
        if db.execute("PRAGMA user_version").fetchone()[0] == 0:
            for i, title in enumerate(MODULES, 1):
                db.execute("INSERT INTO modules VALUES(?,?,?,1)", (i,title,i))
                db.execute("INSERT INTO lessons VALUES(?,?,?,?,1,?)", (i,i,"Демо · "+title,1,json.dumps(DEMO_BLOCKS,ensure_ascii=False)))
            db.execute("INSERT INTO library VALUES(1,?,?,?,?,1)", ("Демо · чек-лист урока","Чек-листы","Образец карточки библиотеки",json.dumps(DEMO_BLOCKS[:2],ensure_ascii=False)))
            db.execute("PRAGMA user_version=1")
        if db.execute("PRAGMA user_version").fetchone()[0] == 1:
            for table in ("lessons","library"):
                db.execute(f"ALTER TABLE {table} ADD COLUMN min_tier INTEGER NOT NULL DEFAULT 0 CHECK(min_tier BETWEEN 0 AND 2)")
            db.execute("PRAGMA user_version=2")

def entitlement(db, uid):
    row = db.execute("SELECT manual FROM members WHERE uid=?", (uid,)).fetchone()
    manual = row[0] if row else 0
    expiry = db.execute("SELECT MAX(expires) FROM orders WHERE uid=?", (uid,)).fetchone()[0] or 0
    return 0 if manual == -1 else max(expiry,manual)

def owner_id():
    value = os.getenv("COURSE_OWNER_ID", "").strip()
    if value.isascii() and value.isdecimal() and len(value) <= 16 and 0 < int(value) < 2**52:
        return int(value)
    return 0

def is_admin(uid):
    return uid > 0 and uid == owner_id()

def selling():
    return (os.getenv("ACADEMY_SALES") == "1" and bool(os.getenv("COURSE_SUPPORT"))
            and len(BOT_SOURCES)==30 and not getattr(workshop,"SAMPLE",False))

def identity(request):
    if request.app.get("sandbox"):
        return 10001, "Гость демостенда"
    try:
        data = safe_parse_webapp_init_data(request.app["token"],request.headers.get("X-Telegram-Init-Data",""))
        if data.user and -60 <= time.time()-data.auth_date.timestamp() <= 86400:
            return data.user.id,data.user.first_name
    except (ValueError,TypeError,KeyError,AttributeError):
        pass
    raise web.HTTPUnauthorized(text="Откройте академию из Telegram-бота.")

def rows(db,sql,params=()):
    return [dict(r) for r in db.execute(sql,params)]

VISIBLE = " FROM lessons l JOIN modules m ON m.id=l.module WHERE m.published=1 AND l.published=1 "
def lesson(db, lid, tier):
    row = db.execute("SELECT l.*"+VISIBLE+"AND l.id=? AND l.min_tier<=?",(lid,tier)).fetchone()
    if not row:
        raise web.HTTPNotFound(text="Урок снят с публикации.")
    return row

def snapshot(db,uid,tier):
    return {"modules":rows(db,"SELECT * FROM modules WHERE published=1 ORDER BY position,id"),
            "lessons":rows(db,"SELECT l.id,l.module,l.title"+VISIBLE+"AND l.min_tier<=? ORDER BY m.position,m.id,l.position,l.id",(tier,)),
            "progress":rows(db,"SELECT p.* FROM progress p JOIN lessons l ON l.id=p.lesson JOIN modules m ON m.id=l.module WHERE uid=? AND m.published AND l.published AND l.min_tier<=? ORDER BY seen DESC",(uid,tier)),
            "attempts":rows(db,"SELECT lesson,task,status FROM attempts WHERE uid=? ORDER BY id DESC",(uid,))}

def assets_dir():
    return Path(os.getenv("ACADEMY_FILES",ROOT/"private-files"))

def object_store():
    import boto3
    return boto3.client("s3",endpoint_url=os.getenv("ACADEMY_S3_ENDPOINT") or None)

def validate_blocks(blocks):
    if not isinstance(blocks,list) or len(blocks)>100:
        raise ValueError()
    for b in blocks:
        if not isinstance(b,dict) or b.get("type") not in ("text","steps","quiz","sequence","prompt","code","upload","image","video","youtube","link","file"):
            raise ValueError()
        if b["type"] in ("steps","quiz","sequence") and (not isinstance(b.get("items"),list) or not all(isinstance(x,str) for x in b["items"]) or not b["items"]):
            raise ValueError()
        if b["type"]=="quiz" and not (type(b.get("answer")) is int and 0<=b["answer"]<len(b["items"])):
            raise ValueError()
    return json.dumps(blocks,ensure_ascii=False)

async def endpoint(request):
    op=request.match_info["op"]
    if request.method != "POST":
        raise web.HTTPMethodNotAllowed(request.method,["POST"])
    if request.app.get("sandbox") and (request.host.split(":")[0] not in ("127.0.0.1","localhost") or "X-Telegram-Init-Data" not in request.headers):
        raise web.HTTPForbidden()
    uid,name=identity(request)
    admin=is_admin(uid) and not request.app.get("sandbox")
    body=await request.json() if op!="upload" and request.can_read_body else {}
    with closing(database()) as db, db:
        db.execute("INSERT INTO members(uid,name) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET name=excluded.name",(uid,name))
        expires=entitlement(db,uid)
        active=expires>time.time()
        tier=db.execute("SELECT MAX(tier) FROM orders WHERE uid=? AND expires>?",(uid,time.time())).fetchone()[0] or 0
        if op=="sales-report":
            if not admin:raise web.HTTPForbidden()
            return reply(sales_report(db,body))
        if op=="access":
            orders = rows(db, "SELECT tier,MAX(expires) AS until FROM orders WHERE uid=? AND expires>? GROUP BY tier", (uid,time.time())) if active else []
            completed = [r[0] for r in db.execute("SELECT step FROM workshop_progress WHERE uid=? ORDER BY step",(uid,))]
            return reply(dict(admin=admin, active=active, tier=tier if active else -1, orders=orders, completed=completed,
                              demo=bool(request.app.get("sandbox")), sales=selling()))
        if op in ("workshop","check"):
            if not active or tier < 1:
                raise web.HTTPForbidden()
            step = int(body["step"])
            if step not in range(len(workshop.LESSONS)):
                raise web.HTTPBadRequest()
            if op=="workshop":
                return reply(workshop.lesson_data(step))
            correct, explanation = workshop.LESSONS[step][5:7]
            passed = body["answer"] == correct
            if passed:
                db.execute("INSERT OR IGNORE INTO workshop_progress VALUES(?,?)",(uid,step))
            return reply(dict(passed=passed, explanation=explanation))
        if op=="bot-sources":
            if not active or tier < 1:
                raise web.HTTPForbidden()
            return reply(BOT_SOURCES[:30 if tier==2 else 10])
        if op=="course-file":
            files={"emoji":(2,"EmojiStudio-Lite-v2.7.0.zip"),"ava":(1,"AVA-Studio.zip")}
            files["pulse"]=(2,"Pulse-SMM.zip")
            for n,project in enumerate(BOT_SOURCES):
                files["github-"+str(n)]=(1 if n<10 else 2,project["name"])
            key=body.get("project")
            if not isinstance(key,str) or key not in files:
                raise web.HTTPNotFound()
            minimum,filename=files[key]
            if not active or tier < minimum:
                raise web.HTTPForbidden()
            path=ROOT/"course_files"/filename
            if not path.is_file():
                raise web.HTTPNotFound()
            return web.Response(body=path.read_bytes(),content_type="application/zip",headers={
                "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff",
                "Content-Disposition":f'attachment; filename="{filename}"'})
        if op=="start-library":
            if not active:
                raise web.HTTPForbidden()
            from start_library import MATERIALS
            if tier == 2:
                from studio import STUDIO
                return reply({**MATERIALS, **STUDIO})
            return reply(MATERIALS)
        if op=="session":
            return reply(dict(uid=uid,name=name,active=active,expires=expires,admin=admin,demo=bool(request.app.get("sandbox")),sales=selling(),**(snapshot(db,uid,tier) if active else {})))
        if op=="asset":
            asset=db.execute("SELECT * FROM assets WHERE id=?",(request.query.get("id"),)).fetchone()
            if not asset or not (admin or (active and (asset["owner"]==uid if asset["submission"] else published_asset(db,asset["id"],tier)))):
                raise web.HTTPForbidden()
            from aiohttp.helpers import content_disposition_header
            if os.getenv("ACADEMY_S3_BUCKET"):
                db.commit()
                params={"Bucket":os.environ["ACADEMY_S3_BUCKET"],"Key":asset["id"],"ResponseContentDisposition":content_disposition_header("attachment",filename=asset["name"])}
                url=await asyncio.to_thread(lambda:object_store().generate_presigned_url("get_object",Params=params,ExpiresIn=90))
                response=reply({"signedUrl":url})
                response.headers["X-Asset-Delivery"]="signed"
                return response
            return web.FileResponse(assets_dir()/asset["id"],headers={"Cache-Control":"private, no-store","Content-Disposition":content_disposition_header("attachment",filename=asset["name"]), "X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox"})
        if op=="upload":
            submission=request.query.get("submission")=="1"
            if not (active if submission else admin):
                raise web.HTTPForbidden()
            # Release write lock before streaming a potentially large upload.
            db.commit()
            aid=uuid.uuid4().hex
            directory=assets_dir()
            directory.mkdir(parents=True,exist_ok=True)
            path=directory/aid
            try:
                reader=await request.multipart()
                part=await reader.next()
                if not part or not part.filename: raise ValueError()
                count=0
                with path.open("xb") as f:
                    while chunk:=await part.read_chunk():
                        count+=len(chunk)
                        if count>64*1024*1024: raise web.HTTPRequestEntityTooLarge(max_size=64*1024*1024,actual_size=count)
                        f.write(chunk)
                if os.getenv("ACADEMY_S3_BUCKET"):
                    await asyncio.to_thread(lambda:object_store().upload_file(str(path),os.environ["ACADEMY_S3_BUCKET"],aid))
                    path.unlink()
                db.execute("INSERT INTO assets VALUES(?,?,?,?)",(aid,uid,Path(part.filename).name,int(submission)))
            except BaseException:
                path.unlink(missing_ok=True)
                raise
            return reply({"asset":aid})
        if op=="invoice":
            tier=int(body["tier"])
            if tier not in range(len(PLANS)): raise ValueError()
            if active and any(row[0]>=tier for row in db.execute("SELECT tier FROM orders WHERE uid=? AND expires>?",(uid,time.time()))):
                raise web.HTTPConflict(text="Доступ уже открыт")
            if request.app.get("sandbox"):
                db.execute("INSERT INTO orders VALUES(?,?,?,?) ON CONFLICT(charge) DO UPDATE SET expires=excluded.expires",(f"demo-{uid}-{tier}",uid,tier,int(time.time())+2592000))
                return reply({"demo":True})
            if not selling(): raise web.HTTPConflict(text="Продажи откроются после публикации материалов.")
            title,price=PLANS[tier]
            db.commit()
            url=await request.app["bot"].create_invoice_link(title="Solutions School · "+title,description="Доступ на 30 дней",payload=f"academy:{uid}:{tier}",currency="XTR",prices=[LabeledPrice(label=title,amount=price)],provider_token="")
            return reply({"url":url})
        if op=="admin":
            if not admin: raise web.HTTPForbidden()
            return reply(admin_action(db,body))
        if not active: raise web.HTTPForbidden(text="Нужен действующий доступ.")
        if op=="library":
            result=rows(db,"SELECT * FROM library WHERE published AND min_tier<=? ORDER BY title",(tier,))
            for r in result:r["blocks"]=json.loads(r["blocks"])
            return reply(result)
        l=lesson(db,int(body["lesson"]),tier)
        lid=l["id"]
        blocks=json.loads(l["blocks"])
        if op=="lesson":
            db.execute("INSERT INTO progress VALUES(?,?,?,0) ON CONFLICT(uid,lesson) DO UPDATE SET seen=excluded.seen",(uid,lid,time.time()))
            for b in blocks:
                b.pop("answer",None)
                if b["type"]=="sequence": b["items"]=sorted(b["items"])
            return reply({"title":l["title"],"blocks":blocks})
        if op=="attempt":
            idx=int(body["task"])
            if not 0<=idx<len(blocks):raise ValueError()
            b=blocks[idx]
            answer=body.get("answer")
            asset=None
            if b["type"]=="upload":
                asset=body["asset"]
                if not db.execute("SELECT 1 FROM assets WHERE id=? AND owner=? AND submission=1",(asset,uid)).fetchone():raise ValueError()
                status="review"
            elif b["type"] in ("sequence","quiz"):
                status="passed" if answer==(b["items"] if b["type"]=="sequence" else b["answer"]) else "retry"
            else:raise ValueError()
            db.execute("INSERT INTO attempts(uid,lesson,task,result,asset,status) VALUES(?,?,?,?,?,?)",(uid,lid,idx,json.dumps(answer),asset,status))
            return reply({"status":status})
        if op=="complete":
            for i,b in enumerate(blocks):
                if b["type"] in ("quiz","sequence","upload") and not db.execute("SELECT 1 FROM attempts WHERE uid=? AND lesson=? AND task=? AND status='passed'",(uid,lid,i)).fetchone():
                    raise web.HTTPConflict(text="Сначала выполните задания урока и дождитесь проверки загруженной работы.")
            db.execute("INSERT INTO progress VALUES(?,?,?,1) ON CONFLICT(uid,lesson) DO UPDATE SET done=1,seen=excluded.seen",(uid,lid,time.time()))
            return reply({"done":True})
        raise web.HTTPNotFound()

def published_asset(db,aid,tier):
    blocks=rows(db,"SELECT l.blocks"+VISIBLE+" AND l.min_tier<=? UNION ALL SELECT blocks FROM library WHERE published=1 AND min_tier<=?",(tier,tier))
    return any(aid in (b.get("asset"),b.get("poster")) for row in blocks for b in json.loads(row["blocks"]))

def reply(data):
    return web.json_response(data,headers={"Cache-Control":"private, no-store"})

def sales_report(db, body):
    if "rate" in body:
        try:
            rate=Decimal(str(body["rate"]).replace(",","."))
        except InvalidOperation:
            raise ValueError()
        if not rate.is_finite() or not Decimal("0.0001")<=rate<=10000 or rate.as_tuple().exponent < -4:
            raise ValueError()
        db.execute("INSERT OR REPLACE INTO sales_settings VALUES(1,?)",(str(rate),))
    settings=db.execute("SELECT rate FROM sales_settings WHERE id=1").fetchone()
    rate=Decimal(settings[0]) if settings else Decimal(1)
    totals=[dict(label=name,price=price,count=0,stars=0) for name,price in PLANS]
    external={}
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='external_sales'").fetchone():
        external={row["charge"]:row for row in db.execute("SELECT * FROM external_sales WHERE charge IS NOT NULL")}
    buyers=set()
    rub=Decimal(0)
    other={}
    demo=0
    history=[]
    records=db.execute("""SELECT o.*,r.paid_at,r.stars FROM orders o
        LEFT JOIN receipts r ON r.charge=o.charge ORDER BY o.rowid DESC""")
    for row in records:
        charge=row["charge"]
        if charge.startswith("demo-"):
            demo+=1
            continue
        plan=totals[row["tier"]]
        plan["count"]+=1
        buyers.add(row["uid"])
        if charge.startswith("external:"):
            sale=external.get(charge)
            if sale is None:
                amount="Нет суммы"
            else:
                unit=sale["unit"]
                value=Decimal(sale["amount"])
                if unit.upper()=="RUB" and sale["method"]=="card":
                    rub+=value
                else:
                    other[unit]=other.get(unit,Decimal(0))+value
                amount=f"{value} {unit}"
                provider={"send":"@send","xrocket":"@xRocket","ton":"TON Wallet"}.get(sale["method"])
                if provider:
                    amount+=f" · {provider}"
        else:
            amount=row["stars"] if row["stars"] is not None else plan["price"]
            plan["stars"]+=amount
            amount=f"{amount} ⭐"
        if len(history)<20:
            history.append(dict(uid=row["uid"],plan=plan["label"],amount=amount,date=row["paid_at"]))
    return dict(plans=totals,buyers=len(buyers),demo=demo,history=history,
                rub=str(rub),rate=str(rate) if rate else None,
                other={k:str(v) for k,v in other.items()})


def admin_action(db,b):
    action=b.get("action","list")
    if action=="save":
        table=b["table"]
        fields={"modules":["title","position","published"],"lessons":["module","title","position","published","blocks"],"library":["title","category","description","blocks","published"]}[table]
        item=b["item"].copy()
        if table!="modules":
            fields.append("min_tier")
            item.setdefault("min_tier",0)
        if not str(item["title"]).strip():raise ValueError()
        if "blocks" in fields:item["blocks"]=validate_blocks(item["blocks"])
        vals=[item[k] for k in fields]
        if item.get("id"):
            db.execute(f"UPDATE {table} SET "+",".join(k+"=?" for k in fields)+" WHERE id=?",[*vals,item["id"]])
        else:db.execute(f"INSERT INTO {table}("+",".join(fields)+") VALUES("+",".join("?" for _ in vals)+")",vals)
    elif action=="access":
        db.execute("INSERT INTO members(uid,name,manual) VALUES(?,'',?) ON CONFLICT(uid) DO UPDATE SET manual=excluded.manual",(int(b["uid"]),int(time.time())+2592000 if b["grant"] else -1))
    elif action=="review":
        db.execute("UPDATE attempts SET status=? WHERE id=? AND asset IS NOT NULL",("passed" if b["accept"] else "retry",int(b["id"])))
    elif action!="list":raise ValueError()
    pupils=rows(db,"SELECT u.*, (SELECT count(*) FROM progress p WHERE p.uid=u.uid AND done) AS completed FROM members u ORDER BY uid")
    orders=rows(db,"SELECT uid,tier,expires,charge LIKE 'external:%' AS external FROM orders ORDER BY expires DESC")
    counts=rows(db,"SELECT m.title,count(p.uid) AS views FROM modules m LEFT JOIN lessons l ON l.module=m.id LEFT JOIN progress p ON l.id=p.lesson GROUP BY m.id ORDER BY views DESC")
    total=db.execute("SELECT count(*)"+VISIBLE).fetchone()[0]
    completed=db.execute("SELECT count(*) FROM progress p JOIN lessons l ON l.id=p.lesson JOIN modules m ON m.id=l.module WHERE done AND l.published AND m.published").fetchone()[0]
    return {**{k:rows(db,f"SELECT * FROM {k}") for k in ("modules","lessons","library")},"students":pupils,"orders":orders,"reviews":rows(db,"SELECT * FROM attempts WHERE asset IS NOT NULL ORDER BY id DESC"),"popular":counts,"completion":round(100*completed/max(1,total*len(pupils))),"revenue":sum(PLANS[o["tier"]][1] for o in orders if not o["external"]),"conversion":round(100*len({o["uid"] for o in orders})/max(1,len(pupils)))}

@web.middleware
async def errors(request,handler):
    try:return await handler(request)
    except web.HTTPException:raise
    except (ValueError,KeyError,TypeError,IndexError,sqlite3.IntegrityError):
        raise web.HTTPBadRequest(text="Проверьте поля формы.") from None
    except Exception:
        logging.exception("Academy request failed: %s",request.path)
        raise web.HTTPInternalServerError(text="Не удалось выполнить запрос. Повторите попытку.") from None
