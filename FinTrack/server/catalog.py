"""Contas, categorias e validação dos vínculos de um titular."""

import re
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, StrictBool, field_validator
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .auth import Auth
from .db import Db, lock_user
from .errors import invalid, required
from .models import Account, Budget, Category, Entry, Recurrence
from .validation import Flow, Id, Money, Name

router = APIRouter()


class AccountInput(BaseModel):
    name: Name
    type: Literal["CHECKING", "SAVINGS", "CASH", "INVESTMENT", "OTHER"]
    initialBalance: Money


class AccountEdit(AccountInput):
    archived: StrictBool


class CategoryInput(BaseModel):
    name: Name
    type: Flow
    icon: str
    color: str

    @field_validator("icon")
    @classmethod
    def icon_format(cls, value: str) -> str:
        if not re.fullmatch("[a-z][a-z0-9-]{0,39}", value):
            raise ValueError("Ícone inválido.")
        return value

    @field_validator("color")
    @classmethod
    def color_format(cls, value: str) -> str:
        if not re.fullmatch("#[a-fA-F0-9]{6}", value):
            raise ValueError("Use uma cor hexadecimal, como #7754db.")
        return value


class CategoryEdit(CategoryInput):
    archived: StrictBool


class Replacement(BaseModel):
    replacementId: Id | None = None


def check_account(
    db: Session, user_id: str, id: str, field: str, previous: str | None = None
) -> None:
    row = required(db.scalar(select(Account).filter_by(userId=user_id, id=id)), field)
    if row.archived and previous != id:
        invalid(field, "Selecione uma conta ativa.")


def check_category(
    db: Session, user_id: str, id: str, flow: str, previous: str | None = None
) -> None:
    row = required(db.scalar(select(Category).filter_by(userId=user_id, id=id)), "categoryId")
    if row.archived and previous != id:
        invalid("categoryId", "Selecione uma categoria ativa.")
    if row.type != flow:
        invalid("categoryId", "Categoria incompatível com o tipo selecionado.")


@router.get("/categories")
def categories(db: Db, auth: Auth):
    rows = db.execute(
        select(
            Category.id,
            Category.name,
            Category.type,
            Category.color,
            Category.icon,
            Category.archived,
        )
        .where(Category.userId == auth.id)
        .order_by(Category.archived, Category.name)
    )
    return [dict(row) for row in rows.mappings()]


@router.post("/accounts")
def create_account(db: Db, auth: Auth, data: AccountInput):
    lock_user(db, auth.id)
    row = Account(userId=auth.id, **data.model_dump())
    db.add(row)
    db.flush()
    return {"id": row.id}


@router.put("/accounts/{id}")
def edit_account(db: Db, auth: Auth, id: Id, data: AccountEdit):
    lock_user(db, auth.id)
    row = required(db.scalar(select(Account).filter_by(userId=auth.id, id=id)))
    row.name, row.type = data.name, data.type
    row.initialBalance, row.archived = data.initialBalance, data.archived
    if data.archived:
        db.execute(update(Recurrence).filter_by(userId=auth.id, accountId=id).values(paused=True))
    return {"id": id}


@router.post("/categories")
def create_category(db: Db, auth: Auth, data: CategoryInput):
    lock_user(db, auth.id)
    row = Category(userId=auth.id, **data.model_dump())
    db.add(row)
    db.flush()
    return {"id": row.id}


@router.put("/categories/{id}")
def edit_category(db: Db, auth: Auth, id: Id, data: CategoryEdit):
    lock_user(db, auth.id)
    row = required(db.scalar(select(Category).filter_by(userId=auth.id, id=id)))
    if row.type != data.type:
        invalid("type", "O tipo da categoria não pode ser alterado.")
    row.name, row.icon, row.color, row.archived = data.name, data.icon, data.color, data.archived
    if data.archived:
        db.execute(update(Recurrence).filter_by(userId=auth.id, categoryId=id).values(paused=True))
    return {"id": id}


@router.delete("/categories/{id}")
def delete_category(db: Db, auth: Auth, id: Id, data: Replacement | None = None):
    lock_user(db, auth.id)
    source = required(db.scalar(select(Category).filter_by(userId=auth.id, id=id)))
    target_id = data.replacementId if data else None
    links = (Entry, Budget, Recurrence)
    if target_id:
        if id == target_id:
            invalid("replacementId", "Escolha outra categoria.")
        target = required(
            db.scalar(select(Category).filter_by(userId=auth.id, id=target_id)), "replacementId"
        )
        if target.archived or target.type != source.type:
            invalid("replacementId", "Escolha uma categoria ativa do mesmo tipo.")
        months = select(Budget.month).filter_by(userId=auth.id, categoryId=id)
        conflict = (
            select(Budget.id)
            .filter_by(userId=auth.id, categoryId=target_id)
            .where(Budget.month.in_(months))
        )
        if db.scalar(conflict):
            invalid(
                "replacementId",
                "O destino já possui um limite no mesmo mês. Ajuste os orçamentos antes de continuar.",
            )
        for model in links:
            db.execute(
                update(model).filter_by(userId=auth.id, categoryId=id).values(categoryId=target_id)
            )
    elif any(
        db.scalar(select(model.id).filter_by(userId=auth.id, categoryId=id).limit(1))
        for model in links
    ):
        invalid(
            "replacementId",
            "Escolha uma categoria para receber os lançamentos, orçamentos ou recorrências vinculados.",
        )
    db.delete(source)
    return {"id": id}
