"""The fallback path, driven by the quality gate rather than by mime type.

Images always come here. PDF pages come here individually when
`text_quality` rejects them, so a mixed native/scanned PDF costs only the
pages that need it. OCR output is re-run through the same gate — a vision
model that returns an apology instead of a transcript must fail the page,
not populate it.
"""

from __future__ import annotations

import asyncio
import io
from dataclasses import dataclass

import pypdfium2 as pdfium

from app.config import get_settings
from app.llm import OpenRouterCompletion
from app.services.ingestion.text_clean import clean_ocr_text
from app.services.ingestion.text_quality import PageQuality, assess_page

_OCR_PROMPT = (
    "Transcribe all text on this page exactly as written, preserving reading "
    "order and paragraph breaks, as plain markdown. Output only the "
    "transcription — no preamble, no commentary. If the page is blank, "
    "output nothing."
)


@dataclass(frozen=True, slots=True)
class OcrResult:
    page: int
    text: str
    quality: PageQuality


def render_pdf_page_png(raw_pdf: bytes, page_index: int, scale: float = 2.0) -> bytes:
    """`page_index` is 0-based."""
    pdf = pdfium.PdfDocument(raw_pdf)
    try:
        page = pdf[page_index]
        bitmap = page.render(scale=scale)
        pil_image = bitmap.to_pil()
        buf = io.BytesIO()
        pil_image.save(buf, format="PNG")
        return buf.getvalue()
    finally:
        pdf.close()


async def ocr_png(png_bytes: bytes, llm: OpenRouterCompletion | None = None) -> str:
    llm = llm or OpenRouterCompletion()
    reply = await llm.complete_with_image(_OCR_PROMPT, png_bytes)
    return clean_ocr_text(reply)


async def ocr_pdf_pages(
    raw_pdf: bytes, page_indices_0based: list[int], llm: OpenRouterCompletion | None = None
) -> list[OcrResult]:
    """OCRs every page in `page_indices_0based` — for a fully scanned PDF,
    that's all of them. Pages run in batches of `OCR__OCR_BATCH_SIZE`
    (all pages within a batch concurrently, batches sequentially), so a
    200-page scan never fires 200 vision calls at once."""
    settings = get_settings()
    llm = llm or OpenRouterCompletion()
    batch_size = max(1, settings.ocr.ocr_batch_size)

    async def _one(idx: int) -> OcrResult:
        png = render_pdf_page_png(raw_pdf, idx)
        text = await ocr_png(png, llm)
        quality = assess_page(text)
        return OcrResult(page=idx + 1, text=text, quality=quality)

    results: list[OcrResult] = []
    for i in range(0, len(page_indices_0based), batch_size):
        batch = page_indices_0based[i : i + batch_size]
        results.extend(await asyncio.gather(*(_one(idx) for idx in batch)))
    return results


async def ocr_image(raw_image: bytes, llm: OpenRouterCompletion | None = None) -> OcrResult:
    from PIL import Image

    llm = llm or OpenRouterCompletion()
    # Normalize every input format to PNG so `complete_with_image` only ever
    # has one mime type to reason about.
    img = Image.open(io.BytesIO(raw_image)).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    text = await ocr_png(buf.getvalue(), llm)
    quality = assess_page(text)
    return OcrResult(page=1, text=text, quality=quality)
