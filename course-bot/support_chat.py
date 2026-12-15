"""Private conversations between students and school administrators."""
from contextlib import closing
from datetime import datetime, timezone
from pathlib import PurePath
from uuid import UUID

from aiohttp import web

import academy

LIMIT = 10 * 1024 * 1024
FIELDS = "id, operator, body, filename, created"


def register(app):
    with closing(academy.database()) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS support_messages (
            id INTEGER PRIMARY KEY, uid INTEGER NOT NULL, student TEXT NOT NULL,
            operator INTEGER NOT NULL, nonce TEXT NOT NULL, body TEXT NOT NULL,
            filename TEXT NOT NULL, attachment BLOB, created TEXT NOT NULL,
            UNIQUE(uid, operator, nonce))""")
        db.execute("CREATE INDEX IF NOT EXISTS support_history ON support_messages(uid,id)")
    app.router.add_get("/support-api/inbox", inbox)
    app.router.add_get("/support-api/messages", history)
    app.router.add_post("/support-api/messages", send)
    app.router.add_get("/support-api/files/{id}", download)


def conversation(request):
    uid, name = academy.identity(request)
    target = request.query.get("student")
    if target is None:
        return uid, name, False
    if not academy.is_admin(uid):
        raise web.HTTPForbidden()
    return int(target), name, True


async def inbox(request):
    uid, _ = academy.identity(request)
    admin = academy.is_admin(uid)
    with closing(academy.database()) as db:
        chats = academy.rows(db, """SELECT uid,student,MAX(id) AS latest FROM support_messages
            WHERE operator=0 GROUP BY uid ORDER BY latest DESC""") if admin else []
    return academy.reply({"admin": admin, "chats": chats})


async def history(request):
    uid, _, _ = conversation(request)
    with closing(academy.database()) as db:
        messages = academy.rows(db, f"SELECT {FIELDS} FROM support_messages WHERE uid=? AND id>? ORDER BY id LIMIT 100",
                                (uid, int(request.query.get("after", 0))))
    return academy.reply(messages)


async def send(request):
    uid, name, operator = conversation(request)
    if request.headers.get("X-School-Chat") != "1":
        raise web.HTTPForbidden()
    data = await request.multipart()
    values = {}
    attachment = None
    filename = ""
    async for field in data:
        if field.name == "file" and attachment is None:
            filename = PurePath((field.filename or "Файл").replace("\\", "/")).name[:180]
            attachment = bytearray()
            while chunk := await field.read_chunk():
                attachment.extend(chunk)
                if len(attachment) > LIMIT:
                    raise web.HTTPRequestEntityTooLarge(max_size=LIMIT, actual_size=len(attachment))
        elif field.name in ("body", "nonce") and field.name not in values:
            raw = bytearray()
            while chunk := await field.read_chunk():
                raw.extend(chunk)
                if len(raw) > 16000:
                    raise web.HTTPBadRequest()
            values[field.name] = raw.decode()
        else:
            raise web.HTTPBadRequest()
    body = values.get("body", "").strip()
    nonce = str(UUID(values["nonce"]))
    if len(body) > 4000 or not (body or attachment):
        raise web.HTTPBadRequest()
    with closing(academy.database()) as db, db:
        if operator and not db.execute("SELECT 1 FROM support_messages WHERE uid=? AND operator=0", (uid,)).fetchone():
            raise web.HTTPNotFound()
        db.execute("""INSERT INTO support_messages(uid,student,operator,nonce,body,filename,attachment,created)
            VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(uid,operator,nonce) DO NOTHING""",
            (uid, name, int(operator), nonce, body, filename, attachment, datetime.now(timezone.utc).isoformat()))
    return academy.reply({"ok": True})


async def download(request):
    uid, _, _ = conversation(request)
    with closing(academy.database()) as db:
        row = db.execute("SELECT attachment FROM support_messages WHERE uid=? AND id=? AND attachment IS NOT NULL",
                         (uid, int(request.match_info["id"]))).fetchone()
    if not row:
        raise web.HTTPNotFound()
    return web.Response(body=row[0], content_type="application/octet-stream",
                        headers={"Cache-Control":"private, no-store","Content-Disposition":"attachment","X-Content-Type-Options":"nosniff"})
