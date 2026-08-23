"""Identity: GoTrue for credentials, an opaque cookie for the browser.

── Why an opaque id and not the JWT ─────────────────────────────────────────
The cookie holds a random id; the tokens stay in this process. The browser
therefore never holds a bearer token that an XSS in any of twenty plugins could
read, and signing out can actually revoke, which a self-contained JWT cannot.

In memory means restarting the backend signs everyone out. Right for now, wrong
later; it moves to a ``sessions`` table when there is more than one process, and
this module is deliberately the only thing that would have to change.
"""

from __future__ import annotations

import asyncio
import json
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

import httpx

from .postgrest import Caller, get_client

COOKIE = "mv_session"

#: The access token's own expiry is not the session's: GoTrue is configured with
#: ``jwt_expiry = 3600`` while a session lives twelve hours, so the token inside
#: it dies eleven hours early. Refresh a minute before, not on the second.
REFRESH_SKEW = 60.0


@dataclass
class Session:
    user_id: str | None
    email: str | None
    name: str | None
    access_token: str
    refresh_token: str | None
    access_expires_at: float
    workspaces: list[dict[str, Any]]
    workspace_id: str | None
    expires_at: float
    #: A session with no account behind it. See Identity.start_guest.
    guest: bool = False
    #: One in-flight refresh per session. Refresh-token rotation is on
    #: (``refresh_token_reuse_interval = 10``), so two parallel callers that
    #: each refresh would race: the second presents a token the first already
    #: rotated away, and loses the session. The lock makes the second await the
    #: first rather than compete with it.
    lock: asyncio.Lock = field(default_factory=asyncio.Lock, repr=False)


class Identity:
    def __init__(self, supabase_url: str, anon_key: str, ttl_seconds: int) -> None:
        self.url = supabase_url.rstrip("/")
        self.anon_key = anon_key
        self.ttl = ttl_seconds
        self._sessions: dict[str, Session] = {}

    # ---- GoTrue ----------------------------------------------------------

    async def _gotrue(self, path: str, body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        client = await get_client()
        r = await client.post(
            f"{self.url}/auth/v1/{path}",
            headers={"apikey": self.anon_key, "Content-Type": "application/json"},
            content=json.dumps(body),
        )
        try:
            return r.status_code, r.json()
        except ValueError:
            return r.status_code, {}

    async def preflight(self) -> dict[str, Any]:
        """Can this deployment actually sign anyone in? Asked without an account.

        There is a failure that looks exactly like a wrong password and is not:
        the migrations create ``app.profiles`` and ``app.memberships``, every
        identity read sends ``Accept-Profile: app``, and Supabase's PostgREST
        serves ONLY the schemas listed under Settings → API → Exposed schemas —
        which by default does not include ``app``. When it is missing, GoTrue
        still accepts the password (it owns ``auth``, a schema we never touch),
        the reads that follow fail, and the person arrives at a desktop with no
        workspace. Signup works, sign-in does not, and nothing says why.

        The distinction is visible WITHOUT credentials, which is what makes this
        worth having: an anonymous read of an exposed schema is a 200 with an
        empty list, because row-level security removes the rows rather than
        refusing the request. A schema that is not exposed refuses it — PGRST106
        — before RLS is ever consulted. So 200-with-nothing and 404/406 mean two
        very different things, and only one of them is a configuration error.
        """
        client = await get_client()
        try:
            r = await client.get(
                f"{self.url}/rest/v1/profiles?select=id&limit=1",
                headers={"apikey": self.anon_key, "Accept-Profile": "app"},
                timeout=8,
            )
        except httpx.HTTPError as e:
            return {"ok": False, "problem": "unreachable",
                    "detail": f"Supabase did not answer: {e}"}

        if r.is_success:
            return {"ok": True, "problem": None, "detail": "app schema reachable"}

        body = r.json() if r.content else {}
        code = body.get("code") if isinstance(body, dict) else None
        msg = body.get("message") if isinstance(body, dict) else str(body)

        if code == "PGRST106" or "schema must be one of" in str(msg).lower():
            return {
                "ok": False, "problem": "schema-not-exposed",
                "detail": "The 'app' schema is not exposed to the API. Supabase "
                          "dashboard → Project Settings → API → Exposed schemas: "
                          "add 'app' (and 'rag'), then save. No redeploy needed.",
            }
        if r.status_code == 404 or code == "42P01":
            return {
                "ok": False, "problem": "not-migrated",
                "detail": "app.profiles does not exist — the migrations in "
                          "backend/supabase/migrations have not been applied to "
                          "this project. Run them in the SQL editor, in filename "
                          "order, starting with 20260820100000_schemas.sql.",
            }
        return {"ok": False, "problem": f"http-{r.status_code}", "detail": str(msg)}

    async def _read(self, path: str, access_token: str, what: str, attempt: int = 0) -> Any:
        """A read for the identity screen, with one very specific retry.

        A failed read used to become an empty list, so a broken policy, a wrong
        schema header and a genuinely new account all looked identical — and the
        desktop simply showed no workspaces with nothing in the log to explain
        it. Now the failure says what it was.

        "JWT issued at future" is not an auth failure, it is a race: we call
        PostgREST within milliseconds of GoTrue minting the token, PostgREST
        allows no leeway on ``iat``, and a sub-second difference between two
        containers' clocks is enough. It surfaced as a display name silently
        falling back to the email address. One retry, once, and only for this —
        retrying a genuine 401 would turn a clear refusal into a slow one.
        """
        client = await get_client()
        try:
            r = await client.get(
                f"{self.url}/rest/v1/{path}",
                headers={
                    "apikey": self.anon_key,
                    "Authorization": f"Bearer {access_token}",
                    "Accept-Profile": "app",
                },
            )
            body = r.json() if r.content else []
        except (httpx.HTTPError, ValueError) as e:
            print(f"[magna-api] auth {what}: unreachable — {e}")
            return []
        if not r.is_success:
            raced = r.status_code == 401 and "issued at future" in json.dumps(body).lower()
            if raced and attempt == 0:
                await asyncio.sleep(0.9)
                return await self._read(path, access_token, what, 1)
            msg = body.get("message") if isinstance(body, dict) else json.dumps(body)
            print(f"[magna-api] auth {what}: {r.status_code} {msg}")
            return []
        return body

    async def load_identity(self, access_token: str) -> dict[str, Any]:
        """Everything the desktop needs to know about who is signed in.

        Reads the MEMBERSHIP rather than the workspace table: the workspace's
        name is reachable through the join and the ROLE only exists here.
        Selecting workspaces directly returns a list with no role at all, which
        is how the Console once rendered "Personal (undefined)".
        """
        profile, memberships = await asyncio.gather(
            self._read("profiles?select=id,email,display_name", access_token, "profiles"),
            self._read("memberships?select=role,workspaces(id,name)", access_token, "memberships"),
        )
        return {
            "profile": profile[0] if isinstance(profile, list) and profile else None,
            "workspaces": [
                {"id": m["workspaces"]["id"], "name": m["workspaces"]["name"], "role": m["role"]}
                for m in (memberships if isinstance(memberships, list) else [])
                if m.get("workspaces")
            ],
        }

    # ---- sessions --------------------------------------------------------

    async def start(self, tokens: dict[str, Any]) -> tuple[str, dict[str, Any]]:
        identity = await self.load_identity(tokens["access_token"])
        user = tokens.get("user") or {}
        ws = identity["workspaces"]
        sid = str(uuid.uuid4())
        self._sessions[sid] = Session(
            user_id=user.get("id"),
            email=user.get("email"),
            # Three sources, best first. The token carries the name GoTrue was
            # given at signup, so even a failed profile read still shows a
            # person their own name rather than their email address.
            name=(identity["profile"] or {}).get("display_name")
            or (user.get("user_metadata") or {}).get("display_name")
            or user.get("email"),
            access_token=tokens["access_token"],
            refresh_token=tokens.get("refresh_token"),
            access_expires_at=time.time() + float(tokens.get("expires_in") or 3600),
            workspaces=ws,
            workspace_id=ws[0]["id"] if ws else None,
            expires_at=time.time() + self.ttl,
        )
        return sid, {
            "ok": True,
            "user": {"id": user.get("id"), "email": user.get("email"), "name": self._sessions[sid].name},
            "workspaces": ws,
        }

    async def start_guest(self) -> tuple[str, dict[str, Any]]:
        """A session with no account behind it.

        This is the door the sign-in screen once had, removed because it was
        theatre: two buttons calling one function and a "guest" link that let
        anyone straight in *to the same desktop a signed-in person got*. What
        makes it defensible now is that it is a MODE rather than a bypass —
        `guest=True` travels with the session, `Caller.guest` travels with every
        request derived from it, and `require_caller` refuses it once, in one
        place, with a sentence naming the reason.

        So a guest gets the desktop, the local apps and the agent, and gets a
        403 the moment anything reaches for workspace data. It cannot read
        another tenant's rows because it holds no token to read them WITH — not
        because twenty routes each remembered to check.
        """
        sid = str(uuid.uuid4())
        self._sessions[sid] = Session(
            user_id=None,
            email=None,
            name="Guest",
            access_token="",
            refresh_token=None,
            access_expires_at=0.0,
            workspaces=[],
            workspace_id=None,
            expires_at=time.time() + self.ttl,
            guest=True,
        )
        return sid, {
            "ok": True,
            "guest": True,
            "user": {"id": None, "email": None, "name": "Guest"},
            "workspaces": [],
        }

    def get(self, sid: str | None) -> Session | None:
        if not sid:
            return None
        s = self._sessions.get(sid)
        if not s:
            return None
        if s.expires_at < time.time():
            self._sessions.pop(sid, None)
            return None
        return s

    def drop(self, sid: str | None) -> None:
        if sid:
            self._sessions.pop(sid, None)

    async def ensure_fresh(self, s: Session) -> Session:
        """Keep the access token alive.

        This matters the moment we hand the token to something that checks
        ``exp``: every call after minute sixty is a 401 while the Console still
        shows the person signed in — an expiry that looks like a bug because the
        thing that expired is invisible.
        """
        if not s.refresh_token or time.time() < s.access_expires_at - REFRESH_SKEW:
            return s
        async with s.lock:
            # Re-check inside the lock: whoever held it may already have done it.
            if time.time() < s.access_expires_at - REFRESH_SKEW:
                return s
            status, body = await self._gotrue(
                "token?grant_type=refresh_token", {"refresh_token": s.refresh_token}
            )
            if status >= 400 or not body.get("access_token"):
                # The refresh token is spent or revoked. Say so once; the caller
                # still gets the old token and whatever it is worth.
                print(
                    "[magna-api] auth refresh: "
                    f"{status} {body.get('msg') or body.get('error_description') or 'refused'}"
                )
                return s
            s.access_token = body["access_token"]
            if body.get("refresh_token"):
                s.refresh_token = body["refresh_token"]
            s.access_expires_at = time.time() + float(body.get("expires_in") or 3600)
        return s

    async def caller_of(self, s: Session) -> Caller:
        """What a route should be told about the caller.

        Derived from the session and never from anything the caller could set.
        Refreshes first, so a route that forwards ``jwt`` to PostgREST is never
        handed one that expired an hour ago.
        """
        await self.ensure_fresh(s)
        return Caller(
            user_id=s.user_id, email=s.email, workspace_id=s.workspace_id,
            jwt=s.access_token, guest=s.guest,
        )

    # ---- credentials -----------------------------------------------------

    async def signup(self, email: str, password: str, name: str) -> tuple[int, dict[str, Any]]:
        return await self._gotrue("signup", {"email": email, "password": password, "data": {"display_name": name}})

    async def login(self, email: str, password: str) -> tuple[int, dict[str, Any]]:
        return await self._gotrue("token?grant_type=password", {"email": email, "password": password})


#: A peer we are willing to accept an identity ASSERTION from. Anything else
#: must present a credential of its own.
LOOPBACK = frozenset({"127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost"})


def forwarded_caller(peer: str | None, headers) -> Caller | None:
    """The caller of a request relayed from the harness, as ``X-Magna-*``.

    The mirror image of ``forwardedOf`` in web-os/os/lib/auth.js, and it exists
    for the same reason in the other direction: the plugin host halves run
    inside the harness and call back here for app data, holding a caller they
    were handed rather than a cookie of their own.

    Two conditions, both required:

      - the peer must be loopback. These headers are an assertion, and an
        assertion is only worth anything from something unreachable from
        outside. This process may one day bind 0.0.0.0, and that must not
        silently turn a header into an authentication bypass.

      - the JWT must still be a JWT. It is not verified here, deliberately: its
        only use is as a credential to PostgREST, which checks it against the
        database's own key on every request. A forged one therefore buys
        nothing, and a second verifier here would be a second thing to keep
        correct. The shape check only stops obvious junk reaching the wire.
    """
    if peer not in LOOPBACK:
        return None
    jwt = headers.get("x-magna-jwt")
    if not jwt or len(jwt.split(".")) != 3:
        return None
    return Caller(
        user_id=headers.get("x-magna-user") or None,
        email=headers.get("x-magna-email") or None,
        workspace_id=headers.get("x-magna-workspace") or None,
        jwt=jwt,
    )


def bearer_caller(authorization: str | None) -> Caller | None:
    """The caller of a machine-to-machine request, from an Authorization header.

    A service has no cookie — it holds the user's login token because the user's
    own client gave it one. So this accepts a bearer token and returns a caller
    shaped like the session's, minus the workspace: which workspace is "active"
    is a desktop idea and means nothing here.

    The signature is NOT checked in this process, deliberately. The token's only
    use is as a credential to PostgREST, which verifies it against the database's
    own key on every request — so a forged one buys nothing, and a second
    verifier here would be a second thing to keep correct. ``sub`` is read for
    logging only; nothing trusts it.
    """
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    jwt = authorization[7:].strip()
    parts = jwt.split(".")
    if len(parts) != 3:
        return None
    user_id = None
    try:
        pad = parts[1] + "=" * (-len(parts[1]) % 4)
        import base64

        user_id = json.loads(base64.urlsafe_b64decode(pad)).get("sub")
    except Exception:
        user_id = None
    return Caller(user_id=user_id, email=None, workspace_id=None, jwt=jwt)
