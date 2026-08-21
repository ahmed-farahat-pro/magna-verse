-- ---------------------------------------------------------------------------
-- Indexes for the knowledge schema.
--
-- Separate from the table migration for one reason: the vector index should be
-- built after rows exist, not before. An HNSW index built on an empty table is
-- rebuilt row by row as the corpus lands, which is the slowest possible order.
-- The statement is at the bottom, commented, with the settings it needs.
--
-- Every index leads with workspace_id. That is not a style preference — it is
-- what lets the tenant filter become an Index Cond instead of a Filter applied
-- after the rows have already been read off disk.
-- ---------------------------------------------------------------------------

-- ---- documents --------------------------------------------------------------
create index documents_ws_collection on rag.documents (workspace_id, collection_id, created_at desc);

-- Partial: `ready` is the overwhelming majority and never needs this index.
-- The Library screen's status filter only ever asks about the minority.
create index documents_ws_status on rag.documents (workspace_id, status)
  where status <> 'ready';

create index documents_ws_review on rag.documents (workspace_id, review_status)
  where review_status = 'pending';

-- ---- chunks -----------------------------------------------------------------
-- Neighbour expansion: widening a hit into a readable passage is a lookup by
-- (document, ord), and the pair is unique by construction.
create unique index chunks_ws_doc_ord on rag.chunks (workspace_id, document_id, ord);

-- Standalone, and NOT redundant with the composite above.
--
-- HNSW accepts no qualifiers, so a filtered vector search is always: the index
-- yields ef_search globally-nearest rows, the tenant filter deletes other
-- people's, and fewer than LIMIT come back. That is not an error — it looks
-- exactly like "nothing relevant found".
--
-- This index gives the planner an alternative: for a workspace small enough,
-- bitmap-scan the tenant's chunks and sort them exactly. Slower per row,
-- but 100% recall, and usually faster overall below a few hundred thousand.
create index chunks_ws on rag.chunks (workspace_id);

-- The lexical half of hybrid search. btree_gin is what lets workspace_id sit
-- inside a GIN index alongside the tsvector; without it the index matches every
-- tenant's rows for the search terms and discards the wrong ones afterwards.
create extension if not exists btree_gin;
create index chunks_ws_tsv on rag.chunks using gin (workspace_id, tsv);

-- ---- entities and graph -----------------------------------------------------
create index entities_ws_label     on rag.entities (workspace_id, canonical);
create index mentions_ws_entity    on rag.entity_mentions (workspace_id, entity_id);
create index mentions_ws_document  on rag.entity_mentions (workspace_id, document_id);
create index mentions_ws_chunk     on rag.entity_mentions (workspace_id, chunk_id);
create index doc_links_ws_src      on rag.doc_links (workspace_id, src_id, weight desc);

-- ---- the queue --------------------------------------------------------------
-- The drain query is "oldest unfinished job", so the index is partial: finished
-- jobs are most of the table and are never claimed again.
create index jobs_pending on rag.jobs (created_at)
  where stage not in ('ready', 'failed');
create index jobs_ws_document on rag.jobs (workspace_id, document_id);

-- ---------------------------------------------------------------------------
-- The vector index. Deliberately NOT created here.
--
-- Run it once the first real corpus has landed:
--
--   set maintenance_work_mem = '2GB';
--   create index concurrently chunks_embedding_hnsw
--     on rag.chunks using hnsw (embedding vector_cosine_ops)
--     with (m = 16, ef_construction = 64);
--
-- `maintenance_work_mem` matters more than it looks. The default on this
-- instance is 64MB; at 1536 dimensions a vector is roughly 6 kB, so a hundred
-- thousand chunks want well over half a gigabyte resident. Below that the build
-- spills to disk and takes hours instead of minutes.
--
-- And at query time, per search transaction:
--
--   set local hnsw.ef_search = 200;
--   set local hnsw.iterative_scan = 'relaxed_order';
--
-- The second is the supported answer to the filtered-KNN shortfall described
-- above: it keeps widening the search until LIMIT rows survive the filter,
-- instead of returning whatever is left of the first forty.
-- ---------------------------------------------------------------------------
