FROM node:22-bookworm-slim AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends tesseract-ocr \
    && rm -rf /var/lib/apt/lists/* \
    && addgroup --system liveyours \
    && adduser --system --ingroup liveyours --no-create-home liveyours
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=liveyours:liveyours app.py migrations.py ./
COPY --chown=liveyours:liveyours liveyours/ ./liveyours/
COPY --chown=liveyours:liveyours migrations/ ./migrations/
COPY --from=frontend-build --chown=liveyours:liveyours /build/frontend/dist ./frontend/dist
USER liveyours
EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
    CMD python -c "from urllib.request import urlopen; urlopen('http://127.0.0.1:10000/healthz', timeout=3)" || exit 1
CMD ["sh", "-c", "python -m liveyours.env_check --hosted && exec gunicorn --workers 1 --threads 4 --bind 0.0.0.0:${PORT:-10000} app:app"]
