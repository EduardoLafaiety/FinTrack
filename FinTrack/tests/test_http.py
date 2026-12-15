"""Contrato HTTP em produção, com arquivos estáticos temporários."""

from http.cookies import SimpleCookie
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete
from sqlalchemy.exc import OperationalError

from server import app, auth
from server.db import SessionLocal
from server.models import User

ORIGIN = "https://fintrack.test"
INDEX = '<!doctype html><main id="root"></main>'


@pytest.fixture
def production(tmp_path, monkeypatch):
    build = tmp_path / "dist" / "client"
    (build / "assets").mkdir(parents=True)
    (build / "index.html").write_text(INDEX, encoding="utf-8")
    (build / "assets" / "app.js").write_text("export default 1", encoding="utf-8")
    monkeypatch.setattr(app, "ROOT", tmp_path)
    monkeypatch.setattr(app, "APP_ORIGIN", ORIGIN)
    monkeypatch.setattr(app, "PRODUCTION", True)
    monkeypatch.setattr(auth, "PRODUCTION", True)
    with TestClient(app.create_app(), base_url=ORIGIN, headers={"Origin": ORIGIN}) as client:
        yield client


def test_index_deep_links_and_assets(production):
    for path in ("/", "/app/movimentacoes?month=2026-12"):
        response = production.get(path, headers={"Accept": "text/html"})
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/html")
        assert "default-src 'self'" in response.headers["content-security-policy"]
        assert response.text == INDEX
    asset = production.get("/assets/app.js")
    assert asset.status_code == 200
    assert asset.text == "export default 1"
    assert production.get("/assets/missing.js").status_code == 404


def test_unknown_api_endpoint_never_falls_back_to_html(production):
    response = production.get("/api/missing", headers={"Accept": "text/html"})
    assert response.status_code == 404
    assert response.json() == {"message": "Rota não encontrada."}


def test_deployment_checks(production, monkeypatch):
    assert production.get("/api/ready").json() == {"status": "ok"}

    def offline():
        raise OperationalError("SELECT", {}, RuntimeError("Detalhe privado"))

    monkeypatch.setattr(app.engine, "connect", offline)
    assert production.get("/api/health").json() == {"status": "ok"}
    unavailable = production.get("/api/ready")
    assert unavailable.status_code == 503
    assert unavailable.headers["cache-control"] == "no-store"
    assert unavailable.json() == {"message": "Banco de dados indisponível."}


def test_render_and_custom_domain_are_exact_origins(production, monkeypatch):
    render = "https://fintrack-demo.onrender.com"
    monkeypatch.setattr(app, "RENDER_ORIGIN", render)
    for origin in (ORIGIN, render):
        # Um formulário vazio passa pela checagem de origem e falha na validação.
        response = production.post("/api/auth/login", json={}, headers={"Origin": origin})
        assert response.status_code == 400
    for origin in (ORIGIN + ".example", render + ".example", "https://other.onrender.com"):
        response = production.post("/api/auth/login", json={}, headers={"Origin": origin})
        assert response.status_code == 403


def test_secure_cookies_and_private_responses(production):
    opened = production.post("/api/auth/demo")
    assert opened.status_code == 200
    user = opened.json()
    try:
        cookies = SimpleCookie()
        for value in opened.headers.get_list("set-cookie"):
            cookies.load(value)
        for name, path, days in (("ft_session", "/", 7), ("ft_demo", "/api/auth/demo", 30)):
            cookie = cookies[name]
            assert cookie["secure"] and cookie["httponly"]
            assert cookie["samesite"].lower() == "lax"
            assert cookie["path"] == path
            assert int(cookie["max-age"]) == days * 86_400

        me = production.get("/api/auth/me")
        assert me.json() == user
        export = production.get("/api/transactions/export")
        for response in (opened, me, export):
            assert response.status_code == 200
            assert response.headers["cache-control"] == "no-store"
    finally:
        with SessionLocal.begin() as db:
            db.execute(delete(User).where(User.id == user["id"]))


def test_malformed_json_and_invalid_fields(production):
    malformed = production.post(
        "/api/auth/login", content=b'{"email":', headers={"Content-Type": "application/json"}
    )
    assert malformed.status_code == 400
    assert malformed.json() == {"message": "Requisição inválida."}
    invalid = production.post("/api/auth/login", json={"email": "inválido", "password": "abc"})
    assert invalid.status_code == 400
    assert set(invalid.json()["fields"]) == {"email", "password"}


def test_duplicate_email_is_a_field_error_and_preserves_session(production):
    profile = {"name": "Teste HTTP", "email": f"{uuid4()}@example.test", "password": "Entrada!1234"}
    registered = production.post("/api/auth/register", json=profile)
    assert registered.status_code == 200
    try:
        duplicate = production.post(
            "/api/auth/register", json={**profile, "email": profile["email"].upper()}
        )
        assert duplicate.status_code == 409
        assert duplicate.json()["fields"] == {"email": "Já existe um cadastro com este e-mail."}
        assert production.get("/api/auth/me").json() == registered.json()
    finally:
        with SessionLocal.begin() as db:
            db.execute(delete(User).where(User.id == registered.json()["id"]))
