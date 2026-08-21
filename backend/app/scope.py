"""Scope tokens: short-lived capabilities naming exact folders.

The desktop's own credential is an opaque session cookie, and the knowledge
service cannot use that — a cookie means nothing outside the process that issued
it. So before a search, the browser asks for a token that says "this person,
this tenant, these folders, read-only, for the next five minutes", and that
token is what crosses the wire.

── What this is and is not ──────────────────────────────────────────────────
The token is a CAPABILITY, not an identity. It is minted only after the backend
has confirmed, against the database and under row-level security, that the
caller can actually see the folders being asked for. The knowledge service
therefore never decides access — it enforces a decision already made, and the
resolved folder list is written into the token so it has nothing to look up.

Row-level security still applies underneath. This is a narrowing, not a
replacement: a token naming a folder the database would refuse still returns
nothing. Two independent walls, which is the point.

── Its own key, deliberately ────────────────────────────────────────────────
Signed with ``MAGNA_SCOPE_SECRET``, not with the login token's key. Two
different questions — "who are you" and "what may you touch right now" — should
not be answerable by the same signature. Distinct ``aud`` on top of that, so a
login token can never be replayed where a scope token is expected.

HS256 with a shared secret is the local-first choice: no key distribution, one
environment variable on each side. It does mean the verifier can also mint, so
when this leaves one machine the swap is to RS256 and a JWKS endpoint — a change
to :func:`sign` and nothing else.

The wire format is byte-for-byte what the Node implementation produced, so a
service already verifying these tokens needs no change.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
import uuid
from dataclasses import dataclass
from typing import Any, Iterable

TTL_SECONDS = 300  # five minutes. Long enough for a chat turn.
AUDIENCE = "magna-knowledge-service"
ISSUER = "magna-os"


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


@dataclass(frozen=True, slots=True)
class Verdict:
    ok: bool
    error: str = ""
    claims: dict[str, Any] | None = None


class ScopeTokens:
    def __init__(self, secret: str, ttl_seconds: int = TTL_SECONDS) -> None:
        self.secret = secret.encode("utf-8")
        self.ttl = ttl_seconds
        self.enabled = len(secret) >= 32
        self.audience = AUDIENCE

    # ---- minting ---------------------------------------------------------

    def sign(self, payload: dict[str, Any]) -> str:
        header = _b64(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
        body = _b64(json.dumps(payload, separators=(",", ":")).encode())
        mac = hmac.new(self.secret, f"{header}.{body}".encode(), hashlib.sha256).digest()
        return f"{header}.{body}.{_b64(mac)}"

    def mint(
        self,
        *,
        user_id: str | None,
        workspace_id: str | None,
        roots: list[str],
        mode: str,
        include_children: bool = True,
        names: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        """Mint a token for ``roots`` — the folders granted, NOT their descendants.

        ``collection_names`` travels alongside the ids, never instead of them.
        The id is what is enforced: a name is not unique, is renameable, and two
        folders in different parents may share one, so authorising on a name
        would be authorising on something the user can change from the UI.

        They are carried because the service receiving this token has a
        legitimate use for them that has nothing to do with access — telling the
        user WHICH folder was searched. "Nothing found in Board Packs" is a
        useful sentence; "nothing found in 7f3a-…" is not, and making the
        service look it up means a second round trip for a string we already
        had. A stale name in a five-minute token is fine for that and would not
        be fine for access, which is exactly why the two are kept apart.
        """
        names = names or {}
        now = int(time.time())
        return {
            "token": self.sign(
                {
                    "iss": ISSUER,
                    "aud": AUDIENCE,
                    "sub": user_id,
                    "tid": workspace_id,
                    "scope": {
                        "collection_roots": roots,
                        "collection_names": [names.get(i) for i in roots],
                        "include_children": include_children,
                        "mode": mode,
                    },
                    "jti": str(uuid.uuid4()),
                    "iat": now,
                    "exp": now + self.ttl,
                }
            ),
            "expires_in": self.ttl,
        }

    # ---- verifying -------------------------------------------------------

    def verify(self, token: str | None) -> Verdict:
        """Verify one.

        Not used by the desktop — the knowledge service does this — but shipped
        beside :func:`sign` so the two can never drift apart, and so the tests
        can prove a forged token is rejected.
        """
        parts = str(token or "").split(".")
        if len(parts) != 3:
            return Verdict(False, "malformed")
        header, body, mac = parts

        want = hmac.new(self.secret, f"{header}.{body}".encode(), hashlib.sha256).digest()
        try:
            got = _unb64(mac)
        except Exception:
            return Verdict(False, "malformed")
        # compare_digest is constant-time AND length-safe, so unlike the Node
        # original there is no separate length check to remember.
        if not hmac.compare_digest(got, want):
            return Verdict(False, "bad signature")

        try:
            claims = json.loads(_unb64(body))
        except Exception:
            return Verdict(False, "malformed")
        if int(claims.get("exp", 0)) <= int(time.time()):
            return Verdict(False, "expired")
        if claims.get("aud") != AUDIENCE:
            return Verdict(False, "wrong audience")
        return Verdict(True, "", claims)

    # ---- the tree --------------------------------------------------------

    @staticmethod
    def _index(visible: Iterable[dict[str, Any]]) -> tuple[dict[str, list[str]], set[str]]:
        by_parent: dict[str, list[str]] = {}
        known: set[str] = set()
        for c in visible:
            known.add(c["id"])
            by_parent.setdefault(c.get("parent_id") or "", []).append(c["id"])
        return by_parent, known

    @classmethod
    def check_roots(cls, visible: Iterable[dict[str, Any]], roots: list[str]) -> list[str]:
        """Which of ``roots`` this caller cannot reach.

        ``visible`` comes from a read of ``app.collections`` as the caller under
        row-level security, so a folder they cannot see is simply not in it. The
        caller refuses the whole request when this is non-empty rather than
        quietly narrowing: signing a token for the subset they do have gives a
        smaller result with no indication why, and "the search found nothing" is
        the worst way to learn about a permission problem.
        """
        _, known = cls._index(visible)
        return [i for i in roots if i not in known]

    @classmethod
    def expand(
        cls, visible: Iterable[dict[str, Any]], roots: list[str], include_children: bool
    ) -> list[str]:
        """Expand roots into the folders a query may actually touch.

        The token carries ROOTS, not a flat list, for two reasons: a deep tree
        would bloat a token sent on every request, and walking down from an
        already-authorised folder is a data-structure traversal rather than a
        fresh access decision.

        The consequence is worth stating: a subfolder created AFTER the token
        was minted is included. That is correct for cascading grants and wrong
        the day you need "grant the parent, block one child" — at which point
        the token carries an explicit exclude list and the size trade-off comes
        back.
        """
        if not include_children:
            return list(roots)
        by_parent, _ = cls._index(visible)
        out: list[str] = []
        seen: set[str] = set()

        def walk(node: str) -> None:
            if node in seen:  # also the cycle guard
                return
            seen.add(node)
            out.append(node)
            for child in by_parent.get(node, []):
                walk(child)

        for r in roots:
            walk(r)
        return out

    @classmethod
    def may_write(
        cls, claims: dict[str, Any] | None, collection_id: str, visible: Iterable[dict[str, Any]]
    ) -> Verdict:
        """May this token write into this folder?

        Two questions, both required: is the mode ``read_write``, and is the
        folder inside the granted subtree. A read token that reaches an upload
        endpoint must be refused on the mode alone — otherwise every search
        token doubles as an upload token.
        """
        scope = (claims or {}).get("scope")
        if not scope:
            return Verdict(False, "no scope")
        if scope.get("mode") != "read_write":
            return Verdict(False, "This token is read-only.")
        reach = cls.expand(visible, scope.get("collection_roots") or [], scope.get("include_children", True))
        if collection_id not in reach:
            return Verdict(False, "That folder is not in this token's scope.")
        return Verdict(True)


def suggest_secret() -> str:
    """A secret for ``MAGNA_SCOPE_SECRET``. Used by scripts, never at runtime."""
    return base64.urlsafe_b64encode(secrets.token_bytes(48)).decode().rstrip("=")
