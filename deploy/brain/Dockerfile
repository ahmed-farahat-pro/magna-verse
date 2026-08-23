# The Brain service.
#
# Two loops run in here — the ingest worker and the Company Knowledge scanner —
# so it needs a process that stays up. It can also be driven from outside with
# BRAIN_BACKGROUND_WORKERS=false and a schedule hitting POST /worker/tick, which
# is the shape to use if you later move it somewhere that cannot hold a loop.
FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential libpq5 ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /srv
COPY services/brain/pyproject.toml ./
# Deliberately WITHOUT the `parse` extra. Docling pulls layout and OCR models
# — roughly a gigabyte from HuggingFace on first use — and on a small instance
# that is the difference between a container that starts and one that is killed
# for memory. Add it when PDFs actually need indexing, on a box sized for it.
RUN pip install --no-cache-dir \
      "fastapi>=0.115" "uvicorn[standard]>=0.32" "httpx>=0.27" \
      "pydantic>=2.9" "pydantic-settings>=2.6" "psycopg[binary,pool]>=3.2" \
      "pyyaml>=6"

COPY services/brain/app/ ./app/

ENV BRAIN_HOST=0.0.0.0
ENV PORT=3090
EXPOSE 3090
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
