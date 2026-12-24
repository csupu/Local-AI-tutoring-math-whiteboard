"""Request guards that run before any endpoint."""

import time
from collections import defaultdict, deque

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse

from .config import ALLOWED_HOSTS, HOSTED, MAX_BODY

_LIMITS = {"/api/account/login": (10, 60), "/api/account/signup": (5, 600), "/api/math": (120, 60), "/api": (300, 60)}
_COMPANION = ("/api/ollama/", "/api/system")

CSP = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; worker-src 'self' blob:; "
       "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; "
       # Students choose their own AI endpoint, so connections are limited by scheme, not by host.
       "connect-src 'self' https: http://localhost:* http://127.0.0.1:* data: blob:; "
       "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'")


class Guard:
    def __init__(self, app):
        self.app = app
        self.hits = defaultdict(deque)

    def limited(self, client: str, path: str) -> bool:
        prefix = next((p for p in _LIMITS if path.startswith(p)), None)
        if not prefix:
            return False
        count, window = _LIMITS[prefix]
        now, hits = time.monotonic(), self.hits[(client, prefix)]
        while hits and hits[0] < now - window:
            hits.popleft()
        hits.append(now)
        if len(self.hits) > 20_000:
            self.hits.clear()
        return len(hits) > count

    def refuse(self, scope, headers) -> tuple[int, str] | None:
        path = scope["path"]
        host = headers.get("host", "").rsplit(":", 1)[0].lower()
        if not HOSTED or ALLOWED_HOSTS:
            # Stops a malicious page from reaching this service through DNS rebinding.
            if host not in ALLOWED_HOSTS | {"localhost", "127.0.0.1", "testserver"}:
                return 421, "This address is not allowed. See MATHTUTOR_ALLOWED_HOSTS in the documentation."
        if path.startswith("/api/") and headers.get("sec-fetch-site", "same-origin") not in ("same-origin", "none"):
            return 403, "Requests from other websites are not allowed."
        if HOSTED and self.limited((scope.get("client") or ["?"])[0], path):
            return 429, "Too many requests. Please wait a moment."
        return None

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = Headers(scope=scope)
        cors, origin = {}, headers.get("origin", "")
        if not HOSTED and scope["path"].startswith(_COMPANION) and origin:
            from .system import is_paired, pairing
            if origin == (pairing() or {}).get("origin"):
                cors = {"access-control-allow-origin": origin, "vary": "Origin"}
                if scope["method"] == "OPTIONS":
                    cors |= {"access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST",
                             "access-control-allow-private-network": "true"}
                    return await JSONResponse({}, 200, cors)(scope, receive, send)
        paired = bool(cors) and is_paired(origin, headers.get("authorization", ""))
        refusal = None if paired else self.refuse(scope, headers)
        if refusal:
            return await JSONResponse({"detail": refusal[1]}, refusal[0], cors)(scope, receive, send)
        if int(headers.get("content-length") or 0) > MAX_BODY:
            return await JSONResponse({"detail": "That is too large to save."}, 413)(scope, receive, send)
        received = 0

        async def bounded():
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > MAX_BODY:
                raise ValueError("request body too large")
            return message

        async def secured(message):
            if message["type"] == "http.response.start":
                out = MutableHeaders(scope=message)
                out.update({"x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "content-security-policy": CSP, **cors})
                if HOSTED:
                    out["strict-transport-security"] = "max-age=31536000"
            await send(message)
        await self.app(scope, bounded, secured)
