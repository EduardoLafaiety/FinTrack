"""Dados fictícios isolados por navegador, também usados pela edição estática."""

import json
from datetime import date
from uuid import uuid4

from sqlalchemy import delete
from sqlalchemy.orm import Session

from .config import ROOT
from .models import Account, Budget, Category, Entry, Recurrence, User

_DATA = json.loads((ROOT / "prisma" / "fintrack-demo.json").read_text(encoding="utf-8"))
DEMO_DAY = date.fromisoformat(_DATA["date"])
DEMO_EMAIL = _DATA["email"]
DEMO_SCHEME = "demo-v1"


def _populate(db: Session, user_id: str) -> None:
    accounts = {row["name"]: Account(userId=user_id, **row) for row in _DATA["accounts"]}
    categories = {row["name"]: Category(userId=user_id, **row) for row in _DATA["categories"]}
    db.add_all([*accounts.values(), *categories.values()])
    db.flush()

    for row in _DATA["entries"]:
        destination = accounts[row["destination"]] if "destination" in row else None
        category = None if destination else categories[row["category"]]
        db.add(
            Entry(
                userId=user_id,
                date=date.fromisoformat(row["date"]),
                description=row["description"],
                amount=row["amount"],
                accountId=accounts[row["account"]].id,
                type=category.type if category else "TRANSFER",
                categoryId=category.id if category else None,
                destinationId=destination.id if destination else None,
            )
        )
    for row in _DATA["budgets"]:
        db.add(
            Budget(
                userId=user_id,
                month=row["month"],
                limit=row["limit"],
                categoryId=categories[row["category"]].id,
            )
        )
    for row in _DATA["recurrences"]:
        category = categories[row["category"]]
        due = date.fromisoformat(row["nextDate"])
        db.add(
            Recurrence(
                userId=user_id,
                accountId=accounts[row["account"]].id,
                categoryId=category.id,
                type=category.type,
                description=row["description"],
                amount=row["amount"],
                frequency=row["frequency"],
                nextDate=due,
                referenceDate=due,
            )
        )


def create_demo(db: Session) -> User:
    user = User(
        name=_DATA["name"],
        email=f"{uuid4()}@demo.fintrack.invalid",
        passwordHash=DEMO_SCHEME,
    )
    db.add(user)
    db.flush()
    _populate(db, user.id)
    return user


def reset_demo(db: Session, user: User) -> None:
    # A rota já verificou a sessão de demonstração e bloqueou a linha do titular.
    user.name = _DATA["name"]
    for model in (Entry, Budget, Recurrence, Account, Category):
        db.execute(delete(model).where(model.userId == user.id))
    _populate(db, user.id)
