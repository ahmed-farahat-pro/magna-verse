"""
File → text.

Two routes, chosen by what the file is, exactly as the plan argues:

  MarkItDown   born-digital Office files. The text is already in the XML, and
               running a layout model over it to learn what the file already
               states is seconds and GPU spent for nothing.
  Docling      PDFs, scans, anything with tables. Reading-order recovery and
               OCR are required here and only one of the two has them.

Both are optional installs. The service runs without either — plain text and
Markdown still index, and anything else reports honestly that it cannot be read
rather than indexing an empty document, which is indistinguishable from a
document with nothing relevant in it.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path

PLAIN = {".txt", ".md", ".markdown", ".rst", ".csv", ".log", ".json", ".yaml", ".yml"}
CODE = {".py", ".js", ".ts", ".tsx", ".jsx", ".java", ".go", ".rs", ".c", ".h",
        ".cpp", ".sql", ".sh", ".html", ".css", ".xml"}
OFFICE = {".docx", ".pptx", ".xlsx", ".doc", ".ppt", ".xls"}
HEAVY = {".pdf", ".png", ".jpg", ".jpeg", ".tiff", ".tif", ".bmp", ".webp"}

#: Below this, a parse is treated as failed rather than as an empty document.
#: An empty result from a PDF almost always means "this was a scan and nothing
#: could read it", and indexing that as a document with no content makes it
#: permanently invisible with no error anywhere.
MIN_CHARS_PER_PAGE = 40


@dataclass
class Parsed:
    text: str
    engine: str
    pages: int | None = None
    note: str | None = None
    #: Declared by the document itself, via front matter. See split_front_matter.
    meta: dict | None = None


def split_front_matter(text: str) -> tuple[dict, str]:
    """
    Pull a leading `---` YAML block off a document.

    The authoring path for metadata, and deliberately the document's own words
    rather than a separate database entry: a specification that has been
    superseded should say so in the file, so the fact travels with it through a
    copy, a git history and an email attachment.

    Returns ({}, text) unchanged when there is no front matter, when it is not
    a mapping, or when it does not parse — a malformed header must not cost the
    document its content.
    """
    if not text.startswith("---"):
        return {}, text
    end = text.find("\n---", 3)
    if end == -1:
        return {}, text
    block, rest = text[3:end], text[end + 4:]
    try:
        import yaml
        got = yaml.safe_load(block)
    except Exception:  # noqa: BLE001
        return {}, text
    if not isinstance(got, dict):
        return {}, text
    return {str(k): v for k, v in got.items()}, rest.lstrip("\n")


def file_hash(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _markitdown(path: Path) -> Parsed | None:
    try:
        from markitdown import MarkItDown  # type: ignore
    except Exception:
        return None
    try:
        res = MarkItDown().convert(str(path))
        return Parsed(text=res.text_content or "", engine="markitdown")
    except Exception as e:  # noqa: BLE001
        return Parsed(text="", engine="markitdown", note=f"failed: {e}")


def _docling(path: Path) -> Parsed | None:
    try:
        from docling.document_converter import DocumentConverter  # type: ignore
    except Exception:
        return None
    try:
        res = DocumentConverter().convert(str(path))
        doc = res.document
        pages = len(getattr(doc, "pages", []) or []) or None
        return Parsed(text=doc.export_to_markdown() or "", engine="docling", pages=pages)
    except Exception as e:  # noqa: BLE001
        return Parsed(text="", engine="docling", note=f"failed: {e}")


def parse(path: Path) -> Parsed:
    ext = path.suffix.lower()

    if ext in PLAIN or ext in CODE:
        raw = path.read_text(errors="replace")
        meta, body = split_front_matter(raw)
        return Parsed(text=body, engine="plain", meta=meta or None)

    if ext in OFFICE:
        got = _markitdown(path)
        if got and got.text.strip():
            return got
        # Fall through: an Office file MarkItDown could not read is worth one
        # attempt with the heavier parser before giving up.
        got2 = _docling(path)
        if got2 and got2.text.strip():
            return got2
        return Parsed(
            text="", engine="none",
            note="install markitdown or docling to index Office documents "
                 "(pip install 'magna-brain[parse]')",
        )

    if ext in HEAVY:
        got = _docling(path)
        if got and got.text.strip():
            pages = got.pages or 1
            if len(got.text.strip()) < MIN_CHARS_PER_PAGE * pages:
                # Almost certainly a scan whose OCR engine is not configured.
                got.note = (
                    "parsed but nearly empty — this is usually a scan with no OCR "
                    "engine available. Configure Tesseract or RapidOCR in Docling."
                )
            return got
        return Parsed(
            text="", engine="none",
            note="install docling to index PDFs and scans "
                 "(pip install 'magna-brain[parse]')",
        )

    # Unknown extension: try reading it as text, and admit it if that fails.
    try:
        text = path.read_text(errors="strict")
        return Parsed(text=text, engine="plain", note=f"unknown extension {ext}, read as text")
    except Exception:
        return Parsed(text="", engine="none", note=f"cannot read {ext} files")


def engines() -> dict:
    """
    What is actually installed, and whether its models are already on disk.

    The model cache matters more than it looks. Docling's layout and OCR models
    are NOT shipped in the wheel — the first parse downloads roughly half a
    gigabyte from HuggingFace. That is a one-time setup egress, not per document,
    but on a deployment whose whole claim is that nothing leaves the machine it
    is the difference between a true statement and a footnote. Reported here so
    it is visible before someone discovers it in a firewall log.
    """
    def has(mod: str) -> bool:
        try:
            __import__(mod)
            return True
        except Exception:
            return False

    md, dl = has("markitdown"), has("docling")

    hf = Path.home() / ".cache" / "huggingface"
    cached = hf.exists() and any(hf.rglob("*.safetensors")) or False
    try:
        size_mb = round(sum(f.stat().st_size for f in hf.rglob("*") if f.is_file()) / 1e6)
    except Exception:
        size_mb = None

    notes = []
    if not (md and dl):
        notes.append(
            "PDFs and Office files will not index until these are installed: "
            + " ".join(n for n, ok in (("markitdown", md), ("docling", dl)) if not ok)
            + " — run: uv sync --extra parse"
        )
    if dl and not cached:
        notes.append(
            "Docling's layout and OCR models are not cached yet. The FIRST parse "
            "downloads roughly 500 MB from HuggingFace. Pre-seed "
            "~/.cache/huggingface for an air-gapped install."
        )

    return {
        "markitdown": md,
        "docling": dl,
        "modelsCached": bool(cached),
        "modelCacheMb": size_mb,
        "note": " ".join(notes) or None,
    }
