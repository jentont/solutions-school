"""Локальная утилита владельца. Счета распространяются только вне Telegram."""
import argparse
import hashlib
import html
import secrets
import time
from contextlib import closing
from decimal import Decimal
from pathlib import Path
import academy


def issue(uid, tier, method, amount, unit, recipient):
    if (uid <= 0 or tier not in range(len(academy.PLANS)) or method not in ("card","crypto")
            or not amount.is_finite() or amount <= 0 or not recipient.strip() or not unit.strip()
            or (method == "card" and unit != "RUB")):
        raise ValueError("Проверьте параметры счёта")
    code = secrets.token_hex(8)
    with closing(academy.database()) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS external_sales(
            code TEXT PRIMARY KEY, uid INTEGER, tier INTEGER, method TEXT,
            amount TEXT, unit TEXT, charge TEXT UNIQUE)""")
        if not db.execute("SELECT 1 FROM members WHERE uid=? AND manual!=-1",(uid,)).fetchone():
            raise ValueError("Сначала ученик должен открыть школу. Проверьте ID и доступ.")
        db.execute("INSERT INTO external_sales VALUES(?,?,?,?,?,?,NULL)",
                   (code,uid,tier,method,str(amount),unit))
    label = "Перевод на карту" if method == "card" else "Перевод в криптовалюте"
    return code, f"""<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Solutions School · {code}</title>
<style>body{{margin:8vh auto;width:min(90%,420px);background:#e5f4ff;color:#092441;font:16px/1.5 system-ui}}
main{{background:white;padding:24px;border-radius:26px;box-shadow:0 12px 40px #09468918;overflow-wrap:anywhere}}
b{{display:block;background:#edf7ff;padding:14px;border-radius:14px}}h1{{line-height:1.15}}</style>
<main>Solutions School · {code}<h1>{academy.PLANS[tier][0]} · 30 дней</h1>
<p>Аккаунт Telegram •••{str(uid)[-4:]}</p>{label}<h2>{amount} {html.escape(unit)}</h2>
<b>{html.escape(recipient)}</b><p>Сверьте получателя и сумму с владельцем школы до перевода. Сообщите ему номер счёта после оплаты. Доступ откроется после ручной проверки поступления.</p></main></html>"""


def confirm(code, reference, amount, unit):
    if not reference.strip():
        raise ValueError("Укажите идентификатор операции")
    with closing(academy.database()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row=db.execute("SELECT * FROM external_sales WHERE code=?",(code,)).fetchone()
        if not row or row["charge"] or Decimal(row["amount"]) != amount or row["unit"] != unit:
            raise ValueError("Счёт отсутствует, закрыт или сумма и единица не совпадают")
        uid,tier=row["uid"],row["tier"]
        if not db.execute("SELECT 1 FROM members WHERE uid=? AND manual!=-1",(uid,)).fetchone():
            raise ValueError("Доступ заблокирован")
        charge="external:"+row["method"]+":"+hashlib.sha256(reference.strip().casefold().encode()).hexdigest()
        if db.execute("SELECT 1 FROM orders WHERE charge=?",(charge,)).fetchone():
            raise ValueError("Повторная операция")
        expiry=db.execute("SELECT MAX(expires) FROM orders WHERE uid=? AND tier=?",(uid,tier)).fetchone()[0]
        db.execute("INSERT INTO orders VALUES(?,?,?,?)",(charge,uid,tier,max(int(time.time()),expiry or 0)+2592000))
        db.execute("INSERT INTO receipts VALUES(?,NULL,?)",(charge,int(time.time())))
        db.execute("UPDATE external_sales SET charge=? WHERE code=?",(charge,code))


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    commands=parser.add_subparsers(dest="action",required=True)
    create=commands.add_parser("issue")
    create.add_argument("uid",type=int)
    create.add_argument("tier",type=int,choices=[0,1,2])
    create.add_argument("method",choices=["card","crypto"])
    verify=commands.add_parser("confirm")
    verify.add_argument("code")
    for group in (create,verify):
        group.add_argument("amount",type=Decimal)
        group.add_argument("unit")
    args=parser.parse_args()
    if args.action=="issue":
        code,page=issue(args.uid,args.tier,args.method,args.amount,args.unit,input("Получатель и реквизиты для перевода: "))
        path=Path.home()/f"school-{code}.html"
        path.write_text(page,encoding="utf8")
        print(path)
    else:
        confirm(args.code,input("ID проверенного поступления из выписки или кошелька: "),args.amount,args.unit)
        print("Доступ выдан на 30 дней")
