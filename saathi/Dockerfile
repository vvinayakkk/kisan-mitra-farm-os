FROM node:22-alpine AS web
ARG NPM_CONFIG_REGISTRY=""
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN NPM_CONFIG_REGISTRY="${NPM_CONFIG_REGISTRY:-https://registry.npmjs.org/}" npm ci --no-audit --no-fund
COPY web/ ./
RUN npx vite build

FROM python:3.12-slim AS app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
ARG PIP_INDEX_URL=""
ARG PIP_TRUSTED_HOST=""
WORKDIR /app
COPY backend/pyproject.toml ./
RUN mkdir app && touch app/__init__.py \
    && PIP_INDEX_URL="${PIP_INDEX_URL:-https://pypi.org/simple}" PIP_TRUSTED_HOST="${PIP_TRUSTED_HOST}" pip install ".[gcp]" \
    && pip uninstall -y kisan-mitra-saathi \
    && useradd --create-home --uid 10001 mitra && mkdir -p /app/data && chown mitra /app/data
COPY backend/app ./app
COPY --from=web /web/dist ./static
USER mitra
ENV PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*' --timeout-keep-alive 75"]
