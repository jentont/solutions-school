FROM python:3.11-slim
WORKDIR /app
COPY course-bot/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home school && mkdir /data && chown school:school /data
COPY course-bot/ course-bot/
COPY course-mini-preview/ course-mini-preview/
ENV COURSE_BIND=0.0.0.0 COURSE_WEB_PORT=18477 ACADEMY_DB=/data/orders.sqlite3 ACADEMY_FILES=/data/files PYTHONUNBUFFERED=1
USER school
EXPOSE 18477
CMD ["python", "course-bot/bot.py"]
