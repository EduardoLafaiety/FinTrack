"""Conexão, transações e bloqueio das gravações por titular."""

import os
import re
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import create_engine, make_url, select
from sqlalchemy.orm import Session, sessionmaker

from .config import ROOT
from .errors import required
from .models import User


def database_url():
    value = os.getenv("DATABASE_URL")
    if not value:
        raise RuntimeError(f"Defina DATABASE_URL no ambiente ou no arquivo {ROOT / '.env'}.")
    url = make_url(value)
    if url.get_backend_name() not in {"postgres", "postgresql"}:
        raise RuntimeError("DATABASE_URL deve apontar para um banco PostgreSQL.")
    # A URL usada pelo Prisma inclui schema, que não é um parâmetro do libpq.
    query = dict(url.query)
    schema = query.pop("schema", "public")
    if not isinstance(schema, str) or not re.fullmatch(r"[a-zA-Z_][a-zA-Z0-9_]*", schema):
        raise RuntimeError("Esquema PostgreSQL inválido.")
    options = query.get("options", "")
    query["options"] = f'{options} -c search_path="{schema}"'.strip()
    return url.set(drivername="postgresql+psycopg", query=query)


engine = create_engine(database_url(), pool_pre_ping=True, hide_parameters=True)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


def session(request: Request) -> Iterator[Session]:
    with SessionLocal.begin() as db:
        # O extrato e os totais de uma resposta devem refletir o mesmo instante.
        if request.method in ("GET", "HEAD"):
            db.connection(execution_options={"isolation_level": "REPEATABLE READ"})
        yield db


# A transação termina antes do envio da resposta, inclusive em caso de erro no commit.
Db = Annotated[Session, Depends(session, scope="function")]


def lock_user(db: Session, user_id: str) -> None:
    required(db.scalar(select(User.id).where(User.id == user_id).with_for_update()))
