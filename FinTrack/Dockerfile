FROM node:24-bookworm-slim AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json ./
COPY public/ public/
COPY src/ src/
COPY shared/ shared/
COPY server/calendar.ts server/
COPY server/ledger/math.ts server/ledger/
COPY prisma/fintrack-demo.json prisma/
RUN npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
COPY --from=ghcr.io/astral-sh/uv:0.13.14 /uv /usr/local/bin/uv
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project --no-python-downloads --no-cache
COPY server/*.py server/
COPY server/migrations/ server/migrations/
COPY prisma/fintrack-demo.json prisma/
COPY --from=frontend /app/dist/client/ dist/client/
ENV NODE_ENV=production HOST=0.0.0.0 PORT=10000 \
    PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PATH="/app/.venv/bin:$PATH"
USER 10001:10001
EXPOSE 10000
CMD ["sh", "-c", "python -m server.migrate && exec python -m server"]
