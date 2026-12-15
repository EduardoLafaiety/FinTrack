"""Aplica SQL versionado e reconhece a migração original sem recriar dados."""

from hashlib import sha256
from pathlib import Path

from sqlalchemy import inspect, text

from .db import engine

MIGRATIONS = Path(__file__).with_name("migrations")


def migrate() -> None:
    with engine.begin() as db:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext('fintrack:migrate'))"))
        db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS _fintrack_migrations (
                name text PRIMARY KEY, checksum char(64) NOT NULL,
                applied_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        )
        history = dict(db.execute(text("SELECT name, checksum FROM _fintrack_migrations")).all())
        legacy = {}
        if inspect(db).has_table("_prisma_migrations"):
            rows = db.execute(
                text("""
                SELECT migration_name, checksum FROM _prisma_migrations
                WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
            """)
            )
            legacy = dict(rows.all())
        for path in sorted(MIGRATIONS.glob("*.sql")):
            sql = path.read_text(encoding="utf-8")
            checksum = sha256(sql.encode()).hexdigest()
            applied = history.get(path.stem) or legacy.get(path.stem)
            if applied:
                windows = sha256(sql.replace("\n", "\r\n").encode()).hexdigest()
                if applied not in (checksum, windows):
                    raise RuntimeError(f"Migração já aplicada foi modificada: {path.stem}.")
                if path.stem in history:
                    continue
                print(f"Migração anterior reconhecida: {path.stem}.")
            else:
                db.exec_driver_sql(sql, execution_options={"no_parameters": True})
                print(f"Migração aplicada: {path.stem}.")
            db.execute(
                text("INSERT INTO _fintrack_migrations(name, checksum) VALUES (:name, :checksum)"),
                {"name": path.stem, "checksum": checksum},
            )
    print("Banco do FinTrack atualizado.")


if __name__ == "__main__":
    migrate()
