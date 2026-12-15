"""Movimentações, saldos, indicadores e exportação do extrato."""

import csv
from dataclasses import dataclass
from io import StringIO
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, StringConstraints
from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.orm import Session, aliased

from .auth import Auth
from .catalog import check_account, check_category
from .dates import month_offset, month_period
from .db import Db, lock_user
from .errors import invalid, required
from .ledger_math import balances, cents, daily_balances, totals
from .models import Account, Category, Entry
from .validation import Amount, Day, Id, Kind, Month, check_day

router = APIRouter()
ORDER = (Entry.date.desc(), Entry.createdAt.desc(), Entry.id.desc())
TYPE_NAMES = {"INCOME": "Receita", "EXPENSE": "Despesa", "TRANSFER": "Transferência"}
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)]


class EntryInput(BaseModel):
    type: Kind
    description: Description | None = None
    date: Day
    amount: Amount
    accountId: Id
    destinationId: Id | None = None
    categoryId: Id | None = None


def _entry(row: Entry):
    return {
        "id": row.id,
        "type": row.type,
        "description": row.description,
        "date": row.date.isoformat(),
        "amount": cents(row.amount),
        "accountId": row.accountId,
        "categoryId": row.categoryId,
        "destinationId": row.destinationId,
    }


def _find(db: Session, user_id: str, entry_id: str) -> Entry:
    return required(db.scalar(select(Entry).where(Entry.userId == user_id, Entry.id == entry_id)))


def _scope(user_id: str, account_id: str | None) -> list[ColumnElement[bool]]:
    where = [Entry.userId == user_id]
    if account_id:
        where.append(or_(Entry.accountId == account_id, Entry.destinationId == account_id))
    return where


def list_accounts(db: Session, user_id: str, month: str | None = None):
    accounts = (
        db.execute(
            select(Account.id, Account.name, Account.type, Account.initialBalance, Account.archived)
            .where(Account.userId == user_id)
            .order_by(Account.archived, Account.name)
        )
        .mappings()
        .all()
    )
    # Uma linha por combinação de tipo, origem e destino, mesmo em extratos longos.
    keys = (Entry.accountId, Entry.destinationId, Entry.type)
    effects = (
        select(*keys, func.sum(Entry.amount).label("amount"))
        .where(Entry.userId == user_id)
        .group_by(*keys)
    )
    if month:
        effects = effects.where(Entry.date < month_period(month)[1])
    current = balances(accounts, db.execute(effects).mappings())
    return [{**account, "balance": current[account["id"]]} for account in accounts]


@router.get("/accounts")
def accounts(db: Db, auth: Auth, month: Month | None = None):
    return list_accounts(db, auth.id, month)


def spending(db: Session, user_id: str, month: str, account_id: str | None = None):
    start, end = month_period(month)
    amount = func.sum(Entry.amount)
    groups = (
        select(Entry.categoryId, amount)
        .where(
            Entry.userId == user_id, Entry.type == "EXPENSE", Entry.date >= start, Entry.date < end
        )
        .group_by(Entry.categoryId)
        .order_by(amount.desc(), Entry.categoryId)
    )
    if account_id:
        groups = groups.where(Entry.accountId == account_id)
    return [
        {"categoryId": required(category_id), "amount": cents(total)}
        for category_id, total in db.execute(groups)
    ]


@router.get("/summary")
def summary(db: Db, auth: Auth, month: Month, accountId: Id | None = None):
    accounts = list_accounts(db, auth.id, month)
    if accountId:
        account = next((a for a in accounts if a["id"] == accountId), None)
        balance = required(account, "accountId")["balance"]
    else:
        balance = cents(sum(a["balance"] for a in accounts))

    where = _scope(auth.id, accountId)
    start, end = month_period(month)
    recent = db.scalars(
        select(Entry).where(*where, Entry.date >= start, Entry.date < end).order_by(*ORDER).limit(5)
    )
    months = [month_offset(month, delta) for delta in range(-5, 1)]
    keys = (Entry.date, Entry.type, Entry.accountId)
    groups = db.execute(
        select(*keys, func.sum(Entry.amount))
        .where(*where, Entry.date >= month_period(months[0])[0], Entry.date < end)
        .group_by(*keys)
    )
    days = {period: [] for period in months}
    for day, kind, account_id, amount in groups:
        iso = day.isoformat()
        days[iso[:7]].append(
            {"date": iso, "type": kind, "accountId": account_id, "amount": cents(amount)}
        )
    monthly = [{"month": period, **totals(rows)} for period, rows in days.items()]
    return {
        "balance": balance,
        "income": monthly[-1]["income"],
        "expense": monthly[-1]["expense"],
        "monthly": monthly,
        "daily": daily_balances(month, balance, days[month], accountId),
        "spending": spending(db, auth.id, month, accountId),
        "recent": [_entry(row) for row in recent],
    }


@dataclass
class Selection:
    where: list[ColumnElement[bool]]
    page: int
    page_size: int


def _matching(
    db: Db,
    auth: Auth,
    start: Annotated[Day | None, Query(alias="from")] = None,
    to: Day | None = None,
    type: Kind | None = None,
    categoryId: Id | None = None,
    accountId: Id | None = None,
    search: Description | None = None,
    page: Annotated[int, Query(ge=1, le=10_000_000)] = 1,
    pageSize: Annotated[int, Query(ge=1, le=100)] = 10,
) -> Selection:
    """Mesmo filtro para a página, os totais e o CSV, inclusive para itens arquivados."""
    if start and to and start > to:
        invalid("to", "A data final não pode preceder a inicial.")
    where = _scope(auth.id, accountId)
    if accountId:
        account = select(Account.id).where(Account.userId == auth.id, Account.id == accountId)
        required(db.scalar(account), "accountId")
    if categoryId:
        category = select(Category.id).where(Category.userId == auth.id, Category.id == categoryId)
        required(db.scalar(category), "categoryId")
        where.append(Entry.categoryId == categoryId)
    if type:
        where.append(Entry.type == type)
    if start:
        where.append(Entry.date >= start)
    if to:
        where.append(Entry.date <= to)
    if search:
        where.append(Entry.description.icontains(search, autoescape=True))
    return Selection(where, page, pageSize)


Filters = Annotated[Selection, Depends(_matching)]


@router.get("/transactions")
def history(db: Db, query: Filters):
    entries = db.scalars(
        select(Entry)
        .where(*query.where)
        .order_by(*ORDER)
        .offset((query.page - 1) * query.page_size)
        .limit(query.page_size)
    )
    groups = (
        db.execute(
            select(Entry.type, func.sum(Entry.amount).label("amount"), func.count().label("count"))
            .where(*query.where)
            .group_by(Entry.type)
        )
        .mappings()
        .all()
    )
    return {
        "items": [_entry(row) for row in entries],
        "total": sum(group["count"] for group in groups),
        **totals(groups),
    }


def _safe_text(value: str | None) -> str:
    # Evita que uma planilha interprete um nome ou descrição como fórmula.
    if not value:
        return ""
    return "'" + value if value.lstrip().startswith(("=", "+", "-", "@")) else value


@router.get("/transactions/export")
def export_history(db: Db, query: Filters) -> Response:
    destination = aliased(Account)
    rows = db.execute(
        select(Entry, Account.name, destination.name, Category.name)
        .join_from(Entry, Account, Entry.accountId == Account.id)
        .outerjoin(destination, Entry.destinationId == destination.id)
        .outerjoin(Category, Entry.categoryId == Category.id)
        .where(*query.where)
        .order_by(*ORDER)
        .execution_options(yield_per=500)
    )
    output = StringIO(newline="")
    output.write("\ufeff")
    writer = csv.writer(output, delimiter=";", lineterminator="\r\n")
    writer.writerow(["Data", "Tipo", "Descrição", "Conta", "Destino", "Categoria", "Valor (R$)"])
    for row, source, target, category in rows:
        writer.writerow(
            [
                row.date.isoformat(),
                TYPE_NAMES[row.type],
                _safe_text(row.description),
                _safe_text(source),
                _safe_text(target),
                _safe_text(category),
                f"{row.amount // 100},{row.amount % 100:02d}",
            ]
        )
    return Response(
        output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="fintrack.csv"'},
    )


@router.get("/transactions/{id}")
def get_entry(db: Db, auth: Auth, id: Id):
    return _entry(_find(db, auth.id, id))


def _save(db: Session, auth: Auth, data: EntryInput, entry_id: str | None = None):
    check_day(data.date, auth.demo)
    lock_user(db, auth.id)
    row = _find(db, auth.id, entry_id) if entry_id else Entry(userId=auth.id)
    check_account(db, auth.id, data.accountId, "accountId", row.accountId)
    if data.type == "TRANSFER":
        if data.categoryId:
            invalid("categoryId", "Transferências não possuem categoria.")
        if not data.destinationId:
            invalid("destinationId", "Informe a conta de destino.")
        if data.destinationId == data.accountId:
            invalid("destinationId", "Escolha uma conta diferente da origem.")
        check_account(db, auth.id, data.destinationId, "destinationId", row.destinationId)
    else:
        if not data.description:
            invalid("description", "Informe uma descrição.")
        if data.destinationId:
            invalid("destinationId", "Esta movimentação não tem destino.")
        if not data.categoryId:
            invalid("categoryId", "Selecione uma categoria.")
        check_category(db, auth.id, data.categoryId, data.type, row.categoryId)

    # Só os campos editáveis são substituídos. A ocorrência original permanece vinculada.
    for field, value in data.model_dump(exclude={"description"}).items():
        setattr(row, field, value)
    row.description = data.description or ""
    db.add(row)
    db.flush()
    return {"id": row.id}


@router.post("/transactions")
def create_entry(db: Db, auth: Auth, data: EntryInput):
    return _save(db, auth, data)


@router.put("/transactions/{id}")
def update_entry(db: Db, auth: Auth, id: Id, data: EntryInput):
    return _save(db, auth, data, id)


@router.delete("/transactions/{id}")
def delete_entry(db: Db, auth: Auth, id: Id):
    lock_user(db, auth.id)
    db.delete(_find(db, auth.id, id))
    return {"id": id}
