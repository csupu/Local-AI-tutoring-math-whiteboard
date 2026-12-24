"""MathTutor service: `python main.py`, then open the address it prints."""

import multiprocessing
import socket
import sys
import threading
import time
import webbrowser
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
import uvicorn
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app import accounts, mathapi, records
from app.config import HOST, HOSTED, PORT, VERSION
from app.security import Guard


@asynccontextmanager
async def lifespan(_app):
    mathapi.pool().submit(mathapi.call, "check", {"lines": ["x=1"]})  # load SymPy before the first question
    yield
    mathapi.stop()


app = FastAPI(title="MathTutor", version=VERSION, lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(Guard)
app.include_router(mathapi.router)
app.include_router(records.router)
if HOSTED:
    app.include_router(accounts.router)
else:
    from app import chatgpt, system
    app.include_router(system.router)
    app.include_router(chatgpt.router)


@app.get("/api/info")
def info():
    return {"app": "mathtutor", "edition": "hosted" if HOSTED else "local", "version": VERSION}


SITE = Path(getattr(sys, "_MEIPASS", Path(__file__).parent.parent)) / ("site" if getattr(sys, "frozen", False) else "frontend/dist")
if SITE.is_dir():
    app.mount("/", StaticFiles(directory=SITE, html=True))


def _open_when_ready(address: str):
    for _ in range(200):
        try:
            socket.create_connection(("127.0.0.1", PORT), 0.3).close()
            break
        except OSError:
            time.sleep(0.1)
    webbrowser.open(address)


def _complain(message: str):
    if sys.stderr:
        sys.exit(message)
    import ctypes
    ctypes.windll.user32.MessageBoxW(None, message, "MathTutor", 0x30)  # the installed app has no console
    sys.exit(1)


def run():
    address = f"http://localhost:{PORT}"
    show = "--no-browser" not in sys.argv and not HOSTED
    if not HOSTED:
        try:  # a second launch only brings up the running copy
            # Windows takes two seconds to refuse a connection to itself, so don't wait for that.
            if httpx.get(f"http://127.0.0.1:{PORT}/api/info", timeout=httpx.Timeout(3, connect=0.3)).json().get("app") == "mathtutor":
                if show:
                    webbrowser.open(address)
                return
        except (httpx.HTTPError, ValueError):
            pass
        with socket.socket() as probe:
            if sys.platform != "win32":
                probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)  # allow a quick restart
            try:
                probe.bind((HOST, PORT))
            except OSError:
                return _complain(f"Port {PORT} is in use by another program. Close that program, or set MATHTUTOR_PORT to another number.")
    if show:
        threading.Thread(target=_open_when_ready, args=(address,), daemon=True).start()
    print(f"MathTutor is running at {address}", file=sys.stderr) if sys.stderr else None
    uvicorn.run(app, host=HOST, port=PORT, log_level="warning", log_config=None if not sys.stderr else uvicorn.config.LOGGING_CONFIG, server_header=False)


if __name__ == "__main__":
    multiprocessing.freeze_support()
    run()
