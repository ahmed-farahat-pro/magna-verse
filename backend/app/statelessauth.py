"""
Sessions that survive a serverless deployment.

`Identity` keeps sessions in `self._sessions: dict`, which is correct and fast
for a process that stays up. On Vercel it is silently wrong: every invocation
may be a fresh instance, so the dict a login wrote to is not the dict the next
request reads. The symptom is not an error — it is a person signing in
successfully and being signed out on the very next click, forever, with nothing
in the logs.

So in serverless mode the session lives in the cookie instead, signed so the
browser cannot edit it. The tokens were always going to the browser anyway as a
session id; carrying the payload with them changes where the state lives, not
who holds it.

What is deliberately NOT in the cookie: the workspace list. It is unbounded —
a person on ten projects would blow past the 4 KB cookie limit, and a session
that works for most people and mysteriously fails for the busiest ones is the
worst kind of bug. It is re-read from Supabase instead, and cached per warm
instance, which costs one request on a cold start and nothing after.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from typing import Any

from .sessions import Identity, Session


def _b64e(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _b64d(txt: str) -> bytes:
    return base64.urlsafe_b64decode(txt + "=" * (-len(txt) % 4))


class CookieIdentity(Identity):
    """`Identity`, with the session carried in a signed cookie."""

    def __init__(self, supabase_url: str, anon_key: str, ttl_seconds: int,
                 secret: str) -> None:
        super().__init__(supabase_url, anon_key, ttl_seconds)
        if not secret or len(secret) < 32:
            # Refused at construction, not at first login. A deployment that
            # comes up and hands out forgeable sessions is worse than one that
            # will not start: the first is discovered by an attacker and the
            # second by whoever is deploying it, immediately.
            raise RuntimeError(
                "MAGNA_SESSION_SECRET must be set to at least 32 characters when "
                "MAGNA_SESSION_STORE=cookie. Generate one with: "
                "python3 -c 'import secrets; print(secrets.token_urlsafe(48))'"
            )
        self.secret = secret.encode()
        #: Workspaces per user, for as long as this instance stays warm.
        self._ws_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}

    # ---- the envelope ----------------------------------------------------
    def _sign(self, payload: dict[str, Any]) -> str:
        body = _b64e(json.dumps(payload, separators=(",", ":")).encode())
        mac = hmac.new(self.secret, body.encode(), hashlib.sha256).digest()
        return body + "." + _b64e(mac)

    def _unsign(self, token: str) -> dict[str, Any] | None:
        try:
            body, sig = token.split(".", 1)
        except ValueError:
            return None
        expect = hmac.new(self.secret, body.encode(), hashlib.sha256).digest()
        # compare_digest, not ==. A plain comparison returns as soon as two
        # bytes differ, and the time it takes leaks how much of a forged
        # signature was right.
        if not hmac.compare_digest(_b64e(expect), sig):
            return None
        try:
            return json.loads(_b64d(body))
        except Exception:  # noqa: BLE001
            return None

    # ---- the Identity contract -------------------------------------------
    async def start(self, tokens: dict[str, Any]) -> tuple[str, dict[str, Any]]:
        """Sign in, and return the signed cookie value in place of a session id."""
        identity = await self.load_identity(tokens["access_token"])
        user = tokens.get("user") or {}
        ws = identity["workspaces"]
        uid = user.get("id")
        name = ((identity["profile"] or {}).get("display_name")
                or (user.get("user_metadata") or {}).get("display_name")
                or user.get("email"))

        if uid:
            self._ws_cache[uid] = (time.time() + self.ttl, ws)

        cookie = self._sign({
            "u": uid, "e": user.get("email"), "n": name,
            "a": tokens["access_token"], "r": tokens.get("refresh_token"),
            "ax": time.time() + float(tokens.get("expires_in") or 3600),
            "x": time.time() + self.ttl,
            "w": ws[0]["id"] if ws else None,
        })
        return cookie, {
            "ok": True,
            "user": {"id": uid, "email": user.get("email"), "name": name},
            "workspaces": ws,
        }

    async def start_guest(self) -> tuple[str, dict[str, Any]]:
        """The guest session, carried in the same signed envelope.

        Overridden rather than inherited because the base class writes to
        `self._sessions`, which on a serverless instance the next request may
        not share — the same bug this whole module exists to avoid, and it would
        show up as guest mode working exactly once.
        """
        cookie = self._sign({
            "u": None, "e": None, "n": "Guest",
            "a": "", "r": None, "ax": 0,
            "x": time.time() + self.ttl,
            "w": None, "g": 1,
        })
        return cookie, {
            "ok": True,
            "guest": True,
            "user": {"id": None, "email": None, "name": "Guest"},
            "workspaces": [],
        }

    def get(self, sid: str | None) -> Session | None:
        if not sid:
            return None
        p = self._unsign(sid)
        if not p or float(p.get("x") or 0) < time.time():
            return None
        cached = self._ws_cache.get(p.get("u") or "")
        return Session(
            user_id=p.get("u"), email=p.get("e"), name=p.get("n"),
            access_token=p.get("a") or "", refresh_token=p.get("r"),
            access_expires_at=float(p.get("ax") or 0),
            # Empty on a cold instance. Every route that needs the list calls
            # workspaces_for() below rather than reading this directly.
            workspaces=(cached[1] if cached and cached[0] > time.time() else []),
            workspace_id=p.get("w"),
            expires_at=float(p.get("x") or 0),
            guest=bool(p.get("g")),
        )

    def drop(self, sid: str | None) -> None:
        """Nothing to forget server-side — the caller clears the cookie."""
        return None

    async def workspaces_for(self, s: Session) -> list[dict[str, Any]]:
        """The workspace list, from cache or from Supabase."""
        if s.workspaces:
            return s.workspaces
        if not s.access_token:
            return []
        identity = await self.load_identity(s.access_token)
        ws = identity["workspaces"]
        if s.user_id:
            self._ws_cache[s.user_id] = (time.time() + self.ttl, ws)
        s.workspaces = ws
        return ws

    def reissue(self, s: Session) -> str:
        """
        A fresh cookie after a token refresh.

        Without this the refreshed access token lives only in the Session
        object for one request and the browser keeps presenting the stale one —
        so the refresh appears to work and nothing changes, which is a
        maddening bug to chase.
        """
        return self._sign({
            "u": s.user_id, "e": s.email, "n": s.name,
            "a": s.access_token, "r": s.refresh_token,
            "ax": s.access_expires_at, "x": s.expires_at, "w": s.workspace_id,
            "g": 1 if s.guest else 0,
        })
