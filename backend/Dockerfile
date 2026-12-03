# Attune API: stateless FastAPI service. Build from ./backend:  docker build -t attune-api .
FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv
WORKDIR /app

# Dependencies first, for layer caching. "ml" brings ONNX embeddings (no PyTorch).
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev --extra ml --no-install-project

COPY src ./src
RUN uv sync --locked --no-dev --extra ml

# Run as an unprivileged user; the feed and embedding cache live on a volume.
RUN useradd --system --uid 10001 --home /app attune && mkdir -p /data && chown attune /data
USER attune
ENV PATH="/app/.venv/bin:$PATH" \
    ATTUNE_CACHE_DIR=/data \
    ATTUNE_ENABLE_DOCS=false \
    PORT=8000
VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=120s \
  CMD python -c "import os,urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"8000\")}/health', timeout=4)"

CMD ["sh", "-c", "exec attune serve --host 0.0.0.0 --port ${PORT} --behind-proxy"]
