"""``uv run magna-backend`` — start the server without remembering uvicorn flags."""

from __future__ import annotations


def main() -> None:
    import uvicorn

    from .config import get_settings

    s = get_settings()
    uvicorn.run("app.main:app", host=s.host, port=s.port, reload=False, log_level="info")


if __name__ == "__main__":
    main()
