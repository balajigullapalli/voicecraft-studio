"""Start the local VoiceCraft server (used by start.bat).

Writes data/server.pid so stop.bat can stop it cleanly, and supports a
graceful shutdown request from this computer only.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
os.chdir(ROOT / "backend")

import uvicorn  # noqa: E402

from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402


def main() -> None:
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    pid_file = settings.data_dir / "server.pid"
    pid_file.write_text(str(os.getpid()))
    config = uvicorn.Config(app, host=settings.host, port=settings.port, log_level="info")
    server = uvicorn.Server(config)
    app.state.server = server  # lets /api/admin/shutdown stop it gracefully
    try:
        server.run()
    finally:
        pid_file.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
