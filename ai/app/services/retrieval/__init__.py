"""Query service — Phase 3. `basic.py` (pgvector + FTS, RRF-fused) is
deliberately ours; `local.py`/`global_.py` drive GraphRAG's own `LocalSearch`/
`GlobalSearch` engines over Postgres-scoped DataFrames, the same pattern
Phase 2's graph build uses for extraction/clustering/reporting.
"""
