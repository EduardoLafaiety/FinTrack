"""Cálculos em centavos, sem ponto flutuante nas somas ou no JSON."""

from collections.abc import Iterable, Mapping
from decimal import Decimal
from typing import Any

Rows = Iterable[Mapping[str, Any]]


def cents(value: int | Decimal) -> int:
    # SUM(bigint) chega como Decimal. O cliente usa inteiros seguros de JavaScript.
    if abs(value) > 2**53 - 1:
        raise OverflowError("Total fora da faixa exata.")
    return int(value)


def totals(entries: Rows) -> dict[str, int]:
    income = expense = 0
    for entry in entries:
        if entry["type"] == "INCOME":
            income += cents(entry["amount"])
        elif entry["type"] == "EXPENSE":
            expense += cents(entry["amount"])
    return {"income": cents(income), "expense": cents(expense)}


def balances(accounts: Rows, entries: Rows) -> dict[str, int]:
    amounts = {a["id"]: cents(a["initialBalance"]) for a in accounts}
    for entry in entries:
        amount = cents(entry["amount"])
        amounts[entry["accountId"]] += amount if entry["type"] == "INCOME" else -amount
        if entry["type"] == "TRANSFER":
            amounts[entry["destinationId"]] += amount
    return {key: cents(value) for key, value in amounts.items()}


def daily_balances(month: str, closing: int, entries: Rows, account_id: str | None = None):
    changes = {month + "-01": 0}
    for entry in entries:
        day = entry["date"]
        if not day.startswith(month):
            continue
        amount = cents(entry["amount"])
        if entry["type"] == "TRANSFER":
            delta = 0
            if account_id:
                delta = -amount if entry["accountId"] == account_id else amount
        else:
            delta = amount if entry["type"] == "INCOME" else -amount
        changes[day] = changes.get(day, 0) + delta

    # Partindo do fechamento, cada ponto já inclui as movimentações do próprio dia.
    points = []
    for day in sorted(changes, reverse=True):
        points.append({"date": day, "balance": cents(closing)})
        closing -= changes[day]
    return points[::-1]
