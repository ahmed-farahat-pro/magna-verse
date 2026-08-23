"""The trust boundary. Built first, not stubbed.

Every endpoint's only input for scope is this token. No route accepts a raw
`collection_id` in a body, query string or form field — a normalized
`ScopeContext` is the only thing a handler ever sees.

Two claim shapes are accepted, because two tokens exist in this system:

- This service's own dev-minted shape: `{collection_id, access, include_children}`.
- The existing MagnaVERSE backend's minter
  (`MAGNA_VERSE/backend/app/scope.py`): nested, plural, `mode` rather than
  `access` — `{scope: {collection_roots: [...], include_children, mode}}`.

Both are HS256, standard JWS compact serialization, so `PyJWT` decodes either
one; this module only has to reconcile the payload *shape* afterward.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Literal

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db import get_session

Access = Literal["read", "write", "both"]

_bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True, slots=True)
class ScopeContext:
    roots: list[uuid.UUID]
    access: Access
    include_children: bool
    subject: str | None = None
    tid: uuid.UUID | None = None  # the workspace the minting backend verified


def _mode_to_access(mode: str) -> Access:
    if mode == "read_write":
        return "both"
    if mode == "read":
        return "read"
    # Unknown mode is treated as the least privilege, never the most.
    return "read"


def _uuid_or_none(value) -> uuid.UUID | None:
    if value in (None, ""):
        return None
    try:
        return uuid.UUID(str(value))
    except ValueError:
        return None


def _normalize(claims: dict) -> ScopeContext:
    if "collection_id" in claims:
        # This service's own dev-minted shape.
        access = claims.get("access", "read")
        if access not in ("read", "write", "both"):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid scope claim: access")
        return ScopeContext(
            roots=[uuid.UUID(str(claims["collection_id"]))],
            access=access,
            include_children=bool(claims.get("include_children", True)),
            subject=claims.get("sub"),
            tid=_uuid_or_none(claims.get("tid")),
        )

    scope = claims.get("scope")
    if isinstance(scope, dict) and "collection_roots" in scope:
        # The existing backend's minter shape.
        roots_raw = scope.get("collection_roots") or []
        try:
            roots = [uuid.UUID(str(r)) for r in roots_raw]
        except ValueError as exc:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid scope claim: collection_roots") from exc
        return ScopeContext(
            roots=roots,
            access=_mode_to_access(str(scope.get("mode", "read"))),
            include_children=bool(scope.get("include_children", True)),
            subject=claims.get("sub"),
            tid=_uuid_or_none(claims.get("tid")),
        )

    raise HTTPException(status.HTTP_401_UNAUTHORIZED, "token carries no recognizable scope claim")


def decode_scope_token(token: str) -> ScopeContext:
    settings = get_settings()
    try:
        claims = jwt.decode(
            token,
            settings.scope.secret,
            algorithms=[settings.scope.algorithm],
            audience=settings.scope.audience,
            leeway=settings.scope.leeway_seconds,
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "token expired") from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid token") from exc
    return _normalize(claims)


async def verify(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> ScopeContext:
    if creds is None or not creds.credentials:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "missing bearer token")
    return decode_scope_token(creds.credentials)


def require_read(ctx: ScopeContext = Depends(verify)) -> ScopeContext:
    if ctx.access not in ("read", "both"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "token does not grant read access")
    return ctx


def require_write(ctx: ScopeContext = Depends(verify)) -> ScopeContext:
    # Mode is checked before any folder is looked up — a read token must
    # bounce off ingest on the mode alone.
    if ctx.access not in ("write", "both"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "token does not grant write access")
    return ctx


# The folders live in the backend's `app` schema (app.collections, under RLS).
# Unqualified `collections` would resolve to public.* and the recursive walk
# would silently return nothing — every query an empty scope.
_TREE_CTE = """
WITH RECURSIVE tree AS (
    SELECT id FROM app.collections WHERE id = ANY(:roots)
    UNION ALL
    SELECT c.id FROM app.collections c JOIN tree t ON c.parent_id = t.id
)
SELECT id FROM tree
"""


async def resolve_scope(ctx: ScopeContext, session: AsyncSession) -> list[uuid.UUID]:
    """The recursive walk used by every read. Empty scope is a hard 403 upstream —
    this function only ever returns the resolved id list, never an unfiltered query.
    """
    if not ctx.roots:
        return []
    if not ctx.include_children:
        return list(ctx.roots)
    rows = await session.execute(text(_TREE_CTE), {"roots": ctx.roots})
    return [row[0] for row in rows.all()]


async def resolve_scope_or_403(
    ctx: ScopeContext = Depends(verify),
    session: AsyncSession = Depends(get_session),
) -> list[uuid.UUID]:
    ids = await resolve_scope(ctx, session)
    if not ids:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "empty scope")
    return ids
