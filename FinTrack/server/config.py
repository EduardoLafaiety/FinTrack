import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")
PRODUCTION = os.getenv("NODE_ENV") == "production"
# O Render fornece a origem HTTPS da aplicação. Um domínio próprio pode coexistir com ela.
RENDER_ORIGIN = os.getenv("RENDER_EXTERNAL_URL", "").rstrip("/") if PRODUCTION else ""
APP_ORIGIN = os.getenv("APP_ORIGIN", "").rstrip("/") or (
    RENDER_ORIGIN if PRODUCTION else "http://localhost:5173"
)
