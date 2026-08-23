"""The HTTP surface, against a faked PostgREST.

These exist to pin the behaviour that is easy to get wrong when porting: the
deny-by-default guard, where the workspace id comes from, and the handful of
places where the *shape* of a refusal is the feature.
"""

from __future__ import annotations

import json
import time

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from app.config import Settings
from app.deps import build_state
from app.main import app
from app.sessions import COOKIE, Session

SUPABASE = "http://supabase.test"
SECRET = "s" * 48


@pytest.fixture
def settings() -> Settings:
    return Settings(
        SUPABASE_URL=SUPABASE,
        SUPABASE_ANON_KEY="anon-key",
        MAGNA_SCOPE_SECRET=SECRET,
        MAGNA_MOUNT="/desktop",
        # A port nothing listens on, deliberately. Left at the default these
        # tests would reach a harness that happens to be running on the
        # developer's machine and pass or fail depending on it — which is how
        # the forwarding test first "failed" with a 401 that came from a real
        # dsh rejecting a fake JWT.
        MAGNA_HARNESS_URL="http://127.0.0.1:45999",
    )


@pytest.fixture
def client(settings: Settings):
    with TestClient(app) as c:
        # Replace the state the lifespan built with one pointed at the fake.
        c.app.state.magna = build_state(settings)
        yield c


def sign_in(client: TestClient, *, workspace_id: str | None = "w1") -> None:
    """Put a real session in the store and hand the client its cookie.

    Deliberately not going through GoTrue: these tests are about the routes, and
    a fake login endpoint would only assert that the fake was called.
    """
    st = client.app.state.magna
    st.identity._sessions["sid-1"] = Session(
        user_id="u1",
        email="a@b.c",
        name="A",
        access_token="jwt-1",
        refresh_token=None,
        access_expires_at=time.time() + 3600,
        workspaces=[{"id": "w1", "name": "Magna KSA", "role": "owner"}],
        workspace_id=workspace_id,
        expires_at=time.time() + 3600,
    )
    client.cookies.set(COOKIE, "sid-1")


# ---- the guard -------------------------------------------------------------


def test_everything_under_the_mount_is_guarded_by_default(client: TestClient):
    """Deny-by-default is the whole point: a route added tomorrow is protected
    without anybody remembering to protect it."""
    for path in ("/desktop/__os/apps", "/desktop/__os/collections", "/desktop/__os/data/tasks"):
        assert client.get(path).status_code == 401, path


def test_the_sign_in_page_is_reachable_while_signed_out(client: TestClient):
    """Serving the shell is not serving the system. Withholding it would leave
    nowhere to sign in."""
    r = client.get("/desktop/console/", follow_redirects=False)
    assert r.status_code == 200
    assert b"MagnaVERSE" in r.content


def test_mv_dsh_js_is_reachable_while_signed_out(client: TestClient):
    """It is script-tagged by the boot screen; a 401 leaves window.MVDsh
    undefined and the model picker never appears."""
    assert client.get("/desktop/mv-dsh.js").status_code == 200


def test_me_reports_signed_out_rather_than_unconfigured(client: TestClient):
    r = client.get("/desktop/auth/me")
    assert r.status_code == 401
    assert r.json()["error"] == "not signed in"


@respx.mock
def test_you_can_reach_the_login_route_while_signed_out(client: TestClient):
    """The obvious one, and the one the guard got wrong first: blanket-guarding
    the mount made /auth/login answer "not signed in" to somebody trying to sign
    in. Identity guards itself, route by route.

    Asserted on the SHAPE of the refusal, not just its status — the guard and
    the handler both answer 401 here, and only the body tells them apart."""
    respx.post(url__startswith=f"{SUPABASE}/auth/v1/token").mock(
        return_value=httpx.Response(400, json={"error_description": "Invalid login credentials"})
    )
    r = client.post("/desktop/auth/login", json={"email": "a@b.c", "password": "nope"})
    assert r.status_code == 401
    assert r.json()["error"] == "That email and password do not match."


def test_signup_is_reachable_while_signed_out(client: TestClient):
    """Reached the handler if it complains about the password rather than the
    session."""
    r = client.post("/desktop/auth/signup", json={"email": "a@b.c", "password": "short"})
    assert r.status_code == 400
    assert r.json()["error"] == "Use at least 8 characters."


def test_single_user_mode_is_a_mode_not_a_failure():
    """With no database, `me` answers 200 — the desktop must be able to tell
    "there is no login here" from "you are signed out"."""
    with TestClient(app) as c:
        c.app.state.magna = build_state(Settings(MAGNA_MOUNT="/desktop"))
        r = c.get("/desktop/auth/me")
        assert r.status_code == 200
        assert r.json() == {"unconfigured": True, "user": None, "workspaces": []}


# ---- identity --------------------------------------------------------------


def test_me_returns_the_session(client: TestClient):
    sign_in(client)
    body = client.get("/desktop/auth/me").json()
    assert body["user"]["email"] == "a@b.c"
    assert body["workspaceId"] == "w1"


def test_switching_to_a_workspace_you_are_not_in_is_refused(client: TestClient):
    """Trusting the body here would make every workspace reachable by anyone
    who can type."""
    sign_in(client)
    r = client.post("/desktop/auth/workspace", json={"workspaceId": "someone-elses"})
    assert r.status_code == 403


def test_logout_revokes_the_session(client: TestClient):
    sign_in(client)
    assert client.post("/desktop/auth/logout").status_code == 200
    assert client.get("/desktop/auth/me").status_code == 401


# ---- folders ---------------------------------------------------------------


@respx.mock
def test_creating_a_folder_takes_the_workspace_from_the_session(client: TestClient):
    """A caller able to name its own workspace could file a folder into someone
    else's tree. RLS would refuse the write, but refusing late is worse than not
    offering the field."""
    sign_in(client)
    route = respx.post(f"{SUPABASE}/rest/v1/collections").mock(
        return_value=httpx.Response(201, json=[{"id": "c9", "name": "Board Packs"}])
    )
    r = client.post(
        "/desktop/__os/collections",
        json={"name": "Board Packs", "workspace_id": "someone-elses"},
    )
    assert r.status_code == 200
    sent = route.calls.last.request
    # Parsed, not byte-matched: asserting on JSON whitespace tests the
    # serialiser rather than the behaviour, and breaks when it is tuned.
    assert json.loads(sent.content)["workspace_id"] == "w1"
    assert b"someone-elses" not in sent.content
    # Writes need Content-Profile as well as Accept-Profile, or the insert lands
    # in `public` and PostgREST reports a missing table that plainly exists.
    assert sent.headers["content-profile"] == "app"


@respx.mock
def test_a_duplicate_folder_name_reads_as_a_mistake_not_a_fault(client: TestClient):
    sign_in(client)
    respx.post(f"{SUPABASE}/rest/v1/collections").mock(return_value=httpx.Response(409, json={}))
    r = client.post("/desktop/__os/collections", json={"name": "Board Packs"})
    assert r.status_code == 409
    assert "already a folder" in r.json()["error"]


def test_no_active_workspace_is_a_400_not_a_401(client: TestClient):
    """A 401 sends someone to a login form they have already completed."""
    sign_in(client, workspace_id=None)
    assert client.get("/desktop/__os/collections").status_code == 400


# ---- scope tokens ----------------------------------------------------------


@respx.mock
def test_a_scope_token_is_refused_as_a_group_when_a_folder_is_invisible(client: TestClient):
    """Signing for the subset they DO have gives a narrower result with no
    indication why, and "the search found nothing" is the worst possible way to
    learn about a permission problem."""
    sign_in(client)
    respx.get(url__startswith=f"{SUPABASE}/rest/v1/collections").mock(
        return_value=httpx.Response(200, json=[{"id": "c1", "parent_id": None, "workspace_id": "w1", "name": "A"}])
    )
    r = client.post("/desktop/__os/scope-token", json={"collection_ids": ["c1", "ghost"]})
    assert r.status_code == 403
    assert r.json()["missing"] == ["ghost"]


@respx.mock
def test_roots_in_two_workspaces_are_refused(client: TestClient):
    """One token, one tenant. A `tid` that is a guess makes a service filtering
    on it silently drop half the folders it was told it could reach."""
    sign_in(client)
    respx.get(url__startswith=f"{SUPABASE}/rest/v1/collections").mock(
        return_value=httpx.Response(
            200,
            json=[
                {"id": "c1", "parent_id": None, "workspace_id": "w1", "name": "A"},
                {"id": "c2", "parent_id": None, "workspace_id": "w2", "name": "B"},
            ],
        )
    )
    r = client.post("/desktop/__os/scope-token", json={"collection_ids": ["c1", "c2"]})
    assert r.status_code == 400
    assert "different workspaces" in r.json()["error"]


@respx.mock
def test_a_minted_token_verifies_and_carries_the_folder_names(client: TestClient):
    sign_in(client)
    respx.get(url__startswith=f"{SUPABASE}/rest/v1/collections").mock(
        return_value=httpx.Response(
            200, json=[{"id": "c1", "parent_id": None, "workspace_id": "w1", "name": "Board Packs"}]
        )
    )
    body = client.post("/desktop/__os/scope-token", json={"collection_ids": ["c1"]}).json()
    assert body["ok"]
    v = client.app.state.magna.scope.verify(body["token"])
    assert v.ok
    assert v.claims["scope"]["collection_names"] == ["Board Packs"]
    assert v.claims["tid"] == "w1"


# ---- documents -------------------------------------------------------------


@respx.mock
def test_a_document_without_a_real_digest_is_refused(client: TestClient):
    """sha256 is what makes re-uploading the same file recognisable instead of
    silently duplicated, and only the caller that read the bytes can compute
    it."""
    sign_in(client)
    respx.get(url__startswith=f"{SUPABASE}/rest/v1/collections").mock(
        return_value=httpx.Response(200, json=[{"id": "c1", "workspace_id": "w1", "name": "A"}])
    )
    r = client.post("/desktop/__os/documents", json={"collection_id": "c1", "sha256": "nope"})
    assert r.status_code == 400
    assert "64-character hex" in r.json()["error"]


@respx.mock
def test_the_same_file_in_the_same_folder_is_returned_not_duplicated(client: TestClient):
    """Idempotent by content, which is what an ingestion pipeline needs when a
    retry happens."""
    sign_in(client)
    sha = "a" * 64
    respx.get(url__startswith=f"{SUPABASE}/rest/v1/collections").mock(
        return_value=httpx.Response(200, json=[{"id": "c1", "workspace_id": "w1", "name": "A"}])
    )
    respx.get(url__startswith=f"{SUPABASE}/rest/v1/documents").mock(
        return_value=httpx.Response(200, json=[{"id": "d1", "title": "Report", "status": "ready"}])
    )
    insert = respx.post(f"{SUPABASE}/rest/v1/documents").mock(return_value=httpx.Response(201, json=[]))
    r = client.post("/desktop/__os/documents", json={"collection_id": "c1", "sha256": sha})
    assert r.json() == {"ok": True, "document": {"id": "d1", "title": "Report", "status": "ready"}, "existing": True}
    assert not insert.called


@respx.mock
def test_the_knowledge_service_cannot_move_a_document_between_folders(client: TestClient):
    """It owns meaning; placement is this side's business. `collection_id` in a
    PATCH body must be ignored rather than honoured."""
    sign_in(client)
    route = respx.patch(url__startswith=f"{SUPABASE}/rest/v1/documents").mock(
        return_value=httpx.Response(200, json=[{"id": "d1", "status": "ready"}])
    )
    r = client.patch(
        "/desktop/__os/documents/d1", json={"status": "ready", "collection_id": "somewhere-else"}
    )
    assert r.status_code == 200
    assert b"somewhere-else" not in route.calls.last.request.content


@respx.mock
def test_an_invalid_status_names_the_allowed_ones(client: TestClient):
    sign_in(client)
    r = client.patch("/desktop/__os/documents/d1", json={"status": "finished"})
    assert r.status_code == 400
    assert "queued" in r.json()["error"]


@respx.mock
def test_documents_are_read_from_the_rag_schema(client: TestClient):
    """`app` and `rag` are separate schemas and PostgREST must be told which, on
    every call. Reading with the wrong profile reports a missing table."""
    sign_in(client)
    route = respx.get(url__startswith=f"{SUPABASE}/rest/v1/documents").mock(
        return_value=httpx.Response(200, json=[])
    )
    client.get("/desktop/__os/documents")
    assert route.calls.last.request.headers["accept-profile"] == "rag"


# ---- app data --------------------------------------------------------------


@respx.mock
def test_app_documents_are_read_from_the_app_schema(client: TestClient):
    sign_in(client)
    route = respx.get(url__startswith=f"{SUPABASE}/rest/v1/documents").mock(
        return_value=httpx.Response(200, json=[])
    )
    client.get("/desktop/__os/data/documents?app_id=docs")
    assert route.calls.last.request.headers["accept-profile"] == "app"


@respx.mock
def test_deleting_app_data_is_soft_so_trash_can_restore(client: TestClient):
    sign_in(client)
    route = respx.patch(url__startswith=f"{SUPABASE}/rest/v1/documents").mock(
        return_value=httpx.Response(200, json=[])
    )
    assert client.delete("/desktop/__os/data/documents/d1").status_code == 200
    assert b"deleted_at" in route.calls.last.request.content


@respx.mock
def test_an_expired_session_reads_as_a_refusal_not_a_crash(client: TestClient):
    """PostgREST's own words leak schema detail and read like an internal fault.
    A 401 from the database is something the caller can act on."""
    sign_in(client)
    respx.get(url__startswith=f"{SUPABASE}/rest/v1/documents").mock(
        return_value=httpx.Response(401, json={"message": "JWT expired"})
    )
    r = client.get("/desktop/__os/data/documents?app_id=docs")
    assert r.status_code == 401
    assert r.json()["error"] == "Your session has expired. Sign in again."


# ---- the desktop -----------------------------------------------------------


def test_the_mount_redirects_so_relative_urls_resolve(client: TestClient):
    """A page served at a path with no trailing slash resolves its relative URLs
    against the parent, so every "app-docs.html" would become "/app-docs.html"."""
    r = client.get("/desktop", follow_redirects=False)
    assert r.status_code == 302
    assert r.headers["location"] == "/desktop/console/"


def test_the_app_catalogue_comes_from_disk(client: TestClient):
    """The catalogue itself, which still backs plugin asset serving.

    `__os/apps` is proxied to the harness — the LIVE registry knows window
    sizes, icons and commands, and only a mounted plugin can report those. This
    is the disk half: what could be installed, read from package.json.
    """
    from app.routers.osinfo import catalogue

    ids = {a["appId"] for a in catalogue(client.app.state.magna.settings.repo_root)}
    assert {"docs", "code", "helper"} <= ids, sorted(ids)


def test_the_command_bus_forwards_to_the_harness(client: TestClient):
    """`__os/invoke` dispatches into twenty Node plugin host halves, so it is
    forwarded rather than answered. With the harness down it must say so
    plainly — a 503 naming the fix, not a 404 that reads like a broken route."""
    sign_in(client)
    r = client.post("/desktop/__os/invoke", json={"appId": "docs", "command": "list"})
    assert r.status_code == 503
    assert "agent runtime is not running" in r.json()["error"]


def test_an_unknown_os_route_is_a_404_not_a_silent_forward(client: TestClient):
    """A typo'd route that quietly proxies is a route nobody can debug."""
    sign_in(client)
    r = client.get("/desktop/__os/nonsense")
    assert r.status_code == 404
    assert "no such route" in r.json()["error"]


def test_python_owns_the_data_routes_and_does_not_forward_them(client: TestClient):
    """The ordering that makes the split work: an exact path beats the
    catch-all, so `__os/collections` is answered here even though
    `__os/{rest:path}` would also match it. If that ever inverts, every data
    route silently becomes a proxy to a harness that has no database."""
    sign_in(client, workspace_id=None)
    # 400 "no active workspace" proves it reached the Python handler; a forward
    # with the harness down would have been 503.
    assert client.get("/desktop/__os/collections").status_code == 400


def test_a_plugin_asset_path_cannot_escape_its_package(client: TestClient):
    sign_in(client)
    assert client.get("/desktop/plugins/docs/../../../../etc/passwd").status_code in (403, 404)


def test_healthz_reports_what_is_configured(client: TestClient):
    body = client.get("/healthz").json()
    assert body["ok"] is True
    assert body["identity"] is True
    assert body["scopeTokens"] is True


@respx.mock
def test_a_bad_credential_reads_the_same_way_on_every_route(client: TestClient):
    """PostgREST answers a rejected token with "No suitable key or wrong key
    type". Passed through, that tells the caller about the database's key
    handling and reads like an internal fault rather than the credential problem
    it is — and the scope-token route translated it while the list routes did
    not, so the same expired session produced two different sentences depending
    on which one you hit first."""
    sign_in(client)
    respx.get(url__startswith=f"{SUPABASE}/rest/v1/").mock(
        return_value=httpx.Response(401, json={"message": "No suitable key or wrong key type"})
    )
    for path in ("/desktop/__os/collections", "/desktop/__os/documents",
                 "/desktop/__os/data/documents?app_id=docs"):
        r = client.get(path)
        assert r.status_code == 401, path
        assert r.json()["error"] == "Your session has expired. Sign in again.", path


# ---- the agent plane -------------------------------------------------------


def test_the_agent_plane_is_guarded(client: TestClient):
    """`/api` was forwarded unguarded at first, which left `credentials.set`
    answering with no credential at all — anyone who could reach this port could
    write an API key into the harness. The proxy's own docstring claimed a check
    that was not being made."""
    for method in ("llm.models", "settings.describe", "credentials.set"):
        r = client.post(f"/api/{method}", json={})
        assert r.status_code == 401, method
        assert r.json()["error"] == "not signed in", method


def test_the_agent_plane_opens_once_signed_in(client: TestClient):
    """503 rather than 401 proves the guard passed and the proxy tried to reach
    a harness that is not there — which is the whole distinction."""
    sign_in(client)
    r = client.post("/api/llm.models", json={})
    assert r.status_code == 503


def test_the_event_socket_is_guarded_too(client: TestClient):
    """BaseHTTPMiddleware never sees a websocket scope, so without its own check
    the socket is the one unguarded way in — and it is the way that carries
    every streamed token."""
    import pytest as _pytest
    from starlette.websockets import WebSocketDisconnect

    with _pytest.raises(WebSocketDisconnect) as caught:
        with client.websocket_connect("/api/events.mux"):
            pass
    assert caught.value.code == 1008


# ---- the failure that looks like a wrong password --------------------------
# Signup succeeds and sign-in does not, because GoTrue owns `auth` and answers
# happily while every table this app owns is unreachable. Each of these pins one
# arm of telling that apart WITHOUT an account, which is the whole point: the
# person debugging it cannot sign in, so a probe that needs a session is no use.


@respx.mock
def test_preflight_names_an_unexposed_schema(client: TestClient):
    """PGRST106 is refused before RLS is consulted, so it is distinguishable
    from "no rows for you" — which is what makes an anonymous probe work."""
    respx.get(url__startswith=f"{SUPABASE}/rest/v1/profiles").mock(
        return_value=httpx.Response(406, json={
            "code": "PGRST106",
            "message": "The schema must be one of the following: public, graphql_public",
        })
    )
    body = client.get("/healthz/database").json()
    assert body["ok"] is False
    assert body["problem"] == "schema-not-exposed"
    assert "Exposed schemas" in body["detail"]


@respx.mock
def test_preflight_tells_unmigrated_apart_from_unexposed(client: TestClient):
    """Two different fixes — run the migrations, or flip a dashboard setting —
    so collapsing them into one message sends someone to the wrong place."""
    respx.get(url__startswith=f"{SUPABASE}/rest/v1/profiles").mock(
        return_value=httpx.Response(404, json={"code": "42P01",
                                               "message": 'relation "app.profiles" does not exist'})
    )
    body = client.get("/healthz/database").json()
    assert body["problem"] == "not-migrated"
    assert "migrations" in body["detail"]


@respx.mock
def test_preflight_reads_an_empty_list_as_healthy(client: TestClient):
    """The one that would be easy to get backwards. An anonymous read of a
    correctly configured deployment returns 200 and NO rows, because RLS
    removed them. Treating empty as broken would condemn a working install."""
    respx.get(url__startswith=f"{SUPABASE}/rest/v1/profiles").mock(
        return_value=httpx.Response(200, json=[])
    )
    assert client.get("/healthz/database").json()["ok"] is True


@respx.mock
def test_an_unconfirmed_account_is_told_so(client: TestClient):
    """The deliberate exception to the single refusal message: this person has
    the right password and no way to learn why it is not working."""
    respx.post(url__startswith=f"{SUPABASE}/auth/v1/token").mock(
        return_value=httpx.Response(400, json={"error_code": "email_not_confirmed",
                                               "msg": "Email not confirmed"})
    )
    r = client.post("/desktop/auth/login", json={"email": "a@b.c", "password": "right-one"})
    assert r.status_code == 401
    assert "not been confirmed" in r.json()["error"]


@respx.mock
def test_a_wrong_password_still_reveals_nothing(client: TestClient):
    """The exception above must not have widened into a general leak."""
    respx.post(url__startswith=f"{SUPABASE}/auth/v1/token").mock(
        return_value=httpx.Response(400, json={"error_code": "invalid_credentials",
                                               "msg": "Invalid login credentials"})
    )
    r = client.post("/desktop/auth/login", json={"email": "a@b.c", "password": "nope"})
    assert r.json()["error"] == "That email and password do not match."
