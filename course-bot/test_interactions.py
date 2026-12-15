"""Browser regression tests for gestures and delayed payment events."""
import os
import random
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from aiohttp.test_utils import TestServer
from playwright.async_api import async_playwright, expect
from bot import school_app


class InteractionTests(unittest.IsolatedAsyncioTestCase):
    async def test_clicks(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
            "ACADEMY_DB": str(Path(tmp)/"test.db"),
            "ACADEMY_FILES": tmp
        }):
            async with TestServer(school_app("", sandbox=True)) as server, async_playwright() as pw:
                browser = await pw.chromium.launch(channel=os.getenv("ACADEMY_TEST_BROWSER","msedge"))
                try:
                    page = await browser.new_page(viewport={"width":375,"height":812}, reduced_motion="reduce")
                    errors = []
                    page.on("pageerror", lambda e: errors.append(str(e)))
                    page.set_default_timeout(4000)
                    await page.add_init_script("""window.Telegram={WebApp:{ready(){},expand(){},onEvent(){},
                        openInvoice(url,callback){window.pendingCallback=callback}
                    }}""")
                    invoices = []
                    async def invoice(route):
                        invoices.append(route.request.post_data)
                        await route.fulfill(json={"url":"https://example.invalid/invoice"})
                    await page.route("**/academy-api/invoice", invoice)
                    await page.goto(str(server.make_url("/?screen=formats")), wait_until="networkidle")
                    await page.locator("[data-plan='1']").click()
                    await page.locator("#order").click()
                    await page.locator("#action").dblclick()
                    await page.wait_for_function("window.pendingCallback !== undefined")
                    await expect(page.locator("#action")).to_be_disabled()
                    await page.evaluate("window.pendingCallback('cancelled')")
                    await expect(page.locator("#action")).to_be_enabled()
                    await page.locator("#close").click()
                    self.assertEqual(len(invoices),1)
                    await page.route("**/academy-api/invoice", lambda route: route.abort())
                    rng = random.Random(258)
                    for width,height in [(375,812),(1280,900)]:
                        await page.set_viewport_size({"width":width,"height":height})
                        for i in range(100):
                            x = width//2 + rng.randint(-min(275,width//2),min(275,width//2))
                            y = rng.randrange(height)
                            if i%13==0:
                                await page.mouse.dblclick(x,y)
                            else:
                                await page.mouse.click(x,y)
                            if i%8==0:
                                await page.keyboard.press("Escape")
                        await page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
                        await page.locator(".tabbar [data-open='2']").click()
                        await expect(page.locator(".profile-entry")).to_be_visible()
                    self.assertFalse(errors,errors)
                finally:
                    await browser.close()


