"""Mapeamento do esquema PostgreSQL já usado pelo FinTrack.

Os nomes das colunas, enums e chaves são os do banco existente. O DDL versionado
em migrations é a fonte de verdade para os índices e as restrições compostas.
"""

from datetime import date as DateValue
from datetime import datetime
from uuid import uuid4

from sqlalchemy import CHAR, BigInteger, ForeignKey, String, Text, false, func
from sqlalchemy.dialects.postgresql import ENUM, TIMESTAMP, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

uuid = UUID(as_uuid=False)
timestamp = TIMESTAMP(timezone=True, precision=3)
flow = ENUM("INCOME", "EXPENSE", name="Flow", create_type=False)
kind = ENUM("INCOME", "EXPENSE", "TRANSFER", name="Kind", create_type=False)
frequency = ENUM("WEEKLY", "MONTHLY", "YEARLY", name="Frequency", create_type=False)
account_type = ENUM(
    "CHECKING", "SAVINGS", "CASH", "INVESTMENT", "OTHER", name="AccountType", create_type=False
)


class Base(DeclarativeBase):
    pass


class Identified:
    id: Mapped[str] = mapped_column(uuid, primary_key=True, default=lambda: str(uuid4()))


class Owned:
    userId: Mapped[str] = mapped_column(uuid, ForeignKey("User.id", ondelete="CASCADE"))


class User(Identified, Base):
    __tablename__ = "User"

    name: Mapped[str] = mapped_column(String(60))
    email: Mapped[str] = mapped_column(String(254), unique=True)
    passwordHash: Mapped[str] = mapped_column(Text)


class Session(Owned, Base):
    __tablename__ = "Session"

    hash: Mapped[str] = mapped_column(CHAR(64), primary_key=True)
    expiresAt: Mapped[datetime] = mapped_column(timestamp)


class Account(Identified, Owned, Base):
    __tablename__ = "Account"

    name: Mapped[str] = mapped_column(String(60))
    type: Mapped[str] = mapped_column(account_type)
    initialBalance: Mapped[int] = mapped_column(BigInteger)
    archived: Mapped[bool] = mapped_column(server_default=false())


class Category(Identified, Owned, Base):
    __tablename__ = "Category"

    name: Mapped[str] = mapped_column(String(60))
    type: Mapped[str] = mapped_column(flow)
    icon: Mapped[str] = mapped_column(String(40))
    color: Mapped[str] = mapped_column(CHAR(7))
    archived: Mapped[bool] = mapped_column(server_default=false())


class Entry(Identified, Owned, Base):
    __tablename__ = "Entry"

    type: Mapped[str] = mapped_column(kind)
    description: Mapped[str] = mapped_column(String(160))
    date: Mapped[DateValue]
    amount: Mapped[int] = mapped_column(BigInteger)
    createdAt: Mapped[datetime] = mapped_column(timestamp, server_default=func.now())
    accountId: Mapped[str] = mapped_column(uuid)
    destinationId: Mapped[str | None] = mapped_column(uuid)
    categoryId: Mapped[str | None] = mapped_column(uuid)
    recurrenceId: Mapped[str | None] = mapped_column(uuid)
    occurrenceDate: Mapped[DateValue | None]


class Budget(Identified, Owned, Base):
    __tablename__ = "Budget"

    categoryId: Mapped[str] = mapped_column(uuid)
    month: Mapped[str] = mapped_column(CHAR(7))
    limit: Mapped[int] = mapped_column(BigInteger)


class Recurrence(Identified, Owned, Base):
    __tablename__ = "Recurrence"

    accountId: Mapped[str] = mapped_column(uuid)
    categoryId: Mapped[str] = mapped_column(uuid)
    type: Mapped[str] = mapped_column(flow)
    description: Mapped[str] = mapped_column(String(160))
    amount: Mapped[int] = mapped_column(BigInteger)
    frequency: Mapped[str] = mapped_column(frequency)
    nextDate: Mapped[DateValue]
    referenceDate: Mapped[DateValue]
    lastConfirmedDate: Mapped[DateValue | None]
    paused: Mapped[bool] = mapped_column(server_default=false())
