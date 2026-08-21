"""``<mount>/auth/*`` — sign up, sign in, who am I, switch workspace, sign out."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Cookie, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from ..deps import StateDep
from ..sessions import COOKIE

router = APIRouter(prefix="/auth", tags=["auth"])


class Credentials(BaseModel):
    email: str = ""
    password: str = ""
    name: str = ""


class WorkspaceChoice(BaseModel):
    workspace_id: str = Field(default="", alias="workspaceId")

    model_config = {"populate_by_name": True}


def _set_cookie(response: Response, value: str, max_age: int, secure: bool) -> None:
    response.set_cookie(
        COOKIE,
        value,
        max_age=max_age,
        path="/",
        httponly=True,
        samesite="lax",
        # Secure would break plain-http local development, so it is conditional
        # rather than absent — production must set MAGNA_SECURE_COOKIE=1.
        secure=secure,
    )


def _unconfigured(action: str) -> JSONResponse:
    """No database configured — single-user mode.

    ``me`` answers 200 so the desktop can tell "there is no login here" apart
    from "you are signed out", which look identical if both are 401 and lead to
    opposite behaviour: one should open the desktop, the other must not.

    Anything that would actually authenticate says why it cannot, rather than
    returning 401 and letting someone conclude their password is wrong when the
    truth is that no database was ever started.
    """
    if action == "me":
        return JSONResponse({"unconfigured": True, "user": None, "workspaces": []})
    return JSONResponse(
        {
            "error": "No authentication service is configured. "
            "Run harness/scripts/db-up.sh, then restart the backend.",
            "unconfigured": True,
        },
        status_code=503,
    )


@router.get("/me")
async def me(st: StateDep, mv_session: Annotated[str | None, Cookie(alias=COOKIE)] = None):
    if st.identity is None:
        return _unconfigured("me")
    s = st.identity.get(mv_session)
    if s is None:
        return JSONResponse({"error": "not signed in"}, status_code=401)
    return {
        "user": {"id": s.user_id, "email": s.email, "name": s.name},
        "workspaces": s.workspaces,
        "workspaceId": s.workspace_id,
    }


@router.post("/logout")
@router.get("/logout")
async def logout(st: StateDep, mv_session: Annotated[str | None, Cookie(alias=COOKIE)] = None):
    if st.identity is not None:
        st.identity.drop(mv_session)
    response = JSONResponse({"ok": True})
    _set_cookie(response, "", 0, st.settings.secure_cookie)
    return response


@router.post("/signup")
async def signup(body: Credentials, st: StateDep):
    if st.identity is None:
        return _unconfigured("signup")
    if not body.email or not body.password:
        return JSONResponse({"error": "Email and password are both required."}, status_code=400)
    if len(body.password) < 8:
        return JSONResponse({"error": "Use at least 8 characters."}, status_code=400)

    status, payload = await st.identity.signup(body.email, body.password, body.name)
    if status >= 400:
        return JSONResponse(
            {"error": payload.get("msg") or payload.get("error_description") or "Could not create the account."},
            status_code=status,
        )
    # GoTrue returns a session immediately when email confirmation is off, and
    # only a user when it is on. Say which happened rather than guessing.
    if not payload.get("access_token"):
        return {"ok": True, "confirmRequired": True}
    sid, result = await st.identity.start(payload)
    response = JSONResponse(result)
    _set_cookie(response, sid, st.settings.session_ttl_seconds, st.settings.secure_cookie)
    return response


@router.post("/login")
async def login(body: Credentials, st: StateDep):
    if st.identity is None:
        return _unconfigured("login")
    status, payload = await st.identity.login(body.email, body.password)
    if status >= 400 or not payload.get("access_token"):
        # Deliberately one message for "no such account" and "wrong password":
        # telling them apart tells an attacker which addresses are registered.
        return JSONResponse({"error": "That email and password do not match."}, status_code=401)
    sid, result = await st.identity.start(payload)
    response = JSONResponse(result)
    _set_cookie(response, sid, st.settings.session_ttl_seconds, st.settings.secure_cookie)
    return response


@router.post("/workspace")
async def switch_workspace(
    body: WorkspaceChoice,
    st: StateDep,
    mv_session: Annotated[str | None, Cookie(alias=COOKIE)] = None,
):
    if st.identity is None:
        return _unconfigured("workspace")
    s = st.identity.get(mv_session)
    if s is None:
        return JSONResponse({"error": "not signed in"}, status_code=401)
    # Checked against the workspaces this session actually belongs to. Trusting
    # the body here would make every workspace reachable by anyone who can type.
    found = next((w for w in s.workspaces if w["id"] == body.workspace_id), None)
    if not found:
        return JSONResponse({"error": "You are not a member of that workspace."}, status_code=403)
    s.workspace_id = found["id"]
    return {"ok": True, "workspaceId": found["id"], "name": found["name"]}
