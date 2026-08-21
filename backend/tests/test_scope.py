"""Scope tokens: the security-critical half of this backend.

These assert the properties the knowledge service depends on. Every one of them
corresponds to a way the feature could be silently wrong — a forged token that
verifies, a read token that can write, an expired token that passes, a tree walk
that hangs on a cycle.
"""

from __future__ import annotations

import base64
import json
import time

import pytest

from app.scope import AUDIENCE, ScopeTokens

SECRET = "x" * 48
OTHER = "y" * 48


def claims_of(token: str) -> dict:
    body = token.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))


def test_disabled_below_32_bytes():
    assert not ScopeTokens("short").enabled
    assert ScopeTokens("x" * 32).enabled


def test_round_trip():
    s = ScopeTokens(SECRET)
    t = s.mint(user_id="u1", workspace_id="w1", roots=["c1"], mode="read")["token"]
    v = s.verify(t)
    assert v.ok, v.error
    assert v.claims["sub"] == "u1"
    assert v.claims["tid"] == "w1"
    assert v.claims["aud"] == AUDIENCE
    assert v.claims["scope"]["mode"] == "read"


def test_a_forged_token_is_refused():
    """The whole point: a token signed with a different key must not verify."""
    minted = ScopeTokens(OTHER).mint(user_id="u1", workspace_id="w1", roots=["c1"], mode="read_write")
    assert ScopeTokens(SECRET).verify(minted["token"]).error == "bad signature"


def test_tampering_with_the_claims_is_refused():
    """Escalating read → read_write by editing the payload breaks the MAC."""
    s = ScopeTokens(SECRET)
    t = s.mint(user_id="u1", workspace_id="w1", roots=["c1"], mode="read")["token"]
    header, body, mac = t.split(".")
    claims = claims_of(t)
    claims["scope"]["mode"] = "read_write"
    forged_body = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
    assert s.verify(f"{header}.{forged_body}.{mac}").error == "bad signature"


def test_expiry_is_enforced():
    s = ScopeTokens(SECRET, ttl_seconds=-1)
    t = s.mint(user_id="u1", workspace_id="w1", roots=["c1"], mode="read")["token"]
    assert s.verify(t).error == "expired"


def test_a_login_token_cannot_be_replayed_here():
    """Distinct `aud` is what stops one signature answering both questions."""
    s = ScopeTokens(SECRET)
    now = int(time.time())
    login_shaped = s.sign({"aud": "authenticated", "sub": "u1", "exp": now + 3600})
    assert s.verify(login_shaped).error == "wrong audience"


def test_malformed_input_does_not_raise():
    s = ScopeTokens(SECRET)
    for bad in (None, "", "a", "a.b", "a.b.c.d", "!!.??.$$"):
        assert not s.verify(bad).ok


# ---- the tree --------------------------------------------------------------

TREE = [
    {"id": "root", "parent_id": None},
    {"id": "a", "parent_id": "root"},
    {"id": "b", "parent_id": "root"},
    {"id": "a1", "parent_id": "a"},
    {"id": "a2", "parent_id": "a"},
    {"id": "elsewhere", "parent_id": None},
]


def test_expand_walks_descendants():
    assert set(ScopeTokens.expand(TREE, ["a"], True)) == {"a", "a1", "a2"}


def test_expand_without_children_is_exactly_the_roots():
    assert ScopeTokens.expand(TREE, ["a"], False) == ["a"]


def test_expand_survives_a_cycle():
    """A cycle must fail rather than hang: every recursive walk of the tree
    would otherwise spin, and whoever finds it will not connect it to a move
    made a week earlier."""
    cyclic = [{"id": "x", "parent_id": "y"}, {"id": "y", "parent_id": "x"}]
    assert set(ScopeTokens.expand(cyclic, ["x"], True)) == {"x", "y"}


def test_check_roots_names_what_is_missing():
    assert ScopeTokens.check_roots(TREE, ["a", "ghost"]) == ["ghost"]
    assert ScopeTokens.check_roots(TREE, ["a", "b"]) == []


# ---- may_write -------------------------------------------------------------


def test_a_read_token_cannot_write_anywhere():
    """Refused on the mode alone — otherwise every search token doubles as an
    upload token."""
    s = ScopeTokens(SECRET)
    t = s.mint(user_id="u", workspace_id="w", roots=["a"], mode="read")["token"]
    v = s.verify(t)
    assert not ScopeTokens.may_write(v.claims, "a1", TREE).ok


def test_a_write_token_reaches_only_its_own_subtree():
    s = ScopeTokens(SECRET)
    t = s.mint(user_id="u", workspace_id="w", roots=["a"], mode="read_write")["token"]
    v = s.verify(t)
    assert ScopeTokens.may_write(v.claims, "a1", TREE).ok
    assert not ScopeTokens.may_write(v.claims, "b", TREE).ok
    assert not ScopeTokens.may_write(v.claims, "elsewhere", TREE).ok


def test_names_travel_alongside_ids_in_order():
    s = ScopeTokens(SECRET)
    t = s.mint(
        user_id="u", workspace_id="w", roots=["a", "b"], mode="read",
        names={"a": "Board Packs", "b": "Contracts"},
    )["token"]
    scope = claims_of(t)["scope"]
    assert scope["collection_roots"] == ["a", "b"]
    assert scope["collection_names"] == ["Board Packs", "Contracts"]


def test_an_unnamed_root_carries_null_rather_than_shifting_the_list():
    """Positional alignment is the contract: names[i] describes roots[i]. A
    dropped entry would silently mislabel every folder after it."""
    s = ScopeTokens(SECRET)
    t = s.mint(user_id="u", workspace_id="w", roots=["a", "b"], mode="read", names={"b": "Contracts"})["token"]
    assert claims_of(t)["scope"]["collection_names"] == [None, "Contracts"]


@pytest.mark.parametrize("mode", ["read", "read_write"])
def test_wire_format_is_three_base64url_segments(mode):
    """The Node implementation produced exactly this, and a service already
    verifying those tokens must not need a change."""
    t = ScopeTokens(SECRET).mint(user_id="u", workspace_id="w", roots=["a"], mode=mode)["token"]
    parts = t.split(".")
    assert len(parts) == 3
    assert "=" not in t and "+" not in t and "/" not in t
    assert json.loads(base64.urlsafe_b64decode(parts[0] + "==")) == {"alg": "HS256", "typ": "JWT"}
