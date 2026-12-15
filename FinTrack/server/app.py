"""API e entrega da aplicação compilada na mesma origem."""

from collections import OrderedDict
from contextlib import asynccontextmanager
from time import monotonic

from fastapi import FastAPI, Request
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from starlette.datastructures import MutableHeaders
from starlette.exceptions import HTTPException
from starlette.staticfiles import StaticFiles
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from . import auth, catalog, ledger, planning
from .config import APP_ORIGIN, PRODUCTION, RENDER_ORIGIN, ROOT
from .db import engine
from .errors import Problem, configure_errors, failure

BODY_LIMIT = 32 * 1024
LIMITED = {
    ("POST", "/api/auth/login"),
    ("POST", "/api/auth/register"),
    ("POST", "/api/auth/demo"),
    ("POST", "/api/auth/demo/reset"),
    ("PUT", "/api/password"),
}
HEADERS = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Origin-Agent-Cluster": "?1",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "X-DNS-Prefetch-Control": "off",
    "X-Download-Options": "noopen",
    "X-Frame-Options": "SAMEORIGIN",
    "X-Permitted-Cross-Domain-Policies": "none",
    "X-XSS-Protection": "0",
}
CSP = (
    "default-src 'self'; base-uri 'self'; font-src 'self' https: data:; "
    "form-action 'self'; frame-ancestors 'self'; img-src 'self' data:; object-src 'none'; "
    "script-src 'self'; script-src-attr 'none'; style-src 'self' https: 'unsafe-inline'; "
    "upgrade-insecure-requests"
)


class Guard:
    def __init__(self, app: ASGIApp):
        self.app = app
        self.attempts: OrderedDict[tuple[str, str], tuple[float, int]] = OrderedDict()

    def reject(self, request: Request) -> Problem | None:
        if request.method in {"GET", "HEAD"}:
            return None
        origin = request.headers.get("origin")
        if (origin and origin not in (APP_ORIGIN, RENDER_ORIGIN)) or request.headers.get(
            "sec-fetch-site"
        ) == "cross-site":
            return Problem(403, "Origem da solicitação não permitida.")
        if (request.method, request.url.path) in LIMITED:
            ip = request.client.host if request.client else ""
            key = (ip, request.url.path)
            now = monotonic()
            deadline, count = self.attempts.pop(key, (now + 60, 0))
            if deadline <= now:
                deadline, count = now + 60, 0
            self.attempts[key] = (deadline, count + 1)
            if len(self.attempts) > 10000:
                self.attempts.popitem(last=False)
            if count >= 12:
                return Problem(429, "Muitas tentativas. Aguarde um minuto e tente novamente.")
        length = request.headers.get("content-length")
        if length and int(length) > BODY_LIMIT:
            return Problem(413, "Requisição inválida.")
        return None

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        request = Request(scope)
        api = scope["path"].startswith("/api")
        started = False
        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > BODY_LIMIT:
                raise HTTPException(413)
            return message

        async def secure_send(message: Message):
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
                headers = MutableHeaders(scope=message)
                headers.update(HEADERS)
                if PRODUCTION:
                    headers["Content-Security-Policy"] = CSP
                if api:
                    headers["Cache-Control"] = "no-store"
            if request.method == "HEAD" and message["type"] == "http.response.body":
                message["body"] = b""
            await send(message)

        try:
            if api and (problem := self.reject(request)):
                return await problem.response()(scope, receive, secure_send)
            if api and request.method == "HEAD":
                scope = {**scope, "method": "GET"}
            await self.app(scope, limited_receive if api else receive, secure_send)
        except Exception as exc:
            if started:
                raise
            await failure(request, exc)(scope, receive, secure_send)


class Frontend(StaticFiles):
    async def get_response(self, path: str, scope: Scope):
        request = Request(scope)
        if scope["path"].startswith("/api"):
            raise HTTPException(404)
        try:
            return await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code == 404 and "text/html" in request.headers.get("accept", ""):
                return await super().get_response("index.html", scope)
            raise


@asynccontextmanager
async def lifespan(app: FastAPI):
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    try:
        yield
    finally:
        engine.dispose()


def create_app() -> FastAPI:
    if PRODUCTION and not APP_ORIGIN:
        raise RuntimeError("Defina APP_ORIGIN em produção.")
    app = FastAPI(openapi_url=None, redirect_slashes=False, lifespan=lifespan)
    app.add_middleware(Guard)
    configure_errors(app)

    @app.get("/api/health")
    async def health():
        # As sondagens periódicas não devem manter um banco sob demanda acordado.
        return {"status": "ok"}

    @app.get("/api/ready")
    def ready():
        try:
            with engine.connect() as connection:
                connection.execute(text('SELECT 1 FROM "User" LIMIT 0'))
        except SQLAlchemyError:
            raise Problem(503, "Banco de dados indisponível.") from None
        return {"status": "ok"}

    for module in (auth, catalog, ledger, planning):
        app.include_router(module.router, prefix="/api")
    if PRODUCTION:
        app.mount("/", Frontend(directory=ROOT / "dist" / "client", html=True))
    return app
