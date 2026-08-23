"""Settings, read from the environment and then from the repo's own ``.env``.

The fallback to ``.env`` is inherited deliberately from the Node backend, and
for the same reason it existed there: the documented way to start this project
is one command, and a backend that silently comes up *without* a login because
two variables were not exported is worse than one that refuses to start. Here
the fallback means ``uv run magna-backend`` works from a clean shell.

What is NOT here, on purpose: ``SUPABASE_SERVICE_ROLE_KEY``. That key bypasses
row-level security entirely (``rolbypassrls``), so a process holding it can read
every workspace on the deployment. This backend never needs it — every database
call carries the caller's own JWT — and not loading it is what makes that
guarantee checkable rather than merely intended.
"""

from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/app/config.py → backend/ → the repo root.
REPO_ROOT = Path(__file__).resolve().parents[2]

_ENV_LINE = re.compile(r"^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$")


def _read_dotenv(path: Path) -> dict[str, str]:
    """Parse the handful of ``KEY=value`` lines we care about.

    Not a full dotenv implementation and not trying to be: it reads what
    ``harness/scripts/db-up.sh`` writes, tolerates ``export`` prefixes and
    surrounding quotes, and ignores everything else rather than guessing.
    """
    out: dict[str, str] = {}
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return out
    for line in text.splitlines():
        m = _ENV_LINE.match(line)
        if not m:
            continue
        out[m.group(1)] = m.group(2).strip().strip("\"'")
    return out


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore")

    #: Where the session lives. `memory` is right for a long-running process and
    #: wrong for serverless, where each invocation may be a fresh instance and
    #: the dict a login wrote to is not the dict the next request reads.
    session_store: str = Field(default="memory", alias="MAGNA_SESSION_STORE")
    #: Signs the cookie in `cookie` mode. No default on purpose — a generated
    #: fallback would differ per instance, which invalidates every session on
    #: every cold start and looks exactly like the bug it was meant to fix.
    session_secret: str = Field(default="", alias="MAGNA_SESSION_SECRET")

    supabase_url: str = Field(default="", alias="SUPABASE_URL")
    supabase_anon_key: str = Field(default="", alias="SUPABASE_ANON_KEY")

    #: Signs scope tokens. Its own key, never the login token's — "who are you"
    #: and "what may you touch right now" are different questions, and a bug
    #: that leaks one signature must not leak both.
    scope_secret: str = Field(default="", alias="MAGNA_SCOPE_SECRET")

    #: Where the desktop is mounted. The Console resolves its siblings
    #: relatively, so this prefix and the ``/console/`` depth under it are load
    #: bearing, not cosmetic.
    mount: str = Field(default="/desktop", alias="MAGNA_MOUNT")

    #: Whether the sign-in screen offers "Continue as guest".
    #:
    #: A guest gets the desktop, the local apps and the agent, and a 403 from
    #: anything that touches workspace data — see deps.require_caller. It is on
    #: by default because a deployment people are meant to try is useless behind
    #: a form; set MAGNA_ALLOW_GUEST=0 to close it, and the route disappears
    #: rather than merely being hidden in the page.
    allow_guest: bool = Field(default=True, alias="MAGNA_ALLOW_GUEST")

    host: str = Field(default="127.0.0.1", alias="MAGNA_HOST")
    port: int = Field(default=3080, alias="MAGNA_PORT")

    #: The DeepSeek Harness, which owns the agent plane. See app/proxy.py.
    harness_url: str = Field(default="http://127.0.0.1:3081", alias="MAGNA_HARNESS_URL")

    #: The GraphRAG knowledge service (ingest + worker), reached over the
    #: private network. Empty disables the /ai/* routes — the desktop works
    #: without it. See app/routers/ai.py.
    ai_url: str = Field(default="", alias="MAGNA_AI_URL")

    #: ``Secure`` on the session cookie. Off by default because it would break
    #: plain-http local development; production must set this.
    secure_cookie: bool = Field(default=False, alias="MAGNA_SECURE_COOKIE")

    session_ttl_seconds: int = 12 * 60 * 60

    @property
    def auth_enabled(self) -> bool:
        """Single-user mode is a MODE, not a fallback that happens to work.

        A developer with no Postgres should get a working desktop; a deployment
        with Postgres should get a locked one. Everything downstream branches on
        this rather than on whether a call happened to fail.
        """
        return bool(self.supabase_url and self.supabase_anon_key)

    @property
    def scope_enabled(self) -> bool:
        # 32 bytes is the floor for an HS256 secret worth having. Below it the
        # endpoint says it is unconfigured rather than signing something weak.
        return len(self.scope_secret) >= 32

    @property
    def repo_root(self) -> Path:
        return REPO_ROOT


@lru_cache
def get_settings() -> Settings:
    """The file fills gaps; a real environment variable always wins.

    That order matters in one specific place: a deployment sets SUPABASE_URL to
    the production project while a stale local ``.env`` still names
    ``127.0.0.1:55321``. Reading the file last would point production at a
    database that is not running, and the failure would look like an outage.
    """
    import os

    values = _read_dotenv(REPO_ROOT / ".env")
    values.update(os.environ)
    known = {f.alias for f in Settings.model_fields.values() if f.alias}
    return Settings(**{k: v for k, v in values.items() if k in known})  # type: ignore[arg-type]
