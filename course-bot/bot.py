import academy
import support_chat
import asyncio
import os
from contextlib import closing
import sqlite3
import time
from pathlib import Path
from urllib.parse import urlencode, urlsplit

from aiogram import Bot, Dispatcher, F
from aiogram.filters import Command, CommandStart
from aiogram.utils.web_app import safe_parse_webapp_init_data
from aiohttp import web
from aiogram.types import BotCommand, BotCommandScopeChat, MenuButtonWebApp, InlineKeyboardButton, InlineKeyboardMarkup, LabeledPrice, WebAppInfo

ROOT = Path(__file__).resolve().parent
PLANS = academy.PLANS
dp = Dispatcher()


async def practice_api(request):
    try:
        body = await request.json()
        session = safe_parse_webapp_init_data(request.app["token"], body["initData"])
    except (ValueError, TypeError, KeyError, AttributeError):
        raise web.HTTPUnauthorized()
    now = int(time.time())
    if not session.user or not -60 <= now - session.auth_date.timestamp() <= 86400:
        raise web.HTTPUnauthorized()
    with closing(database()) as db, db:
        expiry = db.execute("SELECT MAX(expires) FROM orders WHERE uid=? AND expires>?",
                            (session.user.id, now)).fetchone()[0]
        expiry = min(expiry or 0, academy.entitlement(db, session.user.id))
    if expiry <= now:
        raise web.HTTPForbidden()
    return web.json_response({
        "expires": expiry,
        "title": "Свободное окно",
        "question": "Мастер работает с 10:00 до 15:00. Обед с 12:00 до 13:00. Клиенту нужно 90 минут.",
        "answers": {"11:00": "Приём захватит полчаса обеда.",
                    "13:00": "Верно! Приём закончится в 14:30 до конца смены.",
                    "14:00": "Приём закончится в 15:30, после смены."},
        "correct": "13:00",
    }, headers={"Cache-Control": "private, no-store"})


def school_app(token, bot=None, sandbox=False):
    academy.migrate()
    site = ROOT.parent / "course-mini-preview"
    app = web.Application(client_max_size=1024*1024, middlewares=[academy.errors])
    app["bot"] = bot
    app["sandbox"] = sandbox
    app["token"] = token
    support_chat.register(app)
    app.router.add_post("/api/practice", practice_api)
    app.router.add_route("*", "/academy-api/{op}", academy.endpoint)
    app.router.add_get("/", lambda request: web.FileResponse(site / "index.html"))
    app.router.add_static("/", site)
    return app


def school_button(label, screen="home"):
    address = os.getenv("COURSE_APP_URL")
    if not address:
        return None
    url = address + "?" + urlencode({"screen": screen})
    button = InlineKeyboardButton(text=label, web_app=WebAppInfo(url=url))
    return InlineKeyboardMarkup(inline_keyboard=[[button]])


def database():
    return academy.database()


PUBLIC_COMMANDS = [BotCommand(command=name, description=label) for name, label in [
    ("start", "Открыть школу"), ("program", "Программа курса"),
    ("lessons", "Мои материалы"), ("paysupport", "Помощь с оплатой")
]]


@dp.message(Command("admin"), F.chat.type == "private")
async def admin_panel(message):
    if not academy.is_admin(message.from_user.id):
        return
    keyboard = school_button("Открыть продажи", "sales")
    if not keyboard:
        await message.answer("Укажите COURSE_APP_URL в настройках бота.")
        return
    await message.answer("Панель владельца · Продажи и цель на 1 000 000 ₽", reply_markup=keyboard)


@dp.message(CommandStart(), F.chat.type == "private")
async def start(message, bot: Bot):
    await message.answer(
        "Добро пожаловать в Solutions School!\n\n"
        "Старт · 299 Stars — библиотека материалов.\n"
        "Практика · 999 Stars — библиотека, 8 уроков и 10 ботов с GitHub.\n"
        "Студия · 2999 Stars — всё из Практики, 30 ботов GitHub всего, Pulse SMM, Emoji Lite и проверка проекта.\n\n"
        "Доступ на 30 дней. Если вы уже оплатили, откройте школу для продолжения.",
        reply_markup=school_button("Открыть школу"))
    if academy.is_admin(message.from_user.id):
        await bot.set_my_commands(
            [*PUBLIC_COMMANDS, BotCommand(command="admin", description="Панель владельца")],
            scope=BotCommandScopeChat(chat_id=message.from_user.id),
        )


def valid_tier(payment, uid):
    for tier, (_, price) in enumerate(PLANS):
        if payment.invoice_payload in (f"course:{uid}:{tier}", f"academy:{uid}:{tier}") and payment.currency == "XTR" and payment.total_amount == price:
            return tier
    return None


@dp.pre_checkout_query()
async def approve(query):
    tier = valid_tier(query, query.from_user.id)
    ok = tier is not None and academy.selling()
    if ok:
        with closing(database()) as db:
            ok = not (academy.entitlement(db,query.from_user.id)>time.time() and db.execute(
                "SELECT 1 FROM orders WHERE uid=? AND tier>=? AND expires>?",
                (query.from_user.id,tier,time.time())).fetchone())
    await query.answer(ok=ok, error_message=None if ok else "Тариф сейчас недоступен.")


@dp.message(F.successful_payment)
async def paid(message):
    payment = message.successful_payment
    uid = message.from_user.id
    tier = valid_tier(payment, uid)
    if tier is None:
        await message.answer("Платёж требует сверки. Обратитесь в /paysupport.")
        return
    with closing(database()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        previous = db.execute("SELECT MAX(expires) FROM orders WHERE uid=? AND tier=?", (uid, tier)).fetchone()[0] or 0
        until = max(int(time.time()), previous) + 30 * 86400
        inserted=db.execute("INSERT OR IGNORE INTO orders VALUES(?,?,?,?)", (payment.telegram_payment_charge_id, uid, tier, until)).rowcount
        if inserted:
            db.execute("INSERT INTO receipts VALUES(?,?,?)",(payment.telegram_payment_charge_id,payment.total_amount,int(time.time())))
            db.execute("UPDATE members SET manual=0 WHERE uid=? AND manual=-1",(uid,))
    label = "Открыть библиотеку" if tier == 0 else "Открыть курс и библиотеку"
    await message.answer(f"Оплата получена. Тариф «{PLANS[tier][0]}» активен. {label} можно по кнопке ниже.",
                         reply_markup=school_button(label, "welcome"))


@dp.message(Command("lessons"), F.chat.type == "private")
async def lessons(message):
    await message.answer("Все покупки и прогресс доступны в школе.", reply_markup=school_button("Мои материалы"))


@dp.message(Command("paysupport"))
async def support(message):
    await message.answer(os.getenv("COURSE_SUPPORT") or "Контакт поддержки появится к открытию продаж.")


@dp.message(Command("program"))
async def program(message):
    await message.answer("Вайбкодер · 8 уроков\n1. Задача для ИИ\n2. Первый прототип\n3. Как исправлять ошибки\n4. Проверка перед запуском\n5. Из демо в проект\n6. Первая заявка\n7. Запуск по ссылке\n8. Проект в портфолио\n\nПрактика с промптами в чате с ИИ и Codex.",
                         reply_markup=school_button("Посмотреть программу", "program"))


def draft_screen(page):
    parts = (ROOT / "test-course.md").read_text(encoding="utf-8").strip().split("\n## ")
    course = parts[0].strip().removeprefix("# ")
    lessons = [part.partition("\n") for part in parts[1:]]
    def button(text, target):
        return InlineKeyboardButton(text=text, callback_data=f"draft:{target}")

    if page == "index":
        text = f"Тестовая ветка · {course}\n\nВыберите урок."
        rows = [[button(title, i)] for i, (title, _, _) in enumerate(lessons)]
    elif page == "end":
        text = "Тестовая ветка пройдена. Можно вернуться к любому уроку."
        rows = [[button("К оглавлению", "index")]]
    elif page.isdecimal() and int(page) < len(lessons):
        i = int(page)
        title, _, body = lessons[i]
        text = f"Урок {i + 1} из {len(lessons)} · {title}\n\n{body.strip()}"
        nav = [button("Назад", i - 1)] if i else []
        nav.append(button("Дальше", i + 1) if i + 1 < len(lessons) else button("Завершить", "end"))
        rows = [nav, [button("К оглавлению", "index")]]
    else:
        return draft_screen("index")
    return text, InlineKeyboardMarkup(inline_keyboard=rows)


def is_course_tester(uid):
    return str(uid) in os.getenv("COURSE_TESTER_IDS", "").replace(",", " ").split()


@dp.message(Command("testcourse"), F.chat.type == "private")
async def testcourse(message):
    if not is_course_tester(message.from_user.id):
        await message.answer("Это закрытая черновая ветка школы.")
        return
    text, keyboard = draft_screen("index")
    await message.answer(text, reply_markup=keyboard)


@dp.callback_query(F.data.startswith("draft:"))
async def testcourse_page(query):
    if not is_course_tester(query.from_user.id):
        await query.answer("Ветка доступна тестировщикам.", show_alert=True)
        return
    await query.answer()
    text, keyboard = draft_screen(query.data.split(":", 1)[1])
    if query.message.text != text or query.message.reply_markup != keyboard:
        await query.message.edit_text(text, reply_markup=keyboard)


async def main():
    if not os.getenv("COURSE_BOT_TOKEN"):
        raise SystemExit("Для запуска задайте COURSE_BOT_TOKEN.")
    url = urlsplit(os.getenv("COURSE_APP_URL", ""))
    if url.geturl() and (url.scheme != "https" or not url.hostname or url.query or url.fragment):
        raise SystemExit("Укажите публичный HTTPS-адрес витрины в COURSE_APP_URL без параметров.")
    if os.getenv("ACADEMY_SALES")=="1":
        if not (academy.selling() and url.hostname and academy.owner_id()):
            raise SystemExit("Проверьте комплектацию курса, URL, поддержку и COURSE_OWNER_ID владельца.")
        for name in ["Pulse-SMM.zip","AVA-Studio.zip","EmojiStudio-Lite-v2.7.0.zip",*(x["name"] for x in academy.BOT_SOURCES)]:
            if not (ROOT/"course_files"/name).is_file():
                raise SystemExit("Не найден файл курса: "+name)
    async with Bot(os.environ["COURSE_BOT_TOKEN"]) as bot:
        await bot.set_my_commands(PUBLIC_COMMANDS)
        if url.geturl():
            school = url.geturl() + "?" + urlencode({"bot": (await bot.me()).username, "screen": "home"})
            await bot.set_chat_menu_button(menu_button=MenuButtonWebApp(text="Школа", web_app=WebAppInfo(url=school)))
        runner = web.AppRunner(school_app(bot.token, bot))
        await runner.setup()
        try:
            await web.TCPSite(runner, os.getenv("COURSE_BIND","127.0.0.1"), int(os.getenv("PORT") or os.getenv("COURSE_WEB_PORT", "18477"))).start()
            await dp.start_polling(bot)
        finally:
            await runner.cleanup()


if __name__ == "__main__":
    asyncio.run(main())


