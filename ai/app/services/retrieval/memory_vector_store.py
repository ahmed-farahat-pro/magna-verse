"""A throwaway, in-memory `VectorStore` for GraphRAG's `LocalSearchMixedContext`.

Local search needs a `VectorStore` to find the entities whose description
embedding is nearest the query — but our real ANN index already lives in
Postgres (`entities.description_embedding`, HNSW). Rather than stand up
`graphrag_vectors`' LanceDB backend as a per-query file-based store, this
wraps the small, already-scoped list of entity vectors one query resolved
into a brute-force cosine search: scoped by construction, and fast enough at
the sizes one folder's subtree ever produces (tens to low hundreds of
entities, not a corpus-wide index).
"""

from __future__ import annotations

from typing import Any

import numpy as np
from graphrag_vectors.filtering import FilterExpr
from graphrag_vectors.vector_store import VectorStore, VectorStoreDocument, VectorStoreSearchResult


class InMemoryVectorStore(VectorStore):
    def __init__(self, documents: list[VectorStoreDocument] | None = None, **kwargs: Any) -> None:
        super().__init__(**kwargs)
        self._by_id: dict[str, VectorStoreDocument] = {}
        self._ids: list[str] = []
        self._matrix = np.zeros((0, 0))
        if documents:
            self.load_documents(documents)

    def connect(self) -> None:
        pass

    def create_index(self) -> None:
        pass

    def load_documents(self, documents: list[VectorStoreDocument]) -> None:
        for doc in documents:
            if doc.vector is not None:
                self._by_id[str(doc.id)] = doc
        self._ids = list(self._by_id.keys())
        self._matrix = (
            np.array([self._by_id[i].vector for i in self._ids], dtype=float)
            if self._ids
            else np.zeros((0, 0))
        )

    def similarity_search_by_vector(
        self,
        query_embedding: list[float],
        k: int = 10,
        select: list[str] | None = None,
        filters: FilterExpr | None = None,
        include_vectors: bool = True,
    ) -> list[VectorStoreSearchResult]:
        if not self._ids:
            return []
        query = np.array(query_embedding, dtype=float)
        query_norm = np.linalg.norm(query) or 1.0
        norms = np.linalg.norm(self._matrix, axis=1)
        norms[norms == 0] = 1.0
        similarities = (self._matrix @ query) / (norms * query_norm)
        top_indices = np.argsort(-similarities)[:k]
        return [
            VectorStoreSearchResult(
                document=self._by_id[self._ids[i]], score=float(similarities[i])
            )
            for i in top_indices
        ]

    def search_by_id(
        self, id: str, select: list[str] | None = None, include_vectors: bool = True
    ) -> VectorStoreDocument:
        return self._by_id.get(str(id), VectorStoreDocument(id=id, vector=None))

    def count(self) -> int:
        return len(self._ids)

    def remove(self, ids: list[str]) -> None:
        for i in ids:
            self._by_id.pop(str(i), None)
        self.load_documents(list(self._by_id.values()))

    def update(self, document: VectorStoreDocument) -> None:
        self._by_id[str(document.id)] = document
        self.load_documents(list(self._by_id.values()))
