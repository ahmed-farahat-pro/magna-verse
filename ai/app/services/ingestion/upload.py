"""Multipart intake: spool, sniff, validate, hash. No MinIO round-trip — the
bytes arrive on the request.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass

import filetype
from fastapi import HTTPException, UploadFile, status

from app.config import get_settings

_ALLOWED_MIME = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/markdown": "md",
    "text/plain": "txt",
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/tiff": "tiff",
}
_TEXT_EXTENSIONS = {".md": "md", ".txt": "txt", ".markdown": "md"}


@dataclass(frozen=True, slots=True)
class SniffedUpload:
    raw: bytes
    kind: str  # "pdf" | "docx" | "md" | "txt" | "png" | "jpg" | "webp" | "tiff"
    sha256: str
    size_bytes: int


def _sniff_kind(raw: bytes, filename: str) -> str:
    guess = filetype.guess(raw)
    if guess is not None and guess.mime in _ALLOWED_MIME:
        return _ALLOWED_MIME[guess.mime]

    # filetype has no signature for plain-text formats (md/txt) — magic bytes
    # don't exist for them, so those two fall back to the extension.
    lower = filename.lower()
    for ext, kind in _TEXT_EXTENSIONS.items():
        if lower.endswith(ext):
            return kind

    raise HTTPException(
        status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        f"unsupported or unrecognized file type for '{filename}'",
    )


async def intake(file: UploadFile) -> SniffedUpload:
    settings = get_settings()
    raw = await file.read()
    size_mb = len(raw) / (1024 * 1024)
    if size_mb > settings.upload.max_upload_mb:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"upload is {size_mb:.1f}MB, exceeds MAX_UPLOAD_MB={settings.upload.max_upload_mb}",
        )
    if not raw:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "empty file")

    kind = _sniff_kind(raw, file.filename or "upload")

    if kind == "pdf":
        # cheap page-count guard before any real parsing happens
        import io

        import pypdf

        try:
            n_pages = len(pypdf.PdfReader(io.BytesIO(raw)).pages)
        except Exception as exc:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"unreadable PDF: {exc}") from exc
        if n_pages > settings.upload.max_pdf_pages:
            raise HTTPException(
                status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                f"PDF has {n_pages} pages, exceeds MAX_PDF_PAGES={settings.upload.max_pdf_pages}",
            )

    sha256 = hashlib.sha256(raw).hexdigest()
    return SniffedUpload(raw=raw, kind=kind, sha256=sha256, size_bytes=len(raw))
