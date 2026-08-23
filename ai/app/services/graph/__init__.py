"""Phase 2 — graph build. Every extraction/clustering/report step here calls
GraphRAG's own operations (`pip install graphrag`) directly; nothing in this
package reimplements the algorithms, only the Postgres <-> DataFrame hand-off
and the folder-scoped aggregation around them.
"""
