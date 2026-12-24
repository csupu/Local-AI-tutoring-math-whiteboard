"""Optional accounts for the hosted edition: a username and password, no email.

The local edition has one owner, so it never asks anyone to sign in.
"""

import hashlib
import hmac
import secrets

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .config import HOSTED
from .db import connect, now

router = APIRouter(prefix="/api/account")
COOKIE = "mathtutor_login"
MONTH = 30 * 24 * 3600


class Credentials(BaseModel):
    name: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9_.\-]+$")
    password: str = Field(min_length=10, max_length=200)


def _hash(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2 ** 15, r=8, p=1, maxmem=64 * 1024 * 1024)


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def owner(mathtutor_login: str | None = Cookie(default=None)) -> str:
    """The id whose records this request may touch."""
    if not HOSTED:
        return "local"
    row = connect().execute("SELECT user FROM logins WHERE token=? AND expires>?", (_digest(mathtutor_login or ""), now())).fetchone()
    if not row:
        raise HTTPException(401, "Please sign in.")
    return row[0]


def _login(response: Response, request: Request, user: str):
    token = secrets.token_urlsafe(32)
    db = connect()
    db.execute("DELETE FROM logins WHERE expires<?", (now(),))
    db.execute("INSERT INTO logins VALUES(?,?,?)", (_digest(token), user, now() + MONTH * 1000))
    local = request.url.hostname in ("localhost", "127.0.0.1", "testserver")
    response.set_cookie(COOKIE, token, max_age=MONTH, httponly=True, secure=not local, samesite="strict")


@router.post("/signup")
def signup(body: Credentials, request: Request, response: Response):
    db, salt, user = connect(), secrets.token_bytes(16), secrets.token_hex(12)
    done = db.execute("INSERT OR IGNORE INTO users VALUES(?,?,?,?,?)", (user, body.name.lower(), salt, _hash(body.password, salt), now()))
    if not done.rowcount:
        raise HTTPException(409, "That username is taken.")
    _login(response, request, user)
    return {"name": body.name.lower()}


@router.post("/login")
def login(body: Credentials, request: Request, response: Response):
    row = connect().execute("SELECT id,salt,hash FROM users WHERE name=?", (body.name.lower(),)).fetchone()
    user, salt, stored = row or (None, b"0" * 16, b"")
    if not hmac.compare_digest(_hash(body.password, salt), stored) or not user:
        raise HTTPException(401, "That username and password don't match.")
    _login(response, request, user)
    return {"name": body.name.lower()}


@router.get("")
def me(who: str = Depends(owner)):
    row = connect().execute("SELECT name FROM users WHERE id=?", (who,)).fetchone()
    return {"name": row[0] if row else None}


@router.post("/logout")
def logout(response: Response, mathtutor_login: str | None = Cookie(default=None)):
    connect().execute("DELETE FROM logins WHERE token=?", (_digest(mathtutor_login or ""),))
    response.delete_cookie(COOKIE)
    return {"ok": True}


@router.delete("")
def delete_account(response: Response, who: str = Depends(owner)):
    db = connect()
    db.execute("DELETE FROM records WHERE owner=?", (who,))
    db.execute("DELETE FROM logins WHERE user=?", (who,))  # other signed-in devices too
    db.execute("DELETE FROM users WHERE id=?", (who,))
    response.delete_cookie(COOKIE)
    return {"ok": True}
