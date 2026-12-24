"""Sign in with ChatGPT, for people who want to use their Plus or Pro plan.

Follows OpenAI's flow for locally hosted apps:
https://developers.openai.com/siwc/token-sharing-open-source/sign-in
Tokens stay in this computer's data folder and never reach the browser.
"""

import asyncio
import base64
import hashlib
import json
import os
import secrets
import time
import uuid
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, StreamingResponse

from .config import PORT, data_dir

router = APIRouter()
AUTH = "https://auth.openai.com"
AUTHORIZE, TOKEN = f"{AUTH}/api/accounts/authorize", f"{AUTH}/api/accounts/oauth/token"
API = "https://api.openai.com/v1"
REDIRECT = f"http://127.0.0.1:{PORT}/auth/callback"
PLAN_SCOPE = "chatgpt.tokens.use.direct"
_pending: dict[str, dict] = {}
_refresh = asyncio.Lock()


def _path():
    return data_dir() / "chatgpt.json"


def _load() -> dict:
    try:
        return json.loads(_path().read_text("utf-8"))
    except (OSError, ValueError):
        return {}


def _save(record: dict):
    temporary = _path().with_suffix(".tmp")
    with open(os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as file:
        json.dump(record, file)
    temporary.replace(_path())


@router.post("/api/chatgpt/login")
def login():
    record = _load()
    if "host_id" not in record:
        record["host_id"] = f"urn:uuid:{uuid.uuid4()}"
        _save(record)
    state, nonce, verifier = (secrets.token_urlsafe(32) for _ in range(3))
    client = record.get("client_id")
    _pending.clear()  # one attempt at a time
    _pending[state] = {"nonce": nonce, "verifier": verifier, "client_id": client, "started": time.time()}
    query = {"client_id": client or "dynamic_agent_client", "ext_agent_host_id": record["host_id"], "response_type": "code",
             "redirect_uri": REDIRECT, "scope": f"openid profile email offline_access resource.invoke {PLAN_SCOPE}", "resource": API,
             "state": state, "nonce": nonce, "code_challenge_method": "S256",
             "code_challenge": base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()}
    if not client:
        query["agent_name_hint"] = "MathTutor"
    elif record.get("id_token"):
        query["id_token_hint"] = record["id_token"]
    return {"url": f"{AUTHORIZE}?{urlencode(query)}"}


def _page(message: str, ok: bool) -> HTMLResponse:
    return HTMLResponse(f"<!doctype html><meta charset=utf-8><title>MathTutor</title><body style='font:18px system-ui;margin:15vh auto;max-width:32rem'>"
                        f"<h1>{'Connected' if ok else 'Not connected'}</h1><p>{message}</p><p>You can close this tab and return to MathTutor.</p>", 200 if ok else 400)


def _identity(token: str, client_id: str, nonce: str) -> dict:
    keys = jwt.PyJWKClient(httpx.get(f"{AUTH}/.well-known/openid-configuration", timeout=15).json()["jwks_uri"])
    claims = jwt.decode(token, keys.get_signing_key_from_jwt(token).key, algorithms=["RS256", "ES256"], audience=client_id, issuer=AUTH)
    if not secrets.compare_digest(claims.get("nonce", ""), nonce):
        raise jwt.InvalidTokenError("nonce mismatch")
    return claims


@router.get("/auth/callback")
def callback(state: str = "", code: str = "", client_id: str = "", error: str = ""):
    attempt = _pending.pop(state, None)
    if not attempt or time.time() - attempt["started"] > 900:
        return _page("That sign-in link has expired. Start again from MathTutor.", False)
    if error:
        return _page("ChatGPT access was not approved.", False)
    issued = attempt["client_id"] or client_id
    if not issued or issued == "dynamic_agent_client" or (client_id and client_id != issued):
        return _page("ChatGPT did not finish registering MathTutor. Please try again.", False)
    try:
        reply = httpx.post(TOKEN, timeout=20, data={"grant_type": "authorization_code", "client_id": issued, "code": code,
                                                    "code_verifier": attempt["verifier"], "redirect_uri": REDIRECT, "resource": API})
        reply.raise_for_status()
        tokens = reply.json()
        claims = _identity(tokens["id_token"], issued, attempt["nonce"])
    except (httpx.HTTPError, jwt.PyJWTError, KeyError, ValueError):
        return _page("ChatGPT sign-in could not be verified. Please try again.", False)
    record = _load()
    if record.get("subject") and attempt["client_id"] and record["subject"] != claims["sub"]:
        return _page("That is a different ChatGPT account. Sign out in MathTutor first.", False)
    _save({"host_id": record["host_id"], "client_id": issued, "subject": claims["sub"], "email": claims.get("email"), **_tokens(tokens)})
    if PLAN_SCOPE not in tokens.get("scope", "").split():
        return _page("You are signed in, but MathTutor was not allowed to use your ChatGPT plan. Plan use needs Plus or Pro.", False)
    return _page("MathTutor can now use your ChatGPT plan.", True)


def _tokens(t: dict) -> dict:
    return {k: t[k] for k in ("access_token", "refresh_token", "id_token", "scope") if k in t} | {"expires": time.time() + int(t.get("expires_in", 3600))}


@router.get("/api/chatgpt")
def status():
    record = _load()
    signed_in = bool(record.get("access_token"))
    return {"signed_in": signed_in, "email": record.get("email") if signed_in else None,
            "plan": signed_in and PLAN_SCOPE in record.get("scope", "").split()}


@router.post("/api/chatgpt/logout")
async def logout():
    record, confirmed = _load(), False
    if record.get("refresh_token"):
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                endpoint = (await client.get(f"{AUTH}/.well-known/openid-configuration")).json()["revocation_endpoint"]
                reply = await client.post(endpoint, data={"token": record["refresh_token"], "token_type_hint": "refresh_token", "client_id": record["client_id"]})
                confirmed = reply.status_code == 200
        except (httpx.HTTPError, KeyError, ValueError):
            pass
    _save({k: record[k] for k in ("host_id",) if k in record})
    return {"revoked": confirmed}


async def _access() -> str:
    async with _refresh:
        record = _load()
        if not record.get("access_token"):
            raise HTTPException(401, "Sign in with ChatGPT first.")
        if record["expires"] - time.time() > 120:
            return record["access_token"]
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                reply = await client.post(TOKEN, data={"grant_type": "refresh_token", "client_id": record["client_id"],
                                                       "refresh_token": record.get("refresh_token", ""), "resource": API})
        except httpx.HTTPError as exc:
            raise HTTPException(502, "Couldn't reach ChatGPT to renew the sign-in.") from exc
        if reply.status_code != 200:
            raise HTTPException(401, "Your ChatGPT sign-in has ended. Please sign in again.")
        _save(record | _tokens(reply.json()))
        return _load()["access_token"]


@router.get("/api/chatgpt/models")
async def models():
    async with httpx.AsyncClient(timeout=20) as client:
        reply = await client.get(f"{API}/models", headers={"Authorization": f"Bearer {await _access()}"})
    if reply.status_code != 200:
        raise HTTPException(reply.status_code, "ChatGPT did not return a model list.")
    return {"models": [{"id": m["slug"], "name": m.get("display_name") or m["slug"]} for m in reply.json().get("models", []) if m.get("visibility") == "list"]}


@router.post("/api/chatgpt/responses")
async def responses(request: Request):
    """Forward one text or image request. No tools are ever passed on."""
    body = await request.json()
    payload = {k: body[k] for k in ("model", "input", "instructions") if k in body} | {"store": False, "stream": True}
    client = httpx.AsyncClient(timeout=httpx.Timeout(300, connect=10))
    try:
        upstream = await client.send(client.build_request("POST", f"{API}/responses", json=payload, headers={"Authorization": f"Bearer {await _access()}"}), stream=True)
    except httpx.HTTPError as exc:
        await client.aclose()
        raise HTTPException(502, "Couldn't reach ChatGPT.") from exc
    except HTTPException:
        await client.aclose()
        raise

    async def stream():
        try:
            async for chunk in upstream.aiter_raw():
                yield chunk
        finally:
            await upstream.aclose()
            await client.aclose()
    return StreamingResponse(stream(), upstream.status_code, media_type=upstream.headers.get("content-type"))
