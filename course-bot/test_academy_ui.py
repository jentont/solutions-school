"""Optional browser regression. Requires playwright and an installed Edge browser."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from aiohttp.test_utils import TestServer
from playwright.async_api import async_playwright,expect
from bot import school_app

class MobileAcademy(unittest.IsolatedAsyncioTestCase):
    async def test_demo_journey(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ,{"ACADEMY_DB":str(Path(directory)/"demo.db")}):
            async with TestServer(school_app("",sandbox=True)) as server, async_playwright() as pw:
                browser=await pw.chromium.launch(channel=os.getenv("ACADEMY_TEST_BROWSER","msedge"))
                try:
                    page=await browser.new_page(reduced_motion="reduce",viewport={"width":390,"height":844})
                    errors=[]
                    page.on("pageerror",lambda error:errors.append(str(error)))
                    await page.goto(str(server.make_url("/academy.html?screen=learning")))
                    await expect(page.get_by_role("heading",name="Профиль")).to_be_visible()
                    await page.locator("[data-library]").click()
                    await expect(page.get_by_text("Для библиотеки нужен активный доступ.")).to_be_visible()
                    await page.locator("#close").click()
                    await page.locator(".pass-actions [data-open='1']").click()
                    await page.locator("[data-plan='0']").click()
                    for _ in range(5):
                        await page.locator("#slide-next").click()
                    await page.locator("#action").click()
                    await page.get_by_text("Открыть библиотеку",exact=True).click()
                    await expect(page.locator(".shelf-task")).to_have_count(8)
                    await page.locator(".catalog-search").fill("Remotion")
                    await expect(page.locator(".results h2").first).to_be_visible()
                    await page.locator(".catalog-search").fill("")
                    await page.locator("[data-category='0']").click()
                    await expect(page.locator(".shelf-topics a")).to_have_count(9)
                    await page.locator(".shelf-back").click()
                    await page.locator("[data-category='1']").click()
                    await expect(page.locator(".shelf article a")).to_have_count(10)
                    await page.locator(".tabbar [data-open='1']").click()
                    await page.locator("[data-plan='1']").click()
                    await page.locator("#order").click()
                    await page.locator("#action").click()
                    await page.get_by_text("Начать курс",exact=True).click()
                    await page.locator("#outline").click()
                    await page.locator("#details [data-module='1']").click()
                    await expect(page.locator("#details")).not_to_be_visible()
                    await expect(page.locator(".reader > small")).to_have_text("Урок 2 из 8")
                    await page.locator("#outline").click()
                    await page.locator("#details [data-module='0']").click()
                    for index, choice in enumerate([1,0,1,0]*2):
                        await expect(page.locator(".reader > small")).to_have_text(f"Урок {index+1} из 8")
                        await page.locator("#options button").nth(choice).click()
                        await page.locator("#continue-step").click()
                    await page.goto(str(server.make_url("/")))
                    await expect(page.get_by_text("Курс пройден")).to_be_visible()
                    await page.locator(".tabbar [data-open='1']").click()
                    await page.locator("[data-plan='2']").click()
                    await page.locator("#order").click()
                    await page.locator("#action").click()
                    await page.get_by_text("Повторить курс",exact=True).click()
                    await page.locator("#return-course").click()
                    await page.locator("[data-review]").click()
                    await expect(page.locator("#chat-text")).to_have_value("Проверка проекта · Студия\nПроект: ")
                    await page.goto(str(server.make_url("/?screen=library")))
                    await expect(page.locator(".shelf-task")).to_have_count(14)
                    await page.locator("[data-category='12']").click()
                    for i,value in enumerate(["3000","500","2000","600"]):
                        await page.locator(".estimate input").nth(i).fill(value)
                    await expect(page.locator(".estimate output")).to_contain_text("месяц: 3.")
                    tab=page.locator(".tabbar [data-open='2']")
                    bounds=await tab.bounding_box()
                    x,y=bounds["x"]+20,bounds["y"]+15
                    await page.mouse.move(x,y)
                    await page.mouse.down()
                    await page.mouse.move(x,y-48,steps=6)
                    await page.mouse.up()
                    await expect(page.locator(".estimate")).to_be_visible()
                    await tab.click()
                    await expect(page.locator(".profile-entry")).to_be_visible()
                    self.assertFalse(errors,errors)
                finally:await browser.close()

