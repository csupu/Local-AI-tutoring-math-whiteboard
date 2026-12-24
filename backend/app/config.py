"""Settings from the environment. Nothing here needs editing for normal local use."""

import os
import secrets
from pathlib import Path

VERSION = "1.0.0"
HOSTED = os.environ.get("MATHTUTOR_EDITION", "local") == "hosted"
HOST = os.environ.get("MATHTUTOR_HOST", "0.0.0.0" if HOSTED else "127.0.0.1")
# 5173 keeps the browser origin of earlier versions, so whiteboards saved there stay reachable.
PORT = int(os.environ.get("PORT") or os.environ.get("MATHTUTOR_PORT") or (8080 if HOSTED else 5173))
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
# Extra host names, for example a private Tailscale name or the public domain.
ALLOWED_HOSTS = {h.strip().lower() for h in os.environ.get("MATHTUTOR_ALLOWED_HOSTS", "").split(",") if h.strip()}
MAX_BODY = (12 if HOSTED else 64) * 1024 * 1024
USER_QUOTA = 200 * 1024 * 1024
RUN_ID = secrets.token_hex(8)


def data_dir() -> Path:
    default = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share") / "MathTutor"
    path = Path(os.environ.get("MATHTUTOR_DATA") or default)
    path.mkdir(parents=True, exist_ok=True)
    return path
