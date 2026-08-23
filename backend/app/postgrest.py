"""PostgREST, reached as the signed-in user.

Every database call in this backend goes through here carrying the *caller's*
JWT, so the row-level policies decide what comes back rather than this process
deciding. That is the single most important property of the whole layer and it
is worth stating plainly: there is no service-role key anywhere in this package,
so there is no code path that can read another workspace's rows even by mistake.

── The two headers ──────────────────────────────────────────────────────────
PostgREST needs to be told which schema, on every single call, and reads and
writes use *different* headers:

    Accept-Profile:  app   — which schema to READ from
    Content-Profile: app   — which schema to WRITE to

Omit the write one and an insert lands in ``public``, where the table does not
exist, and PostgREST reports "Could not find table" for a table that plainly
does. That cost an afternoon in the Node original; it is encoded here as a
required argument rather than an optional header.
"""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from typing import Any, Literal

import httpx

Schema = Literal["app", "rag"]

#: One pooled client for the process. Creating an httpx.AsyncClient per request
#: means a fresh TCP and TLS handshake per request, which on a chatty desktop is
#: most of the latency.
_client: httpx.AsyncClient | None = None
_client_lock = asyncio.Lock()


async def get_client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        async with _client_lock:
            if _client is None:
                _client = httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=5.0))
    return _client


async def close_client() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None


class PostgrestError(Exception):
    """A refusal from the database, already translated for a person.

    PostgREST's own words leak schema detail and read like an internal fault.
    Two cases are worth translating because they are things the caller can act
    on; everything else passes through as-is.
    """

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


@dataclass(frozen=True, slots=True)
class Caller:
    """Who is asking. Assembled from the session cookie, never from a body.

    A caller able to name its own ``workspace_id`` is a caller able to file a
    document into someone else's. RLS would refuse the write, but refusing late
    is worse than not offering the field — so no route reads a workspace from
    the request.
    """

    user_id: str | None
    email: str | None
    workspace_id: str | None
    jwt: str
    #: A guest holds no credential of any kind, so `jwt` is empty and every
    #: database call it could make would fail at PostgREST with a 401 that
    #: reads like a bug. Carried here so the dependency layer can refuse it
    #: ONCE, with a sentence naming the mode, rather than letting twenty routes
    #: each discover the empty token separately.
    guest: bool = False


class Postgrest:
    def __init__(self, base_url: str, anon_key: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.anon_key = anon_key

    def headers(
        self,
        caller: Caller,
        *,
        schema: Schema = "app",
        write: bool = False,
        prefer: str | None = None,
    ) -> dict[str, str]:
        h = {
            "apikey": self.anon_key,
            "Authorization": f"Bearer {caller.jwt}",
            "Accept-Profile": schema,
            "Content-Type": "application/json",
        }
        if write:
            h["Content-Profile"] = schema
            h["Prefer"] = prefer or "return=representation"
        elif prefer:
            h["Prefer"] = prefer
        return h

    async def request(
        self,
        method: str,
        path: str,
        caller: Caller,
        *,
        schema: Schema = "app",
        json_body: Any = None,
        prefer: str | None = None,
    ) -> httpx.Response:
        client = await get_client()
        write = method in ("POST", "PATCH", "PUT")
        return await client.request(
            method,
            f"{self.base_url}/rest/v1/{path}",
            headers=self.headers(caller, schema=schema, write=write, prefer=prefer),
            content=json.dumps(json_body) if json_body is not None else None,
        )

    async def query(
        self,
        method: str,
        path: str,
        caller: Caller,
        *,
        schema: Schema = "app",
        json_body: Any = None,
        prefer: str | None = None,
    ) -> Any:
        """Run a call and raise on refusal. For everything that must succeed."""
        r = await self.request(method, path, caller, schema=schema, json_body=json_body, prefer=prefer)
        if not r.is_success:
            raise PostgrestError(r.status_code, _explain(r))
        return _body(r)

    async def try_query(
        self,
        method: str,
        path: str,
        caller: Caller,
        *,
        schema: Schema = "app",
        json_body: Any = None,
        prefer: str | None = None,
    ) -> tuple[bool, int, Any]:
        """Run a call and report the refusal instead of raising.

        For the handful of places where a refusal is an answer rather than an
        error — most importantly the permissions screen, where turning a 403
        into an empty list would render as "allowed, and empty", the one mistake
        a permissions screen must not make.
        """
        r = await self.request(method, path, caller, schema=schema, json_body=json_body, prefer=prefer)
        return r.is_success, r.status_code, _body(r)

    async def count(self, path: str, caller: Caller, *, schema: Schema = "app") -> tuple[bool, int, int | None]:
        """Count rows with HEAD, so counting does not transfer them.

        PostgREST puts the total in ``Content-Range`` and sends no body, so
        counting ``app.documents`` does not drag every stored document across
        the wire to be discarded. It is also why a refusal here has a status and
        no message: there is no body to read one from.
        """
        client = await get_client()
        r = await client.request(
            "HEAD",
            f"{self.base_url}/rest/v1/{path}",
            headers=self.headers(caller, schema=schema, prefer="count=exact"),
        )
        total = (r.headers.get("content-range") or "").split("/")[-1]
        # "*" means PostgREST declined to count, which is not the same as zero.
        rows = int(total) if r.is_success and total.isdigit() else None
        return r.is_success, r.status_code, rows


def _body(r: httpx.Response) -> Any:
    if not r.content:
        return None
    try:
        return r.json()
    except ValueError:
        return {"message": r.text}


def _explain(r: httpx.Response) -> str:
    if r.status_code == 401:
        return "Your session has expired. Sign in again."
    if r.status_code == 403:
        return "You do not have access to that workspace."
    body = _body(r)
    if isinstance(body, dict) and body.get("message"):
        return str(body["message"])
    return "the database refused that request"
