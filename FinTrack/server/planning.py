"""Limites mensais e confirmações de recorrências."""

from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import BaseModel, StrictBool, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from .auth import Auth
from .catalog import check_account, check_category
from .dates import following_date
from .db import Db, lock_user
from .errors import Problem, invalid, required
from .ledger import spending
from .ledger_math import cents
from .models import Budget, Category, Entry, Recurrence
from .validation import Amount, Day, Flow, Id, Month, check_day

router = APIRouter()


class BudgetInput(BaseModel):
    month: Month
    categoryId: Id
    limit: Amount


class RecurrenceInput(BaseModel):
    type: Flow
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)
    ]
    amount: Amount
    accountId: Id
    categoryId: Id
    frequency: Literal["WEEKLY", "MONTHLY", "YEARLY"]
    nextDate: Day


class RecurrenceEdit(RecurrenceInput):
    paused: StrictBool


class Occurrence(BaseModel):
    date: Day


@router.get("/budgets")
def budgets(db: Db, auth: Auth, month: Month):
    rows = db.scalars(
        select(Budget)
        .join(Category, Category.id == Budget.categoryId)
        .where(Budget.userId == auth.id, Budget.month == month)
        .order_by(Category.name)
    )
    amounts = {group["categoryId"]: group["amount"] for group in spending(db, auth.id, month)}
    return [
        {
            "id": row.id,
            "categoryId": row.categoryId,
            "month": month,
            "limit": cents(row.limit),
            "spent": amounts.get(row.categoryId, 0),
        }
        for row in rows
    ]


def _save_budget(db: Session, user_id: str, data: BudgetInput, id: str | None = None):
    lock_user(db, user_id)
    if id:
        row = required(db.scalar(select(Budget).filter_by(userId=user_id, id=id)))
    else:
        row = Budget(userId=user_id)
    check_category(db, user_id, data.categoryId, "EXPENSE", row.categoryId)
    row.month, row.categoryId, row.limit = data.month, data.categoryId, data.limit
    db.add(row)
    db.flush()
    return {"id": row.id}


@router.post("/budgets")
def create_budget(db: Db, auth: Auth, data: BudgetInput):
    return _save_budget(db, auth.id, data)


@router.put("/budgets/{id}")
def edit_budget(db: Db, auth: Auth, id: Id, data: BudgetInput):
    return _save_budget(db, auth.id, data, id)


@router.delete("/budgets/{id}")
def delete_budget(db: Db, auth: Auth, id: Id):
    lock_user(db, auth.id)
    db.delete(required(db.scalar(select(Budget).filter_by(userId=auth.id, id=id))))
    return {"id": id}


@router.get("/recurrences")
def recurrences(db: Db, auth: Auth):
    rows = db.scalars(
        select(Recurrence)
        .where(Recurrence.userId == auth.id)
        .order_by(Recurrence.paused, Recurrence.nextDate, Recurrence.id)
    )
    return [
        {
            "id": row.id,
            "type": row.type,
            "description": row.description,
            "accountId": row.accountId,
            "categoryId": row.categoryId,
            "frequency": row.frequency,
            "paused": row.paused,
            "amount": cents(row.amount),
            "nextDate": row.nextDate.isoformat(),
        }
        for row in rows
    ]


def _save_recurrence(db: Session, user_id: str, data: RecurrenceInput, id: str | None = None):
    lock_user(db, user_id)
    if id:
        row = required(db.scalar(select(Recurrence).filter_by(userId=user_id, id=id)))
    else:
        row = Recurrence(userId=user_id)
    paused = isinstance(data, RecurrenceEdit) and data.paused
    check_account(db, user_id, data.accountId, "accountId", row.accountId if paused else None)
    check_category(db, user_id, data.categoryId, data.type, row.categoryId if paused else None)
    if row.lastConfirmedDate and data.nextDate <= row.lastConfirmedDate:
        invalid("nextDate", "Escolha uma data posterior à última confirmação.")
    if row.nextDate != data.nextDate:
        row.referenceDate = data.nextDate
    for field, value in data.model_dump().items():
        setattr(row, field, value)
    db.add(row)
    db.flush()
    return {"id": row.id}


@router.post("/recurrences")
def create_recurrence(db: Db, auth: Auth, data: RecurrenceInput):
    return _save_recurrence(db, auth.id, data)


@router.put("/recurrences/{id}")
def edit_recurrence(db: Db, auth: Auth, id: Id, data: RecurrenceEdit):
    return _save_recurrence(db, auth.id, data, id)


@router.post("/recurrences/{id}/confirm")
def confirm(db: Db, auth: Auth, id: Id, data: Occurrence):
    check_day(data.date, auth.demo)
    lock_user(db, auth.id)
    row = required(db.scalar(select(Recurrence).filter_by(userId=auth.id, id=id)))
    # A data da ocorrência permanece a original mesmo após editar a data contábil.
    existing = db.scalar(
        select(Entry.id).filter_by(userId=auth.id, recurrenceId=id, occurrenceDate=data.date)
    )
    if existing:
        return {"id": existing}
    if row.paused:
        raise Problem(409, "Retome a recorrência antes de confirmar.")
    if data.date != row.nextDate:
        raise Problem(409, "O vencimento mudou. Atualize a página.")
    check_account(db, auth.id, row.accountId, "accountId")
    check_category(db, auth.id, row.categoryId, row.type)
    entry = Entry(
        userId=auth.id,
        type=row.type,
        description=row.description,
        amount=row.amount,
        accountId=row.accountId,
        categoryId=row.categoryId,
        date=data.date,
        recurrenceId=id,
        occurrenceDate=data.date,
    )
    db.add(entry)
    row.lastConfirmedDate = data.date
    row.nextDate = following_date(row.referenceDate, data.date, row.frequency)
    db.flush()
    return {"id": entry.id}
