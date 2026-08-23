"""Dev entry point for the graph worker: `PYTHONPATH=. uv run python
scripts/worker.py`. Same drain loop as `app/worker.py`, just runnable without
a package install (`[tool.uv] package = false`).
"""

from __future__ import annotations

import asyncio
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.worker import run_forever  # noqa: E402

if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run_forever())
