"""Local-only features: hardware report, Ollama relay for a paired website, shutdown."""

import asyncio
import ctypes
import hmac
import os
import platform
import re
import secrets
import shutil
import signal
import subprocess
from pathlib import Path

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from . import db
from .config import OLLAMA_URL, data_dir

router = APIRouter(prefix="/api")
_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def _run(*args) -> str:
    try:
        return subprocess.run(args, capture_output=True, text=True, timeout=6, creationflags=_NO_WINDOW).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def _memory() -> int:
    if os.name == "nt":
        class Status(ctypes.Structure):
            _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [
                (n, ctypes.c_ulonglong) for n in ("total", "free", "page", "page_free", "virt", "virt_free", "ext")]
        status = Status(length=ctypes.sizeof(Status))
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status))
        return status.total
    try:
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    except (ValueError, OSError):
        return 0


def _cpu() -> str:
    if os.name == "nt":
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0") as key:
            return winreg.QueryValueEx(key, "ProcessorNameString")[0].strip()
    if platform.system() == "Darwin":
        return _run("sysctl", "-n", "machdep.cpu.brand_string")
    try:
        return re.search(r"model name\s*:\s*(.+)", Path("/proc/cpuinfo").read_text()).group(1)
    except (OSError, AttributeError):
        return platform.processor()


def _gpus() -> list[dict]:
    text = _run("nvidia-smi", "--query-gpu=name,memory.total,memory.free", "--format=csv,noheader,nounits")
    rows = [[c.strip() for c in line.split(",")] for line in text.splitlines()]
    return [{"name": r[0], "memory": int(r[1]) * 2 ** 20, "free": int(r[2]) * 2 ** 20} for r in rows if len(r) == 3 and r[1].isdigit()]


def _ollama_path() -> str | None:
    default = Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Ollama" / "ollama.exe"
    return shutil.which("ollama") or (str(default) if default.exists() else None)


def _models_dir() -> Path:
    path = Path(os.environ.get("OLLAMA_MODELS") or Path.home() / ".ollama")
    while not path.exists():
        path = path.parent
    return path


@router.get("/system")
async def system():
    cpu, gpus = await asyncio.gather(asyncio.to_thread(_cpu), asyncio.to_thread(_gpus))
    version = None
    try:
        async with httpx.AsyncClient(timeout=2) as client:
            version = (await client.get(f"{OLLAMA_URL}/api/version")).json().get("version")
    except (httpx.HTTPError, ValueError):
        pass
    return {"os": f"{platform.system()} {platform.release()}", "cpu": cpu, "threads": os.cpu_count(), "memory": _memory(),
            "gpus": gpus, "disk_free": shutil.disk_usage(_models_dir()).free, "data_dir": str(data_dir()),
            "ollama": {"installed": bool(_ollama_path()), "running": bool(version), "version": version}}


@router.post("/ollama-start")
async def start_ollama():
    """Start an Ollama that is installed but not running."""
    path = _ollama_path()
    if not path:
        raise HTTPException(404, "Ollama is not installed on this computer.")
    subprocess.Popen([path, "serve"], creationflags=_NO_WINDOW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(20):
        await asyncio.sleep(0.5)
        try:
            async with httpx.AsyncClient(timeout=1) as client:
                await client.get(f"{OLLAMA_URL}/api/version")
                return {"running": True}
        except httpx.HTTPError:
            continue
    raise HTTPException(504, "Ollama did not start in time.")


# ---------- companion: lets the MathTutor website use this computer's Ollama ----------

class Pairing(BaseModel):
    origin: str | None = None


def pairing() -> dict | None:
    return db.get_setting("companion")


@router.get("/companion")
def companion():
    return pairing() or {}


@router.put("/companion")
def set_companion(body: Pairing):
    if body.origin is None:
        db.set_setting("companion", None)
        return {}
    origin = body.origin.strip().rstrip("/")
    if not re.fullmatch(r"https://[a-z0-9.\-]+(:\d+)?|http://localhost(:\d+)?", origin, re.I):
        raise HTTPException(422, "Enter the website address, starting with https://")
    db.set_setting("companion", {"origin": origin, "code": secrets.token_urlsafe(18)})
    return pairing()


def is_paired(origin: str, authorization: str) -> bool:
    paired = pairing()
    return bool(paired and origin == paired["origin"] and hmac.compare_digest(authorization.encode(), f"Bearer {paired['code']}".encode()))


_RELAY = {("GET", "api/tags"), ("GET", "api/ps"), ("GET", "api/version"), ("POST", "api/show"), ("POST", "api/chat")}


@router.api_route("/ollama/{path:path}", methods=["GET", "POST"])
async def relay(path: str, request: Request):
    """Forward inference calls only. Models can't be created, pulled or deleted through here."""
    if (request.method, path) not in _RELAY:
        raise HTTPException(403, "That Ollama feature is not available through MathTutor.")
    client = httpx.AsyncClient(timeout=httpx.Timeout(300, connect=4))
    try:
        upstream = await client.send(client.build_request(request.method, f"{OLLAMA_URL}/{path}", content=await request.body()), stream=True)
    except httpx.HTTPError as exc:
        await client.aclose()
        raise HTTPException(502, "Ollama is not running on this computer.") from exc

    async def body():
        try:
            async for chunk in upstream.aiter_raw():
                yield chunk
        finally:
            await upstream.aclose()
            await client.aclose()
    return StreamingResponse(body(), upstream.status_code, media_type=upstream.headers.get("content-type"))


@router.post("/shutdown")
async def shutdown():
    asyncio.get_running_loop().call_later(0.5, lambda: signal.raise_signal(signal.SIGINT))
    return {"ok": True}
