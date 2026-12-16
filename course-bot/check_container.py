"""Exercise the image as its runtime user without credentials or Telegram polling."""
import asyncio
import os
import tempfile
from pathlib import Path

from aiohttp import ClientSession, web

from bot import school_app


async def check():
    port = int(os.environ["COURSE_WEB_PORT"])
    with tempfile.TemporaryDirectory(dir=Path(os.environ["ACADEMY_DB"]).parent) as tmp:
        os.environ["ACADEMY_DB"] = str(Path(tmp) / "check.sqlite3")
        runner = web.AppRunner(school_app(""))
        await runner.setup()
        try:
            await web.TCPSite(runner, os.environ["COURSE_BIND"], port).start()
            async with ClientSession() as client:
                for path in ("/", "/school.js"):
                    async with client.get(f"http://127.0.0.1:{port}{path}") as response:
                        if response.status != 200 or not await response.read():
                            raise RuntimeError(f"Cannot serve {path}: {response.status}")
            print(f"Mini App OK on port {port}")
        finally:
            await runner.cleanup()


if __name__ == "__main__":
    asyncio.run(check())
