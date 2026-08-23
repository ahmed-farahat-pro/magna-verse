"""Dev helper: mint a scope token without the backend running.

This service only ever *verifies* tokens — the backend mints them in
production at `POST /desktop/__os/scope-token`. This script exists purely so
Phase 0/1 can be exercised standalone.

    uv run python scripts/mint_token.py <collection_id> --access write
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import jwt  # noqa: E402

from app.config import get_settings  # noqa: E402


def mint(collection_id: str, access: str, include_children: bool, ttl_seconds: int) -> str:
    settings = get_settings()
    now = int(time.time())
    payload = {
        "collection_id": collection_id,
        "access": access,
        "include_children": include_children,
        "sub": "dev-script",
        "aud": settings.scope.audience,
        "iss": settings.scope.issuer,
        "iat": now,
        "exp": now + ttl_seconds,
    }
    return jwt.encode(payload, settings.scope.secret, algorithm=settings.scope.algorithm)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("collection_id")
    parser.add_argument("--access", choices=["read", "write", "both"], default="both")
    parser.add_argument("--no-children", action="store_true")
    parser.add_argument("--ttl", type=int, default=300)
    args = parser.parse_args()

    token = mint(
        args.collection_id,
        access=args.access,
        include_children=not args.no_children,
        ttl_seconds=args.ttl,
    )
    print(token)
