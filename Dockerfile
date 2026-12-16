FROM python:3.11-slim
WORKDIR /app
COPY course-bot/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home school && mkdir /data && chown school:school /data
COPY course-bot/ course-bot/
COPY course-mini-preview/ course-mini-preview/
# Hosting providers may unpack source directories with owner-only permissions.
RUN chmod 0755 /app && chmod -R a+rX /app/course-bot /app/course-mini-preview
ENV PYTHONDONTWRITEBYTECODE=1 COURSE_BIND=0.0.0.0 COURSE_WEB_PORT=3000 ACADEMY_DB=/data/orders.sqlite3 ACADEMY_FILES=/data/files PYTHONUNBUFFERED=1
USER school
RUN python course-bot/check_container.py
EXPOSE 3000
CMD ["python", "course-bot/bot.py"]
