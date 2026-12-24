"""Saved sessions, boards, activity and settings. The newest edit of a record wins."""

import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .accounts import owner
from .config import HOSTED, USER_QUOTA
from .db import connect, now

router = APIRouter(prefix="/api/records")
KINDS = {"session", "board", "activity", "sample", "settings"}


class Record(BaseModel):
    kind: str
    id: str = Field(min_length=1, max_length=80, pattern=r"^[A-Za-z0-9_\-]+$")
    updated: int
    deleted: bool = False
    data: dict | None = None


@router.get("")
def changes(since: int = 0, who: str = Depends(owner)):
    """Records stored after `since`, oldest first, in pages small enough to send."""
    out, size, last = [], 0, since
    query = "SELECT kind,id,updated,stored,deleted,data FROM records WHERE owner=? AND stored>? ORDER BY stored"
    for kind, id_, updated, stored, deleted, data in connect().execute(query, (who, since)):
        if out and stored != last and (size > 8_000_000 or len(out) >= 500):
            return {"records": out, "cursor": last, "more": True}
        out.append({"kind": kind, "id": id_, "updated": updated, "deleted": bool(deleted), "data": json.loads(data)})
        size, last = size + len(data), stored
    return {"records": out, "cursor": last, "more": False}


@router.post("")
def store(records: list[Record], who: str = Depends(owner)):
    db = connect()
    if len(records) > 500:
        raise HTTPException(413, "Too many records in one request.")
    if HOSTED:
        used = db.execute("SELECT COALESCE(SUM(LENGTH(data)),0) FROM records WHERE owner=?", (who,)).fetchone()[0]
        if used > USER_QUOTA:
            raise HTTPException(413, "This account is out of space. Delete or export some sessions.")
    db.execute("BEGIN IMMEDIATE")
    try:
        stamp = max(now(), (db.execute("SELECT MAX(stored) FROM records WHERE owner=?", (who,)).fetchone()[0] or 0) + 1)
        for r in records:
            if r.kind not in KINDS:
                raise HTTPException(422, "Unknown record kind.")
            db.execute(
                "INSERT INTO records VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET "
                "updated=excluded.updated, stored=excluded.stored, deleted=excluded.deleted, data=excluded.data "
                "WHERE excluded.updated > records.updated",
                (who, r.kind, r.id, r.updated, stamp, int(r.deleted), "null" if r.deleted else json.dumps(r.data)))
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise
    return {"stored": len(records), "cursor": stamp}


@router.delete("")
def delete_everything(who: str = Depends(owner)):
    count = connect().execute("DELETE FROM records WHERE owner=?", (who,)).rowcount
    return {"deleted": count}
