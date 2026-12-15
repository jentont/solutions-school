"""Local-only simulator with an isolated database and media directory."""
import os
import tempfile
from pathlib import Path
from aiohttp import web
from bot import school_app

if __name__=="__main__":
    os.environ.pop("COURSE_OWNER_ID", None)
    folder=Path(tempfile.gettempdir())/"solutions-academy-local"
    folder.mkdir(exist_ok=True)
    os.environ["ACADEMY_DB"]=str(folder/"demo.sqlite3")
    os.environ["ACADEMY_FILES"]=str(folder/"media")
    os.environ.pop("ACADEMY_S3_BUCKET",None)
    web.run_app(school_app("",sandbox=True),host="127.0.0.1",port=int(os.getenv("ACADEMY_PREVIEW_PORT","18478")))
