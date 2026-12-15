"""Perfis, autenticação por sessão e acesso à demonstração."""

import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from hashlib import scrypt, sha256
from secrets import compare_digest, token_hex
from threading import BoundedSemaphore
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Response
from pydantic import AfterValidator, BaseModel
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DbSession

from .config import PRODUCTION
from .db import Db
from .demo import DEMO_EMAIL, DEMO_SCHEME, create_demo, reset_demo
from .errors import Problem, invalid
from .models import Category, Session, User
from .validation import Name

router = APIRouter()
_SESSION_SECONDS = 7 * 86400
_DEMO_SECONDS = 30 * 86400
# Cada derivação consome 32 MiB. Limite o consumo mesmo sob logins concorrentes.
_HASH_SLOTS = BoundedSemaphore(4)

_DEFAULT_CATEGORIES = (
    ("INCOME", "Salário", "briefcase-business", "#B69BFF"),
    ("INCOME", "Freelance", "laptop", "#B9B8CC"),
    ("INCOME", "Rendimentos", "trending-up", "#C98726"),
    ("INCOME", "Outras receitas", "plus", "#8154CB"),
    ("EXPENSE", "Moradia", "house", "#B9B8CC"),
    ("EXPENSE", "Alimentação", "shopping-cart", "#FF5599"),
    ("EXPENSE", "Transporte", "car", "#C98726"),
    ("EXPENSE", "Lazer", "clapperboard", "#B69BFF"),
    ("EXPENSE", "Saúde", "heart-pulse", "#8154CB"),
    ("EXPENSE", "Compras", "shopping-bag", "#CE69CB"),
    ("EXPENSE", "Educação", "graduation-cap", "#379BD9"),
    ("EXPENSE", "Outras despesas", "ellipsis", "#625F9C"),
)


def add_default_categories(db: DbSession, user_id: str) -> dict[str, Category]:
    categories = {
        name: Category(userId=user_id, type=flow, name=name, icon=icon, color=color)
        for flow, name, icon, color in _DEFAULT_CATEGORIES
    }
    db.add_all(categories.values())
    return categories


def _email(value: str) -> str:
    email = value.strip().lower()
    if len(email) > 254 or not re.fullmatch(
        r"(?:[a-z0-9_'+-]+\.)*[a-z0-9_'+-]*[a-z0-9_+-]@(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}",
        email,
    ):
        raise ValueError("E-mail inválido.")
    return email


def _password(value: str) -> str:
    # A validação original e o formulário medem unidades de código UTF-16.
    length = len(value.encode("utf-16-le")) // 2
    if length < 8:
        raise ValueError("Use ao menos 8 caracteres.")
    if length > 128:
        raise ValueError("Use no máximo 128 caracteres.")
    return value


Email = Annotated[str, AfterValidator(_email)]
Password = Annotated[str, AfterValidator(_password)]


class Profile(BaseModel):
    name: Name
    email: Email


class Registration(Profile):
    password: Password


class Login(BaseModel):
    email: Email
    password: Password


class ChangePassword(BaseModel):
    currentPassword: Password
    newPassword: Password


def _derive(password: str, salt: str) -> str:
    # Compatibilidade com scrypt-v1 do Node: o salt é texto hexadecimal em UTF-8.
    with _HASH_SLOTS:
        return scrypt(
            password.encode(), salt=salt.encode(), n=32768, r=8, p=3, maxmem=64 * 1024**2, dklen=64
        ).hex()


def hash_password(password: str) -> str:
    salt = token_hex(16)
    return f"scrypt-v1${salt}${_derive(password, salt)}"


def check_password(password: str, encoded: str | None) -> bool:
    parts = (encoded or "").split("$")
    valid = len(parts) == 3 and parts[0] == "scrypt-v1"
    # Faça o mesmo cálculo mesmo se o e-mail não existir.
    candidate = _derive(password, parts[1] if valid else "unknown-user")
    return valid and compare_digest(candidate.encode(), parts[2].encode())


@dataclass(frozen=True)
class Identity:
    user: User
    session_hash: str

    @property
    def id(self) -> str:
        return self.user.id

    @property
    def demo(self) -> bool:
        return self.user.passwordHash == DEMO_SCHEME


def _public(user: User) -> dict:
    if user.passwordHash == DEMO_SCHEME:
        return {"id": user.id, "name": user.name, "email": DEMO_EMAIL, "demo": True}
    return {"id": user.id, "name": user.name, "email": user.email}


def _digest(token: str, demo: bool) -> str:
    # O prefixo separa a chave da demonstração do identificador de sessão.
    return sha256((("demo:" if demo else "") + token).encode()).hexdigest()


def _lookup(db: DbSession, token: str | None, *, demo: bool = False) -> Identity | None:
    if not token or not re.fullmatch("[0-9a-f]{64}", token):
        return None
    digest = _digest(token, demo)
    user = db.scalar(
        select(User)
        .join(Session, Session.userId == User.id)
        .where(Session.hash == digest, Session.expiresAt > datetime.now(UTC))
    )
    return Identity(user, digest) if user else None


def authenticate(db: Db, ft_session: Annotated[str | None, Cookie()] = None) -> Identity:
    identity = _lookup(db, ft_session)
    if identity is None:
        raise Problem(401, "Entre para continuar.")
    return identity


Auth = Annotated[Identity, Depends(authenticate)]


def _personal(auth: Auth) -> Identity:
    if auth.demo:
        raise Problem(403, "A demonstração não utiliza senha.")
    return auth


def _issue(db: DbSession, response: Response, user: User, *, demo: bool = False) -> None:
    token = token_hex(32)
    lifetime = _DEMO_SECONDS if demo else _SESSION_SECONDS
    digest = _digest(token, demo)
    db.add(
        Session(
            hash=digest, userId=user.id, expiresAt=datetime.now(UTC) + timedelta(seconds=lifetime)
        )
    )
    response.set_cookie(
        "ft_demo" if demo else "ft_session",
        token,
        path="/api/auth/demo" if demo else "/",
        max_age=lifetime,
        httponly=True,
        secure=PRODUCTION,
        samesite="lax",
    )


def _sign_in(db: DbSession, response: Response, user: User) -> dict:
    db.execute(
        delete(Session).where(Session.userId == user.id, Session.expiresAt <= datetime.now(UTC))
    )
    _issue(db, response, user)
    db.flush()
    return _public(user)


@router.post("/auth/register")
def register(body: Registration, db: Db, response: Response):
    user = User(name=body.name, email=body.email, passwordHash=hash_password(body.password))
    db.add(user)
    db.flush()
    add_default_categories(db, user.id)
    return _sign_in(db, response, user)


@router.post("/auth/login")
def login(body: Login, db: Db, response: Response):
    user = db.scalar(select(User).where(User.email == body.email))
    denied = Problem(401, "E-mail ou senha inválidos.")
    if not check_password(body.password, user.passwordHash if user else None) or user is None:
        raise denied
    # Se as credenciais mudaram durante o scrypt, não emita uma sessão antiga.
    password_hash = user.passwordHash
    db.refresh(user, with_for_update=True)
    if user.email != body.email or user.passwordHash != password_hash:
        raise denied
    return _sign_in(db, response, user)


@router.post("/auth/demo")
def enter_demo(db: Db, response: Response, ft_demo: Annotated[str | None, Cookie()] = None):
    identity = _lookup(db, ft_demo, demo=True)
    if identity and identity.demo:
        return _sign_in(db, response, identity.user)
    user = create_demo(db)
    _issue(db, response, user, demo=True)
    return _sign_in(db, response, user)


@router.post("/auth/demo/reset")
def restore_demo(db: Db, auth: Auth):
    db.refresh(auth.user, with_for_update=True)
    if not auth.demo:
        raise Problem(403, "Apenas um espaço de demonstração pode ser restaurado.")
    reset_demo(db, auth.user)
    db.flush()
    return _public(auth.user)


@router.get("/auth/me")
def me(auth: Auth):
    return _public(auth.user)


@router.post("/auth/logout")
def logout(db: Db, auth: Auth, response: Response):
    db.execute(delete(Session).where(Session.userId == auth.id, Session.hash == auth.session_hash))
    response.delete_cookie("ft_session", path="/", httponly=True, secure=PRODUCTION, samesite="lax")
    return {"ok": True}


@router.put("/profile")
def edit_profile(body: Profile, db: Db, auth: Auth):
    user = auth.user
    db.refresh(user, with_for_update=True)
    if auth.demo:
        if body.email != DEMO_EMAIL:
            invalid("email", "A demonstração usa um e-mail fictício fixo.")
    else:
        user.email = body.email
    user.name = body.name
    db.flush()
    return _public(user)


@router.put("/password")
def change_password(
    body: ChangePassword, db: Db, auth: Annotated[Identity, Depends(_personal)], response: Response
):
    user = auth.user
    old_hash = user.passwordHash
    if not check_password(body.currentPassword, old_hash):
        invalid("currentPassword", "Senha atual incorreta.")
    new_hash = hash_password(body.newPassword)
    db.refresh(user, with_for_update=True)
    if user.passwordHash != old_hash:
        raise Problem(404, "Registro não encontrado.")
    user.passwordHash = new_hash
    db.execute(delete(Session).where(Session.userId == auth.id))
    return _sign_in(db, response, user)
