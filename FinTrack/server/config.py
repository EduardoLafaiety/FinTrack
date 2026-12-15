import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")
PRODUCTION = os.getenv("NODE_ENV") == "production"
APP_ORIGIN = os.getenv("APP_ORIGIN") or ("" if PRODUCTION else "http://localhost:5173")
