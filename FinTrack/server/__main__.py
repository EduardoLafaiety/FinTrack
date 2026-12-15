import os
import sys

import uvicorn

from .config import ROOT

if __name__ == "__main__":
    uvicorn.run(
        "server.app:create_app",
        factory=True,
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "3001")),
        reload="--reload" in sys.argv,
        reload_dirs=[str(ROOT / "server")] if "--reload" in sys.argv else None,
        access_log=False,
        proxy_headers=False,
    )
