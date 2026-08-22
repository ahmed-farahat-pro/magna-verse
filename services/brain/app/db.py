"""
One connection pool, opened at startup.

`psycopg_pool` rather than a connection per request: embedding a document holds
a connection for seconds while it writes chunks, and opening a fresh connection
per chunk would spend more time on TLS handshakes than on work.
"""

from __future__ import annotations

import contextlib
from pathlib import Path
from typing import Any, Iterator

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .config import settings

_pool: ConnectionPool | None = None


def open_pool() -> ConnectionPool:
    global _pool
    if _pool is None:
        _pool = ConnectionPool(
            settings.require_db(),
            min_size=1,
            max_size=8,
            kwargs={"row_factory": dict_row},
            open=True,
        )
    return _pool


def close_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextlib.contextmanager
def conn() -> Iterator[Any]:
    with open_pool().connection() as c:
        yield c


def q(sql: str, params: tuple | dict | None = None) -> list[dict]:
    """Read. Returns rows as dicts."""
    with conn() as c, c.cursor() as k:
        k.execute(sql, params)
        return k.fetchall() if k.description else []


def q1(sql: str, params: tuple | dict | None = None) -> dict | None:
    rows = q(sql, params)
    return rows[0] if rows else None


def x(sql: str, params: tuple | dict | None = None) -> int:
    """Write. Returns the affected row count."""
    with conn() as c, c.cursor() as k:
        k.execute(sql, params)
        return k.rowcount


def migrate() -> None:
    """
    Apply schema.sql. Idempotent by construction — every statement in it is
    CREATE ... IF NOT EXISTS — so it runs on every start and a fresh database
    and an existing one end up identical.
    """
    sql = (Path(__file__).parent / "schema.sql").read_text()
    with conn() as c, c.cursor() as k:
        k.execute(sql)
        c.commit()


def vec(values: list[float]) -> str:
    """
    pgvector's text input format.

    Passed as a string rather than a list because psycopg would otherwise adapt
    a Python list to a Postgres array, which `vector` will not accept — and the
    error that produces names the column, not the cause.
    """
    return "[" + ",".join(f"{v:.7g}" for v in values) + "]"
