"""Remove apenas o perfil temporário criado pelo cenário do Playwright."""

import re
import sys
from uuid import UUID

from sqlalchemy import delete

from server.db import SessionLocal
from server.models import User


def cleanup(key: str):
    if re.fullmatch(r"(?:e2e-|mobile-)?[a-f0-9-]{36}@example\.test", key):
        condition = User.email == key
    else:
        condition = (User.id == str(UUID(key))) & User.email.endswith("@demo.fintrack.invalid")
    with SessionLocal.begin() as db:
        db.execute(delete(User).where(condition))


if __name__ == "__main__":
    cleanup(sys.argv[1])
