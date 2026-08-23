import time

import jwt
import pytest

from app.config import get_settings
from app.scope import decode_scope_token
from fastapi import HTTPException


def _own_token(**overrides) -> str:
    settings = get_settings()
    now = int(time.time())
    payload = {
        "collection_id": "11111111-1111-1111-1111-111111111111",
        "access": "read",
        "include_children": True,
        "aud": settings.scope.audience,
        "iat": now,
        "exp": now + 300,
    }
    payload.update(overrides)
    return jwt.encode(payload, settings.scope.secret, algorithm=settings.scope.algorithm)


def _backend_token(**scope_overrides) -> str:
    settings = get_settings()
    now = int(time.time())
    scope = {
        "collection_roots": ["22222222-2222-2222-2222-222222222222"],
        "include_children": True,
        "mode": "read_write",
    }
    scope.update(scope_overrides)
    payload = {"scope": scope, "aud": settings.scope.audience, "iat": now, "exp": now + 300}
    return jwt.encode(payload, settings.scope.secret, algorithm=settings.scope.algorithm)


def test_own_shape_decodes():
    ctx = decode_scope_token(_own_token())
    assert str(ctx.roots[0]) == "11111111-1111-1111-1111-111111111111"
    assert ctx.access == "read"
    assert ctx.include_children is True


def test_backend_shape_normalizes_mode_to_access():
    ctx = decode_scope_token(_backend_token(mode="read_write"))
    assert ctx.access == "both"
    ctx2 = decode_scope_token(_backend_token(mode="read"))
    assert ctx2.access == "read"


def test_expired_token_rejected():
    token = _own_token(exp=int(time.time()) - 10)
    with pytest.raises(HTTPException) as exc:
        decode_scope_token(token)
    assert exc.value.status_code == 401


def test_wrong_secret_rejected():
    settings = get_settings()
    now = int(time.time())
    payload = {
        "collection_id": "11111111-1111-1111-1111-111111111111",
        "access": "read",
        "aud": settings.scope.audience,
        "iat": now,
        "exp": now + 300,
    }
    token = jwt.encode(payload, "a-completely-different-secret", algorithm=settings.scope.algorithm)
    with pytest.raises(HTTPException) as exc:
        decode_scope_token(token)
    assert exc.value.status_code == 401


def test_wrong_audience_rejected():
    settings = get_settings()
    now = int(time.time())
    payload = {
        "collection_id": "11111111-1111-1111-1111-111111111111",
        "access": "read",
        "aud": "some-other-service",
        "iat": now,
        "exp": now + 300,
    }
    token = jwt.encode(payload, settings.scope.secret, algorithm=settings.scope.algorithm)
    with pytest.raises(HTTPException) as exc:
        decode_scope_token(token)
    assert exc.value.status_code == 401
