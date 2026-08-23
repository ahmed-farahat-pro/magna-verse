"""Shared state and the dependencies routes ask for.

FastAPI's dependency system is doing real work here rather than decoration: the
difference between "signed in" and "signed in *with a workspace*" is a
distinction every data route needs and half of them used to get wrong, so it is
expressed as two different dependencies that cannot be confused at a call site.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated

from fastapi import Cookie, Depends, Header, HTTPException, Request

from .config import Settings, get_settings
from .postgrest import Caller, Postgrest
from .scope import ScopeTokens
from .sessions import COOKIE, Identity, bearer_caller, forwarded_caller


@dataclass
class State:
    settings: Settings
    identity: Identity | None
    db: Postgrest | None
    scope: ScopeTokens



def _identity(s):
    """
    Pick a session store.

    `cookie` for serverless, `memory` for a process that stays up. Chosen from
    configuration rather than detected, because guessing wrong is invisible:
    memory mode on Vercel signs people out on the click after login, with no
    error anywhere to explain it.
    """
    if (s.session_store or "memory").lower() == "cookie":
        from .statelessauth import CookieIdentity
        return CookieIdentity(s.supabase_url, s.supabase_anon_key,
                              s.session_ttl_seconds, s.session_secret)
    return Identity(s.supabase_url, s.supabase_anon_key, s.session_ttl_seconds)


def build_state(settings: Settings | None = None) -> State:
    s = settings or get_settings()
    return State(
        settings=s,
        identity=_identity(s) if s.auth_enabled else None,
        db=Postgrest(s.supabase_url, s.supabase_anon_key) if s.auth_enabled else None,
        scope=ScopeTokens(s.scope_secret),
    )


def state_of(request: Request) -> State:
    return request.app.state.magna


StateDep = Annotated[State, Depends(state_of)]


async def optional_caller(
    request: Request,
    st: StateDep,
    mv_session: Annotated[str | None, Cookie(alias=COOKIE)] = None,
) -> Caller | None:
    """The signed-in caller, or None. For routes that answer either way.

    Two ways in, in order of authority: this process's own session cookie, then
    an identity relayed from the harness over loopback. The second exists
    because a plugin host half runs inside the harness and calls back here for
    app data — it holds a caller it was handed, and has no cookie of its own.
    """
    if st.identity is not None:
        s = st.identity.get(mv_session)
        if s is not None:
            return await st.identity.caller_of(s)
    return forwarded_caller(request.client.host if request.client else None, request.headers)


async def require_caller(
    caller: Annotated[Caller | None, Depends(optional_caller)],
) -> Caller:
    if caller is None:
        raise HTTPException(401, "not signed in")
    # A guest is present but holds nothing to read WITH. 403 rather than 401 on
    # purpose: 401 means "sign in and try again", which the desktop acts on by
    # showing the login form — and a guest who deliberately chose not to sign in
    # would be bounced back to it on every save, forever. 403 says the mode is
    # the answer, not the credential.
    if caller.guest:
        raise HTTPException(
            403,
            "Guest mode: this deployment is open without an account, but workspace "
            "data (documents, folders, tasks) needs one. Sign out of guest mode and "
            "sign in to use it.",
        )
    return caller


async def require_workspace(
    caller: Annotated[Caller, Depends(require_caller)],
) -> Caller:
    """Signed in AND with a workspace selected.

    Kept separate from :func:`require_caller` because "no active workspace" is a
    400 a person can fix by choosing one, while "not signed in" is a 401 that
    sends them to a login form. Collapsing the two produced a desktop that
    offered to log you in again when you were already logged in.
    """
    if not caller.workspace_id:
        raise HTTPException(400, "no active workspace")
    return caller


async def session_or_bearer(
    request: Request,
    st: StateDep,
    authorization: Annotated[str | None, Header()] = None,
    mv_session: Annotated[str | None, Cookie(alias=COOKIE)] = None,
) -> Caller:
    """Two callers, two credentials, one caller object.

    The desktop presents a session cookie; another service presents the user's
    login token in an Authorization header, because a service has no cookie and
    never will. Neither is trusted for the tenant — that comes from the folder
    row itself.
    """
    from_header = bearer_caller(authorization)
    if from_header is not None:
        return from_header
    if st.identity is not None:
        s = st.identity.get(mv_session)
        if s is not None:
            caller = await st.identity.caller_of(s)
            # Same refusal as require_caller, and it has to be repeated because
            # this is a second, independent path to a Caller. A guest reaching
            # here would be minting a scope token naming a workspace it is not
            # in — the knowledge service would then trust it.
            if caller.guest:
                raise HTTPException(403, "Guest mode: sign in to use workspace data.")
            return caller
    relayed = forwarded_caller(request.client.host if request.client else None, request.headers)
    if relayed is not None:
        return relayed
    raise HTTPException(401, "not signed in")


CallerDep = Annotated[Caller, Depends(require_caller)]
WorkspaceDep = Annotated[Caller, Depends(require_workspace)]
MaybeCallerDep = Annotated[Caller | None, Depends(optional_caller)]
EitherCredentialDep = Annotated[Caller, Depends(session_or_bearer)]
