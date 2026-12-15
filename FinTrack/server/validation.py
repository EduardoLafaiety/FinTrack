import re
from datetime import date
from typing import Annotated, Literal

from pydantic import AfterValidator, BeforeValidator, Field, StringConstraints

from .dates import today
from .demo import DEMO_DAY
from .errors import invalid


def _id(value: str) -> str:
    if not re.fullmatch(
        r"[\da-fA-F]{8}-[\da-fA-F]{4}-[1-8][\da-fA-F]{3}-[89aAbB][\da-fA-F]{3}-[\da-fA-F]{12}",
        value,
        re.ASCII,
    ) and value.lower() not in {
        "00000000-0000-0000-0000-000000000000",
        "ffffffff-ffff-ffff-ffff-ffffffffffff",
    }:
        raise ValueError("Identificador inválido.")
    return value.lower()


def _year(value: str) -> str:
    if not "0002" <= value < "9999":
        raise ValueError("Ano fora do intervalo aceito.")
    return value


def _day(value: object) -> date:
    message = "Use uma data válida no formato AAAA-MM-DD."
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError(message)
    _year(value)
    try:
        return date.fromisoformat(value)
    except ValueError as error:
        raise ValueError(message) from error


def _month(value: str) -> str:
    if not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", value):
        raise ValueError("Use AAAA-MM.")
    return _year(value)


def check_day(value: date, demo: bool) -> None:
    if value > (DEMO_DAY if demo else today()):
        invalid("date", "Use hoje ou uma data anterior. Para previsões, cadastre uma recorrência.")


Id = Annotated[str, AfterValidator(_id)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Flow = Literal["INCOME", "EXPENSE"]
Kind = Literal["INCOME", "EXPENSE", "TRANSFER"]
Money = Annotated[int, Field(strict=True, ge=-99_999_999_999, le=99_999_999_999)]
Amount = Annotated[Money, Field(gt=0)]
Month = Annotated[str, AfterValidator(_month)]
Day = Annotated[date, BeforeValidator(_day)]
