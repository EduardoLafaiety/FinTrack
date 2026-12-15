"""Regras de valores monetários e de calendário, sem acesso ao banco."""

from datetime import date
from decimal import Decimal

import pytest

from server.dates import following_date, month_offset
from server.ledger_math import balances, cents, daily_balances, totals


def test_subtotals_and_safe_integer_range():
    assert cents(9_007_199_254_740_991) == 2**53 - 1
    # PostgreSQL devolve o SUM de valores BIGINT como NUMERIC.
    assert cents(Decimal("-9007199254740991")) == -(2**53 - 1)
    for value in (2**53, -(2**53)):
        with pytest.raises(OverflowError):
            cents(value)
    assert totals(
        [
            {"type": "INCOME", "amount": 10},
            {"type": "EXPENSE", "amount": 7},
            {"type": "INCOME", "amount": 20},
            {"type": "TRANSFER", "amount": 1_000},
        ]
    ) == {"income": 30, "expense": 7}


def test_transfer_changes_both_balances_and_allows_negative_origin():
    result = balances(
        [
            {"id": "A", "initialBalance": 10},
            {"id": "B", "initialBalance": 30},
            {"id": "C", "initialBalance": -5},
        ],
        [
            {"type": "INCOME", "amount": 15, "accountId": "A", "destinationId": None},
            {"type": "EXPENSE", "amount": 5, "accountId": "B", "destinationId": None},
            {"type": "TRANSFER", "amount": 40, "accountId": "A", "destinationId": "B"},
        ],
    )
    assert result == {"A": -15, "B": 65, "C": -5}
    assert sum(result.values()) == 45


def test_daily_balances_aggregate_same_day_and_include_empty_months():
    daily = daily_balances(
        "2026-12",
        700,
        [
            {"date": "2026-11-30", "accountId": "A", "type": "EXPENSE", "amount": 350},
            {"date": "2026-12-28", "accountId": "A", "type": "EXPENSE", "amount": 450},
            {"date": "2026-12-01", "accountId": "A", "type": "INCOME", "amount": 800},
            {"date": "2026-12-28", "accountId": "B", "type": "INCOME", "amount": 300},
            {"date": "2026-12-28", "accountId": "A", "type": "TRANSFER", "amount": 350},
            {"date": "2026-12-04", "accountId": "A", "type": "INCOME", "amount": 50},
        ],
    )
    assert daily == [
        {"date": "2026-12-01", "balance": 800},
        {"date": "2026-12-04", "balance": 850},
        {"date": "2026-12-28", "balance": 700},
    ]
    assert daily_balances("2027-01", -175, []) == [{"date": "2027-01-01", "balance": -175}]


def test_monthly_recurrence_recovers_reference_day_after_short_months():
    anchor = date(2023, 1, 31)
    february = following_date(anchor, anchor, "MONTHLY")
    assert february == date(2023, 2, 28)
    assert following_date(anchor, february, "MONTHLY") == date(2023, 3, 31)
    assert following_date(anchor, date(2024, 1, 31), "MONTHLY") == date(2024, 2, 29)
    assert following_date(anchor, date(2024, 3, 31), "MONTHLY") == date(2024, 4, 30)
    assert following_date(anchor, date(2024, 4, 30), "MONTHLY") == date(2024, 5, 31)


def test_new_year_and_leap_year_follow_civil_calendar():
    assert month_offset("2024-01", -1) == "2023-12"
    december = date(2023, 12, 29)
    assert following_date(december, december, "WEEKLY") == date(2024, 1, 5)
    leap_day = date(2024, 2, 29)
    assert following_date(leap_day, leap_day, "YEARLY") == date(2025, 2, 28)
    assert following_date(leap_day, date(2027, 2, 28), "YEARLY") == date(2028, 2, 29)
