"""Carga opcional de seis meses para desenvolvimento. Execute python -m server.seed."""

from calendar import monthrange
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .auth import add_default_categories, hash_password
from .config import PRODUCTION
from .dates import month_offset, today
from .db import SessionLocal
from .models import Account, Budget, Category, Entry, Recurrence, User

USER_ID = "faca55a0-de00-4000-8000-000000000001"
EMAIL = "demo@fintrack.test"
# Receitas e despesas, em centavos, do mês mais antigo ao atual.
_MONTHLY = (
    (980_000, 740_000),
    (1_230_000, 790_000),
    (890_000, 620_000),
    (1_290_000, 880_000),
    (1_075_000, 690_000),
    (950_000, 420_000),
)
_LIMITS = {"Alimentação": 150_000, "Transporte": 65_000, "Lazer": 40_000, "Moradia": 230_000}


def _history(
    db: Session,
    current: date,
    categories: dict[str, Category],
    bank: Account,
    cash: Account,
    inter: Account,
) -> None:
    entries = []
    for offset, (income, expense) in enumerate(_MONTHLY, start=1 - len(_MONTHLY)):
        month = month_offset(current.isoformat()[:7], offset)
        first = date.fromisoformat(month + "-01")
        end = monthrange(first.year, first.month)[1] if offset else current.day

        def record(
            slot: int,
            category: str | None,
            description: str,
            amount: int,
            account: Account = bank,
            destination: Account | None = None,
        ) -> None:
            # Distribuição do dia 1º até o fechamento ou até hoje, sem datas futuras.
            day = first.replace(day=1 + (end - 1) * slot // 30)
            created = datetime.combine(day, time.min, tzinfo=UTC) + timedelta(seconds=len(entries))
            entries.append(
                Entry(
                    userId=USER_ID,
                    date=day,
                    createdAt=created,
                    type=categories[category].type if category else "TRANSFER",
                    description=description,
                    amount=amount,
                    accountId=account.id,
                    categoryId=categories[category].id if category else None,
                    destinationId=destination.id if destination else None,
                )
            )

        record(0, "Salário", "Salário", 780_000)
        record(1, None, "Saque", 20_000, destination=cash)
        record(2, "Moradia", "Aluguel", 145_000)
        record(3, "Transporte", "Recarga de transporte", 10_000)
        record(4, "Alimentação", "Feira livre", 16_270)
        record(5, "Transporte", "Combustível", 21_000)
        record(6, "Moradia", "Condomínio", 26_500)
        record(7, "Lazer", "Cinema", 8_500, inter)
        record(8, "Alimentação", "Almoço", 4_200, cash)
        record(9, "Saúde", "Consulta", 15_000)
        record(10, "Alimentação", "Cafeteria", 2_560, cash)
        record(11, "Alimentação", "Jantar", 13_700)
        record(12, "Lazer", "Teatro", 19_500, inter)
        record(13, "Moradia", "Conta de luz", 8_500)
        record(14, "Transporte", "Estacionamento", 4_530)
        record(15, "Alimentação", "Açougue", 13_780)
        record(16, "Alimentação", "Delivery", 8_760)
        record(17, "Saúde", "Farmácia", 13_000)
        record(18, "Transporte", "Posto de gasolina", 26_600)
        record(19, "Lazer", "Livraria", 9_510)
        if offset:
            record(20, "Educação", "Curso de idiomas", 55_000)
            record(21, "Alimentação", "Compras do mês", 38_000)
            record(22, "Moradia", "Serviços domésticos", 49_000)
            record(23, "Lazer", "Viagem de fim de semana", 44_000)
            record(24, "Compras", "Loja de departamentos", expense - 606_000)
        record(25, "Alimentação", "Padaria", 3_580, cash)
        record(26, "Lazer", "Netflix", 4_490)
        record(28, "Freelance", "Projeto freelance", income - 780_000, inter)
        record(29, "Transporte", "Uber", 2_870, inter)
        record(30, "Alimentação", "Supermercado", 42_150)
        for name, limit in _LIMITS.items():
            db.add(Budget(userId=USER_ID, month=month, categoryId=categories[name].id, limit=limit))
    db.add_all(entries)


def _schedule(db: Session, current: date, categories: dict[str, Category], bank: Account) -> None:
    payday = date.fromisoformat(month_offset(current.isoformat()[:7], 1) + "-05")
    for name, description, amount, frequency, due, paused in (
        ("Moradia", "Plano de internet", 9_990, "MONTHLY", current, False),
        ("Saúde", "Aula de pilates", 8_000, "WEEKLY", current + timedelta(days=2), False),
        ("Moradia", "Seguro residencial", 37_500, "YEARLY", current + timedelta(days=6), False),
        ("Salário", "Salário", 780_000, "MONTHLY", payday, False),
        ("Lazer", "Assinatura de música", 2_190, "MONTHLY", current + timedelta(days=4), True),
    ):
        category = categories[name]
        db.add(
            Recurrence(
                userId=USER_ID,
                accountId=bank.id,
                categoryId=category.id,
                type=category.type,
                description=description,
                amount=amount,
                frequency=frequency,
                nextDate=due,
                referenceDate=due,
                paused=paused,
            )
        )


def seed() -> None:
    if PRODUCTION:
        raise SystemExit("A carga complementar de seis meses é exclusiva para desenvolvimento.")
    current = today()
    with SessionLocal.begin() as db:
        if db.scalar(select(User.id).where(or_(User.id == USER_ID, User.email == EMAIL))):
            print("Perfil local já existente. Nenhum dado foi alterado.")
            return
        db.add(
            User(
                id=USER_ID,
                name="Marina Costa",
                email=EMAIL,
                passwordHash=hash_password("FinTrack123!"),
            )
        )
        db.flush()
        categories = add_default_categories(db, USER_ID)
        bank = Account(userId=USER_ID, name="Nubank", type="CHECKING", initialBalance=145_000)
        cash = Account(userId=USER_ID, name="Carteira", type="CASH", initialBalance=15_000)
        inter = Account(userId=USER_ID, name="Inter", type="CHECKING", initialBalance=50_000)
        db.add_all([bank, cash, inter])
        db.flush()
        _history(db, current, categories, bank, cash, inter)
        _schedule(db, current, categories, bank)
    print(f"Carga complementar pronta para {EMAIL}. Seis meses de histórico até {current}.")


if __name__ == "__main__":
    seed()
