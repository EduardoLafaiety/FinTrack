"""Contrato HTTP do FinTrack com sessões e transações reais em PostgreSQL."""

from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from itertools import count
from secrets import token_hex
from urllib.parse import urlencode
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, update

from server.app import create_app
from server.db import SessionLocal
from server.models import Session, User

PASSWORD = "Entrada!1234"
DAY = "2024-01-31"
MONTH = DAY[:7]
DEMO_MONTH = "2026-12"
DOMAIN = "fintrack.test"


class Client:
    def __init__(self, http, created_users):
        self.http = http
        self.created_users = created_users

    def send(self, method, path, payload=None, status=200, **kwargs):
        response = self.http.request(method, "/api" + path, json=payload, **kwargs)
        assert response.status_code == status, (
            f"{method} {path} → {response.status_code} {response.text}"
        )
        if method == "POST" and status == 200 and path in ("/auth/register", "/auth/demo"):
            self.created_users.add(response.json()["id"])
        return response

    def get(self, path):
        return self.send("GET", path).json()

    def create(self, path, payload):
        result = self.send("POST", path, payload).json()
        assert result["id"]
        return result["id"]

    def summary(self, month=MONTH):
        return self.get(f"/summary?month={month}")

    def budgets(self, month=MONTH):
        return self.get(f"/budgets?month={month}")

    def history(self, query=""):
        return self.get("/transactions?" + query)

    def account(self, name, initial=0):
        return self.create(
            "/accounts", {"name": name, "type": "CHECKING", "initialBalance": initial}
        )

    def register(self):
        profile = {
            "name": "Pessoa de teste",
            "email": f"{uuid4()}@example.test",
            "password": PASSWORD,
        }
        response = self.send("POST", "/auth/register", profile)
        self.user = response.json()
        assert self.user["id"]
        assert self.http.cookies["ft_session"]
        categories = self.get("/categories")
        self.income = next(c for c in categories if c["type"] == "INCOME")
        self.expense, self.another, *_ = [c for c in categories if c["type"] == "EXPENSE"]
        return self

    def open_demo(self):
        response = self.send("POST", "/auth/demo")
        self.user = response.json()
        cookie = next(c for c in response.cookies.jar if c.name == "ft_demo")
        assert cookie.has_nonstandard_attr("HttpOnly")
        assert cookie.path == "/api/auth/demo"
        assert set(self.user) == {"demo", "email", "id", "name"}
        assert self.user["name"] == "Ana Lima"
        assert self.user["demo"] is True
        assert self.get("/auth/me") == self.user
        return self


@pytest.fixture(scope="module")
def app():
    return create_app()


@pytest.fixture
def created_users():
    # Remover apenas os perfis criados no teste, mesmo se uma asserção falhar.
    ids = set()
    yield ids
    if ids:
        with SessionLocal.begin() as db:
            db.execute(delete(User).where(User.id.in_(ids)))


_client_numbers = count(1)


@pytest.fixture
def new_client(app, created_users):
    # Um endereço por navegador para exercitar os limites reais de acesso.
    with ExitStack() as stack:

        def make():
            ip = f"127.0.0.{next(_client_numbers)}"
            http = TestClient(app, base_url=f"https://{DOMAIN}", client=(ip, 50000))
            return Client(stack.enter_context(http), created_users)

        yield make


@pytest.fixture
def client(new_client):
    return new_client().register()


@pytest.fixture
def demo(new_client):
    return new_client().open_demo()


def expire_sessions(user_id):
    with SessionLocal.begin() as db:
        db.execute(
            update(Session)
            .where(Session.userId == user_id)
            .values(expiresAt=datetime.fromtimestamp(0, UTC))
        )


def test_legacy_password_and_session(new_client, created_users):
    # Vetor obtido com node:crypto.scrypt e os parâmetros do servidor anterior.
    encoded = (
        "scrypt-v1$1234567890abcdef1234567890abcdef$"
        "015fea176f4045d0efa49f69807dd9f11c9a10ee0122976ec7a237a1a2a6730f"
        "f0a929f4e650ee4e9ce5d7401bfb6c0f0f6537747e5675d1e31062b173f80bd7"
    )
    profile = {"id": str(uuid4()), "name": "Teste legado", "email": f"{uuid4()}@example.test"}
    token = token_hex(32)
    with SessionLocal.begin() as db:
        db.add(User(**profile, passwordHash=encoded))
        db.flush()
        db.add(
            Session(
                hash=sha256(token.encode()).hexdigest(),
                userId=profile["id"],
                expiresAt=datetime.now(UTC) + timedelta(days=1),
            )
        )
    created_users.add(profile["id"])
    restored = new_client()
    restored.http.cookies.set("ft_session", token, domain=DOMAIN)
    assert restored.get("/auth/me") == profile
    credentials = {"email": profile["email"], "password": PASSWORD}
    assert new_client().send("POST", "/auth/login", credentials).json() == profile


def test_profile_password_and_session_revocation(client, new_client):
    user = client.user
    restored = new_client()
    restored.http.cookies.update(client.http.cookies)
    assert restored.get("/auth/me") == user
    assert set(user) == {"email", "id", "name"}

    updated = {"name": "Ana Silva", "email": f"{uuid4()}@example.test"}
    restored.send("PUT", "/profile", updated)
    assert client.get("/auth/me") == {**updated, "id": user["id"]}
    new_password = "Nova!Senha42"
    client.send("PUT", "/password", {"currentPassword": PASSWORD, "newPassword": new_password})
    assert client.http.cookies["ft_session"] != restored.http.cookies["ft_session"]
    restored.send("GET", "/auth/me", status=401)
    assert client.get("/auth/me")["id"] == user["id"]
    expired = client.http.cookies["ft_session"]
    client.send("POST", "/auth/logout")
    assert "ft_session" not in client.http.cookies
    restored.http.cookies.set("ft_session", expired, domain=DOMAIN)
    restored.send("GET", "/auth/me", status=401)
    client.send("POST", "/auth/login", {"email": updated["email"], "password": PASSWORD}, 401)
    client.send("POST", "/auth/login", {"email": updated["email"], "password": new_password})
    assert client.get("/auth/me")["id"] == user["id"]


def test_login_rate_limit_precedes_validation_and_is_per_ip(new_client):
    client = new_client()
    for _ in range(12):
        client.send("POST", "/auth/login", {}, 400)
    client.send("POST", "/auth/login", {}, 429)
    new_client().send("POST", "/auth/login", {}, 400)


def test_request_origin_and_server_side_expiration(client):
    account = {"type": "CASH", "name": "Carteira", "initialBalance": 100}
    for headers in [{"origin": "https://outro.example.test"}, {"sec-fetch-site": "cross-site"}]:
        client.send("POST", "/accounts", account, 403, headers=headers)
    client.send("POST", "/accounts", {**account, "ignored": "x" * 32_768}, 413)
    response = client.send("GET", "/accounts")
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == []
    expire_sessions(client.user["id"])
    client.send("GET", "/auth/me", status=401)


def test_transfers_preserve_net_worth_totals_and_budgets(client):
    first = client.account("Conta principal", 100_000)
    second = client.account("Poupança", 20_000)

    def check(a, b, earned, spent):
        balances = {item["id"]: item["balance"] for item in client.get("/accounts")}
        assert balances == {first: a, second: b}
        summary = client.summary()
        assert summary["balance"] == a + b
        assert summary["income"] == earned
        assert summary["expense"] == spent
        assert summary["monthly"][-1] == {"month": MONTH, "income": earned, "expense": spent}
        history = client.history()
        assert history["income"] == earned
        assert history["expense"] == spent
        if spent:
            (budget,) = client.budgets()
            assert budget["spent"] == spent
            assert budget["limit"] - budget["spent"] == 20_000 - spent
            assert summary["spending"] == [{"categoryId": client.expense["id"], "amount": spent}]

    check(100_000, 20_000, 0, 0)
    client.create(
        "/transactions",
        {
            "type": "INCOME",
            "date": DAY,
            "accountId": first,
            "categoryId": client.income["id"],
            "description": "Pagamento",
            "amount": 50_000,
        },
    )
    purchase = {
        "type": "EXPENSE",
        "date": DAY,
        "accountId": first,
        "categoryId": client.expense["id"],
        "description": "Compra",
        "amount": 15_000,
    }
    expense_id = client.create("/transactions", purchase)
    client.create("/budgets", {"month": MONTH, "categoryId": client.expense["id"], "limit": 20_000})
    check(135_000, 20_000, 50_000, 15_000)

    transfer = {
        "type": "TRANSFER",
        "date": DAY,
        "accountId": first,
        "destinationId": second,
        "amount": 10_000,
    }
    transfer_id = client.create("/transactions", transfer)
    check(125_000, 30_000, 50_000, 15_000)
    assert client.history()["total"] == 3
    for account in (first, second):
        statement = client.history(f"accountId={account}&type=TRANSFER")
        assert statement["total"] == 1
        (item,) = statement["items"]
        assert item["accountId"] == first
        assert item["destinationId"] == second
        assert item["id"] == transfer_id
    client.send("PUT", f"/transactions/{expense_id}", {**purchase, "amount": 22_000})
    check(118_000, 30_000, 50_000, 22_000)
    client.send(
        "PUT",
        f"/transactions/{transfer_id}",
        {
            **transfer,
            "amount": 4_000,
            "accountId": second,
            "destinationId": first,
        },
    )
    check(132_000, 16_000, 50_000, 22_000)
    client.send("DELETE", f"/transactions/{transfer_id}")
    check(128_000, 20_000, 50_000, 22_000)


def test_editing_expense_across_months_and_categories(client):
    account = client.account("Carteira")
    january = {"categoryId": client.expense["id"], "month": MONTH, "limit": 1_000}
    february = {"categoryId": client.another["id"], "month": "2024-02", "limit": 1_000}
    client.create("/budgets", january)
    client.create("/budgets", february)
    client.send("POST", "/budgets", january, 409)
    client.send("POST", "/budgets", {**january, "categoryId": client.income["id"]}, 400)
    client.send("POST", "/budgets", {**january, "limit": 0}, 400)

    purchase = {
        "type": "EXPENSE",
        "date": DAY,
        "description": "Livro",
        "amount": 1_000,
        "accountId": account,
        "categoryId": client.expense["id"],
    }
    tx = client.create("/transactions", purchase)
    (reached,) = client.budgets()
    assert reached["spent"] == reached["limit"]
    assert client.summary()["balance"] == -1_000
    client.send(
        "PUT",
        f"/transactions/{tx}",
        {**purchase, "date": "2024-02-01", "categoryId": client.another["id"]},
    )
    assert client.budgets()[0]["spent"] == 0
    assert client.budgets(february["month"])[0]["spent"] == 1_000
    previous = client.summary()
    assert previous["balance"] == 0
    assert client.summary(february["month"])["balance"] == -1_000
    assert previous["expense"] == 0
    assert previous["recent"] == []
    filtered = client.history("from=2024-02-01&to=2024-02-01")
    assert filtered["items"][0]["date"] == "2024-02-01"
    assert filtered["expense"] == 1_000
    client.send("DELETE", f"/transactions/{tx}")
    assert client.budgets(february["month"])[0]["spent"] == 0
    assert client.summary()["balance"] == 0


def test_invalid_amounts_categories_dates_and_internal_transfers(client):
    account = client.account("Corrente", -50)
    valid = {
        "type": "EXPENSE",
        "description": "Compra",
        "date": DAY,
        "accountId": account,
        "categoryId": client.expense["id"],
        "amount": 1,
    }
    for field, value in [
        ("amount", 0),
        ("amount", -1),
        ("amount", 0.01),
        ("amount", "1500"),
        ("amount", True),
        ("amount", 100_000_000_000),
        ("description", " "),
        ("categoryId", client.income["id"]),
        ("categoryId", None),
        ("date", "2099-12-31"),
        ("date", "2023-02-29"),
    ]:
        error = client.send("POST", "/transactions", {**valid, field: value}, 400).json()
        assert error["message"]
        assert error["fields"][field]
    transfer = {
        "date": DAY,
        "accountId": account,
        "destinationId": account,
        "type": "TRANSFER",
        "amount": 1,
    }
    client.send("POST", "/transactions", transfer, 400)
    assert client.summary()["balance"] == -50
    assert client.history()["total"] == 0


def test_parallel_budgets_for_same_category_and_month(client):
    def save(limit):
        body = {"month": MONTH, "categoryId": client.expense["id"], "limit": limit}
        return client.http.post("/api/budgets", json=body).status_code

    with ThreadPoolExecutor(max_workers=2) as workers:
        assert sorted(workers.map(save, (8_000, 10_000))) == [200, 409]
    (budget,) = client.budgets()
    assert budget["limit"] in (8_000, 10_000)


def test_archived_items_keep_history_and_reject_new_entries(client):
    account = client.account("Banco", 1_000)
    other = client.account("Ativa")
    custom = {"type": "EXPENSE", "name": "Café", "color": "#7754db", "icon": "shopping-cart"}
    category = client.create("/categories", custom)
    base = {
        "type": "EXPENSE",
        "description": "Expresso",
        "accountId": account,
        "categoryId": category,
        "amount": 800,
    }
    purchase = {**base, "date": DAY}
    entry = client.create("/transactions", purchase)
    budget = {"month": MONTH, "categoryId": category, "limit": 900}
    budget_id = client.create("/budgets", budget)
    plan = {**base, "nextDate": DAY, "frequency": "WEEKLY"}
    recurrence = client.create("/recurrences", plan)
    client.send(
        "PUT",
        f"/accounts/{account}",
        {
            "type": "CHECKING",
            "name": "Antiga",
            "initialBalance": 1_000,
            "archived": True,
        },
    )
    assert client.get("/recurrences")[0]["paused"] is True
    client.send("PUT", f"/categories/{category}", {**custom, "archived": True})
    archived = next(item for item in client.get("/accounts") if item["id"] == account)
    assert archived["archived"] is True
    assert archived["name"] == "Antiga"
    assert archived["balance"] == 200
    assert client.summary()["balance"] == 200
    history = client.history(f"accountId={account}&categoryId={category}")
    assert history["total"] == 1
    assert history["items"][0]["description"] == "Expresso"
    client.send("POST", "/transactions", {**purchase, "accountId": other}, 400)
    client.send("POST", "/transactions", {**purchase, "categoryId": client.expense["id"]}, 400)
    transfer = {
        "type": "TRANSFER",
        "date": DAY,
        "amount": 100,
        "accountId": other,
        "destinationId": account,
    }
    client.send("POST", "/transactions", transfer, 400)
    client.send("POST", f"/recurrences/{recurrence}/confirm", {"date": DAY}, 409)
    # O histórico e o limite existentes ainda podem manter o vínculo arquivado.
    client.send("PUT", f"/transactions/{entry}", {**purchase, "amount": 750})
    client.send("PUT", f"/budgets/{budget_id}", {**budget, "limit": 850})
    assert client.budgets() == [{**budget, "id": budget_id, "limit": 850, "spent": 750}]


def confirm_twice(client, path, day):
    with ThreadPoolExecutor(max_workers=2) as workers:
        requests = [
            workers.submit(client.create, path + "/confirm", {"date": day}) for _ in range(2)
        ]
        first, second = [request.result() for request in requests]
    assert first == second
    return first


def test_concurrent_confirmation_idempotency_and_anchor_after_edit(client):
    plan = {
        "categoryId": client.expense["id"],
        "type": "EXPENSE",
        "nextDate": DAY,
        "accountId": client.account("Corrente"),
        "description": "Mensalidade",
        "amount": 2_000,
        "frequency": "MONTHLY",
    }
    client.create("/budgets", {"month": MONTH, "categoryId": client.expense["id"], "limit": 5_000})
    path = "/recurrences/" + client.create("/recurrences", plan)
    assert client.summary()["balance"] == 0
    assert client.budgets()[0]["spent"] == 0
    first = confirm_twice(client, path, DAY)
    assert client.create(path + "/confirm", {"date": DAY}) == first
    assert client.history()["total"] == 1
    assert client.budgets()[0]["spent"] == 2_000
    assert client.summary()["balance"] == -2_000

    assert client.get("/recurrences")[0]["nextDate"] == "2024-02-29"
    edited = {
        **plan,
        "nextDate": "2024-02-29",
        "amount": 2_200,
        "description": "Mensalidade reajustada",
    }
    client.send("PUT", path, {**edited, "paused": True})
    client.send("POST", path + "/confirm", {"date": edited["nextDate"]}, 409)
    client.send("PUT", path, {**edited, "paused": False})
    client.create(path + "/confirm", {"date": edited["nextDate"]})
    assert client.get("/recurrences")[0]["nextDate"] == "2024-03-31"
    history = client.history()
    assert history["total"] == 2
    assert history["expense"] == 4_200
    for item, original in zip(history["items"], (edited, plan), strict=True):
        assert item["description"] == original["description"]
        assert item["amount"] == original["amount"]

    # Excluir o lançamento não permite que uma tentativa atrasada o recrie.
    client.send("DELETE", f"/transactions/{first}")
    client.send("POST", path + "/confirm", {"date": DAY}, 409)
    assert client.history()["total"] == 1
    assert client.budgets()[0]["spent"] == 0


def test_future_income_does_not_change_balance_or_totals(client):
    plan = {
        "categoryId": client.income["id"],
        "type": "INCOME",
        "nextDate": "2099-01-01",
        "accountId": client.account("Corrente"),
        "description": "A receber",
        "amount": 3_000,
        "frequency": "YEARLY",
    }
    recurrence = client.create("/recurrences", plan)
    client.send("POST", f"/recurrences/{recurrence}/confirm", {"date": plan["nextDate"]}, 400)
    assert client.summary("2099-01")["income"] == 0
    assert client.summary()["balance"] == 0
    assert client.history()["total"] == 0


def test_csv_and_history_share_filters_and_ignore_pagination_for_totals(client):
    account = client.account("Conta principal")
    other = client.account("Conta secundária")
    base = {
        "type": "EXPENSE",
        "date": DAY,
        "accountId": account,
        "categoryId": client.expense["id"],
        "amount": 1_234,
    }
    expected = [f"Mercado local {n}" for n in range(1, 14)]
    for description in expected:
        client.create("/transactions", {**base, "description": description})
    for change in [
        {"date": "2024-02-01"},
        {"date": "2024-01-30"},
        {"accountId": other},
        {"categoryId": client.another["id"]},
        {"type": "INCOME", "categoryId": client.income["id"]},
        {"description": "Padaria"},
    ]:
        client.create("/transactions", {**base, "description": "Mercado fora da seleção", **change})
    query = urlencode(
        {
            "from": DAY,
            "to": DAY,
            "type": "EXPENSE",
            "accountId": account,
            "categoryId": client.expense["id"],
            "search": "mERCado",
        }
    )
    page = client.history(query + "&page=2&pageSize=10")
    assert page["total"] == 13
    assert len(page["items"]) == 3
    assert page["expense"] == 13 * base["amount"]
    assert page["income"] == 0
    response = client.send("GET", "/transactions/export?" + query)
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"] == 'attachment; filename="fintrack.csv"'
    assert response.text.startswith("\ufeff")
    assert response.text.endswith("\r\n")
    header, *rows = response.content.decode("utf-8-sig").splitlines()
    assert header == "Data;Tipo;Descrição;Conta;Destino;Categoria;Valor (R$)"
    assert len(rows) == len(expected)
    names = []
    for line in rows:
        columns = line.split(";")
        assert columns[:2] == [DAY, "Despesa"]
        assert columns[3:] == ["Conta principal", "", client.expense["name"], "12,34"]
        names.append(columns[2])
    assert sorted(names) == sorted(expected)

    client.create("/transactions", {**base, "description": '=teste; "especial"'})
    escaped = client.send("GET", "/transactions/export?search=especial")
    assert '"\'=teste; ""especial"""' in escaped.text


def test_user_isolation_in_routes_filters_and_body(client, new_client):
    owner = client
    stranger = new_client().register()
    target = owner.account("Conta reservada", 10_000)
    category = owner.expense["id"]
    own_account = stranger.account("Conta privada")
    own_category = stranger.expense["id"]
    transfer = {
        "type": "TRANSFER",
        "date": DAY,
        "accountId": own_account,
        "destinationId": target,
        "amount": 5_000,
    }
    purchase = {
        "type": "EXPENSE",
        "date": DAY,
        "accountId": target,
        "categoryId": category,
        "amount": 1_000,
        "description": "Compra confidencial",
    }
    tx = owner.create("/transactions", purchase)
    budget = owner.create("/budgets", {"month": MONTH, "categoryId": category, "limit": 2_000})
    plan = {
        "type": "EXPENSE",
        "nextDate": DAY,
        "accountId": target,
        "categoryId": category,
        "description": "Plano privado",
        "amount": 1_200,
        "frequency": "WEEKLY",
    }
    recurrence = "/recurrences/" + owner.create("/recurrences", plan)
    own_refs = {"accountId": own_account, "categoryId": own_category}

    guest = new_client()
    for path in (
        "/accounts",
        "/transactions",
        "/transactions/export",
        "/categories",
        "/recurrences",
        f"/budgets?month={MONTH}",
        f"/summary?month={MONTH}",
    ):
        guest.send("GET", path, status=401)

    stranger.send(
        "PUT",
        f"/accounts/{target}",
        {
            "name": "Nome novo",
            "type": "CASH",
            "initialBalance": 0,
            "archived": False,
        },
        404,
    )
    stranger.send(
        "PUT",
        f"/categories/{category}",
        {
            "name": "Despesas",
            "type": "EXPENSE",
            "icon": "car",
            "color": "#123456",
            "archived": False,
        },
        404,
    )
    stranger.send("PUT", f"/transactions/{tx}", {**purchase, **own_refs}, 404)
    stranger.send("DELETE", f"/transactions/{tx}", status=404)
    stranger.send("DELETE", f"/budgets/{budget}", status=404)
    stranger.send("PUT", recurrence, {**plan, **own_refs, "paused": True}, 404)
    stranger.send("POST", recurrence + "/confirm", {"date": DAY}, 404)
    stranger.send("POST", "/transactions", transfer, 404)
    stranger.send("POST", "/transactions", {**purchase, "accountId": own_account}, 404)
    stranger.send("POST", "/transactions", {**purchase, "categoryId": own_category}, 404)
    stranger.send("POST", "/budgets", {"month": MONTH, "categoryId": category, "limit": 1_000}, 404)
    stranger.send("POST", "/recurrences", {**plan, "accountId": own_account}, 404)
    stranger.send("POST", "/recurrences", {**plan, "categoryId": own_category}, 404)
    for path in ("/transactions", "/transactions/export"):
        stranger.send("GET", f"{path}?accountId={target}", status=404)
        stranger.send("GET", f"{path}?categoryId={category}", status=404)

    assert stranger.history()["total"] == 0
    assert stranger.summary()["balance"] == 0
    assert stranger.budgets() == []
    assert stranger.get("/recurrences") == []
    assert owner.summary()["balance"] == 9_000
    csv = stranger.send("GET", "/transactions/export").text.lower()
    assert "confidencial" not in csv
    assert "reservada" not in csv


def test_demo_population_persistence_reset_and_isolation(demo, new_client, client):
    user = demo.user
    other = new_client().open_demo()
    assert other.user["id"] != user["id"]
    accounts = demo.get(f"/accounts?month={DEMO_MONTH}")
    assert [(a["name"], a["balance"]) for a in accounts] == [
        ("Conta principal", 442_000),
        ("Reserva", 400_000),
    ]
    summary = demo.summary(DEMO_MONTH)
    assert summary["balance"] == 842_000
    assert summary["income"] == 640_000
    assert summary["expense"] == 198_000
    assert summary["income"] - summary["expense"] == 442_000
    assert [(p["date"][-2:], p["balance"]) for p in summary["daily"]] == [
        ("01", 400_000),
        ("02", 960_000),
        ("04", 830_000),
        ("06", 782_000),
        ("08", 782_000),
        ("10", 862_000),
        ("12", 842_000),
    ]
    assert demo.history()["total"] == 6
    (budget,) = demo.budgets(DEMO_MONTH)
    assert budget["limit"] == 60_000
    assert budget["spent"] == 48_000
    addition = {
        "accountId": accounts[0]["id"],
        "categoryId": budget["categoryId"],
        "amount": 15_000,
        "date": "2026-12-14",
        "type": "EXPENSE",
        "description": "Feira",
    }
    demo.send("POST", "/transactions", {**addition, "date": "2026-12-16"}, 400)
    tx = demo.create("/transactions", addition)
    assert demo.summary(DEMO_MONTH)["balance"] == 827_000
    (updated,) = demo.budgets(DEMO_MONTH)
    assert updated["spent"] / updated["limit"] == 1.05
    assert updated["spent"] - updated["limit"] == 3_000
    other.send("GET", f"/transactions/{tx}", status=404)
    other.send("GET", f"/summary?month={DEMO_MONTH}&accountId={accounts[0]['id']}", status=404)
    assert other.history()["total"] == 6
    client.send("POST", "/auth/demo/reset", status=403)
    demo.send("PUT", "/profile", {"name": "Teste", "email": user["email"]})
    demo.send("PUT", "/profile", {"name": "Teste", "email": "teste@example.com"}, 400)
    demo.send("PUT", "/password", {"currentPassword": PASSWORD, "newPassword": "NovaSenha123"}, 403)
    demo.send("POST", "/auth/logout")
    demo.send("GET", "/auth/me", status=401)
    reopened = demo.send("POST", "/auth/demo").json()
    assert reopened["id"] == user["id"]
    assert reopened["name"] == "Teste"
    assert demo.history()["total"] == 7
    demo.send("DELETE", f"/transactions/{tx}")
    assert demo.summary(DEMO_MONTH)["balance"] == 842_000
    demo.send("DELETE", "/transactions/" + summary["recent"][0]["id"])
    assert demo.send("POST", "/auth/demo/reset").json() == user
    assert demo.history()["total"] == 6
    assert demo.summary(DEMO_MONTH)["balance"] == 842_000
    assert client.history()["total"] == 0


def test_demo_key_is_separate_from_session_and_expires(demo):
    cookies = demo.http.cookies
    session = cookies["ft_session"]
    cookies.set("ft_session", cookies["ft_demo"], domain=DOMAIN)
    demo.send("GET", "/auth/me", status=401)
    demo.send("POST", "/auth/demo/reset", status=401)
    expire_sessions(demo.user["id"])
    cookies.set("ft_session", session, domain=DOMAIN)
    demo.send("GET", "/auth/me", status=401)
    reopened = demo.send("POST", "/auth/demo").json()
    assert reopened["id"] != demo.user["id"]
    assert reopened["demo"] is True


def test_monthly_transfer_affects_each_account_but_not_consolidated_balance(demo):
    main, reserve = demo.get("/accounts")
    (transfer,) = demo.history("type=TRANSFER")["items"]
    path = f"/transactions/{transfer['id']}"
    assert demo.get(path) == transfer
    demo.send("PUT", path, {**transfer, "amount": 50_000})
    closing = demo.get(f"/accounts?month={DEMO_MONTH}")
    assert [a["balance"] for a in closing] == [492_000, 350_000]
    previous = demo.get("/accounts?month=2026-11")
    assert [a["balance"] for a in previous] == [100_000, 300_000]

    whole = demo.summary(DEMO_MONTH)
    origin = demo.get(f"/summary?month={DEMO_MONTH}&accountId={main['id']}")
    destination = demo.get(f"/summary?month={DEMO_MONTH}&accountId={reserve['id']}")
    assert whole["balance"] == 842_000
    assert origin["balance"] == 492_000
    assert destination["balance"] == 350_000
    assert origin["income"] == 640_000
    assert origin["expense"] == 198_000
    assert origin["spending"] == whole["spending"]
    assert destination["income"] == 0
    assert destination["expense"] == 0
    assert len(destination["recent"]) == 1
    assert destination["spending"] == []
    assert destination["daily"] == [
        {"date": "2026-12-01", "balance": 300_000},
        {"date": "2026-12-08", "balance": 350_000},
    ]
    assert [p["balance"] for p in whole["daily"][3:5]] == [782_000, 782_000]
    assert [p["balance"] for p in origin["daily"][3:5]] == [482_000, 432_000]


def test_demo_internet_confirmation_changes_balance_and_csv_once(demo):
    (internet,) = demo.get("/recurrences")
    assert internet["nextDate"] == "2026-12-15"
    path = "/recurrences/" + internet["id"]
    confirm_twice(demo, path, internet["nextDate"])
    assert demo.summary(DEMO_MONTH)["balance"] == 830_000
    result = demo.send("GET", "/transactions/export?type=EXPENSE&from=2026-12-01&to=2026-12-31")
    rows = result.text.splitlines()[1:]
    assert len(rows) == 4
    assert sum(int(line.split(";")[-1].replace(",", "")) for line in rows) == 210_000
    (upcoming,) = demo.get("/recurrences")
    assert upcoming["nextDate"] == "2027-01-15"
    demo.send("POST", path + "/confirm", {"date": upcoming["nextDate"]}, 400)


def test_category_replacement_is_atomic_for_entries_recurrences_and_budgets(client, new_client):
    foreign = new_client().register().expense["id"]
    expense = client.expense["id"]
    another = client.another["id"]
    base = {
        "categoryId": expense,
        "accountId": client.account("Conta"),
        "type": "EXPENSE",
        "description": "Curso",
        "amount": 950,
    }
    entry = client.create("/transactions", {**base, "date": DAY})
    client.create("/recurrences", {**base, "frequency": "MONTHLY", "nextDate": DAY})
    client.create("/budgets", {"month": MONTH, "limit": 1_000, "categoryId": expense})
    path = f"/categories/{expense}"
    missing = client.send("DELETE", path, status=400)
    assert missing.json()["fields"]["replacementId"]
    client.send("DELETE", path, {"replacementId": foreign}, 404)
    client.send("DELETE", path, {"replacementId": client.income["id"]}, 400)
    client.send("DELETE", path, {"replacementId": expense}, 400)
    conflicting = client.create("/budgets", {"month": MONTH, "limit": 1_800, "categoryId": another})
    client.send("DELETE", path, {"replacementId": another}, 400)
    assert client.history()["items"][0]["categoryId"] == expense
    client.send("DELETE", f"/budgets/{conflicting}")
    client.send("DELETE", path, {"replacementId": another})
    (item,) = client.history()["items"]
    assert item["id"] == entry
    assert item["categoryId"] == another
    assert client.get("/recurrences")[0]["categoryId"] == another
    (budget,) = client.budgets()
    assert budget["categoryId"] == another
    assert budget["spent"] == 950
    client.send("DELETE", path, status=404)
    client.send("DELETE", "/categories/" + client.income["id"])
