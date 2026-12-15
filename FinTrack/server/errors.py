"""Respostas de erro compatíveis com os formulários do FinTrack."""

import logging
from typing import Never

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException

log = logging.getLogger("uvicorn.error")


class Problem(Exception):
    def __init__(self, status: int, message: str, fields: dict[str, str] | None = None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.fields = fields

    def response(self) -> JSONResponse:
        body = {"message": self.message}
        if self.fields is not None:
            body["fields"] = self.fields
        return JSONResponse(body, self.status)


def invalid(field: str, message: str) -> Never:
    raise Problem(400, message, {field: message})


def required[T](record: T | None, field: str | None = None) -> T:
    if record is None:
        message = "Registro não encontrado."
        raise Problem(404, message, {field: message} if field else None)
    return record


def _validation_message(field: str, issue: dict) -> str:
    kind = issue["type"]
    if kind == "value_error":
        return str(issue["ctx"]["error"])
    if field in {"amount", "initialBalance", "limit"}:
        if kind in {"greater_than", "greater_than_equal"} and field != "initialBalance":
            return "O valor precisa ser maior que zero."
        if kind == "int_type":
            return "Informe centavos inteiros."
        return "Valor fora do intervalo aceito."
    if kind == "string_too_long":
        return f"Use no máximo {issue['ctx']['max_length']} caracteres."
    if kind in {"missing", "string_too_short"}:
        return {"name": "Informe um nome.", "description": "Informe uma descrição."}.get(
            field, "Preencha este campo."
        )
    return "Valor inválido."


def configure_errors(app: FastAPI) -> None:
    @app.exception_handler(Problem)
    async def problem(_: Request, exc: Problem):
        return exc.response()

    @app.exception_handler(RequestValidationError)
    async def validation(_: Request, exc: RequestValidationError):
        fields = {}
        for issue in exc.errors():
            if issue["type"] == "json_invalid":
                return Problem(400, "Requisição inválida.").response()
            if len(issue["loc"]) > 1:
                field = issue["loc"][1]
                fields.setdefault(field, _validation_message(field, issue))
        return Problem(400, "Confira os dados informados.", fields).response()

    @app.exception_handler(HTTPException)
    async def http(_: Request, exc: HTTPException):
        if exc.status_code in {404, 405}:
            return Problem(404, "Rota não encontrada.").response()
        return Problem(exc.status_code, "Requisição inválida.").response()

    @app.exception_handler(IntegrityError)
    async def integrity(request: Request, exc: IntegrityError):
        if getattr(exc.orig, "sqlstate", None) == "23505":
            constraint = exc.orig.diag.constraint_name
            field, message = {
                "User_email_key": ("email", "Já existe um cadastro com este e-mail."),
                "Budget_userId_month_categoryId_key": (
                    "categoryId",
                    "Já existe um limite para esta categoria neste mês.",
                ),
            }.get(
                constraint,
                ("name", "Este nome já está em uso. Confira também os itens arquivados."),
            )
            return Problem(409, message, {field: message}).response()
        return failure(request, exc)


def failure(request: Request, exc: Exception) -> JSONResponse:
    # Não registre cookies, valores financeiros, texto de SQL ou parâmetros da URL.
    log.error("Falha ao atender %s (%s)", request.method, type(exc).__name__)
    return Problem(500, "Não foi possível concluir a operação. Tente novamente.").response()
