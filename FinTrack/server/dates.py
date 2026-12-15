"""Dias civis armazenados como DATE, independentes do fuso do servidor."""

from calendar import monthrange
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

SAO_PAULO = ZoneInfo("America/Sao_Paulo")


def today() -> date:
    return datetime.now(SAO_PAULO).date()


def month_offset(month: str, delta: int) -> str:
    year, number = map(int, month.split("-"))
    year, index = divmod(year * 12 + number - 1 + delta, 12)
    return f"{year:04d}-{index + 1:02d}"


def month_period(month: str) -> tuple[date, date]:
    return date.fromisoformat(month + "-01"), date.fromisoformat(month_offset(month, 1) + "-01")


def following_date(reference: date, current: date, frequency: str) -> date:
    if frequency == "WEEKLY":
        return current + timedelta(days=7)
    advance = 1 if frequency == "MONTHLY" else 12
    target = month_offset(current.isoformat()[:7], advance)
    year, month = map(int, target.split("-"))
    return date(year, month, min(reference.day, monthrange(year, month)[1]))
