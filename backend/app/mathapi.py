"""Runs the mathematics engine in a separate process so a hard problem can be stopped."""

import asyncio
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool

from fastapi import APIRouter

from mathcore import call

router = APIRouter()
TIME_LIMIT = 12
_pool: ProcessPoolExecutor | None = None


def pool() -> ProcessPoolExecutor:
    global _pool
    if _pool is None:
        _pool = ProcessPoolExecutor(max_workers=2)
    return _pool


def stop():
    global _pool
    old, _pool = _pool, None
    if old:
        for process in list((old._processes or {}).values()):
            process.kill()
        old.shutdown(wait=False, cancel_futures=True)


@router.post("/api/math/{op}")
async def math(op: str, payload: dict):
    running = pool()
    try:
        return await asyncio.wait_for(asyncio.wrap_future(running.submit(call, op, payload)), TIME_LIMIT)
    except (TimeoutError, BrokenProcessPool):
        if running is _pool:
            stop()
        return {"error": "That took too long to work out.", "detail": "timeout"}
