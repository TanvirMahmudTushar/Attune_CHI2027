# Attune API. Build from ./backend:  docker build -t attune-api .
# Every feature is on, including the paper explainer (ManimGL on a virtual display, ffmpeg, Piper
# voice, a small TeX). It still needs GROQ_API_KEY at run time. Without the explainer (much smaller):
#   docker build --build-arg EXTRAS=ml -t attune-api .
ARG EXTRAS="ml explainer"

FROM python:3.12-slim AS build
ARG EXTRAS
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv
# ManimPango has no Linux wheel, so it is compiled against Pango here.
RUN case " $EXTRAS " in *" explainer "*) \
      apt-get update && apt-get install -y --no-install-recommends build-essential pkg-config libpango1.0-dev \
      && rm -rf /var/lib/apt/lists/* ;; esac
WORKDIR /app

# Dependencies first, for layer caching. "ml" brings ONNX embeddings (no PyTorch).
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev $(for e in $EXTRAS; do printf -- '--extra %s ' "$e"; done) --no-install-project
COPY src ./src
RUN uv sync --locked --no-dev $(for e in $EXTRAS; do printf -- '--extra %s ' "$e"; done)

# The embedding model and the narrator's voice ship in the image, so a container never downloads
# them at start-up: on Azure, a download that hung after a restart left the API without a programme.
ARG EMBED_MODEL=snowflake/snowflake-arctic-embed-xs
ARG VOICE=en_US-lessac-medium
RUN mkdir -p models voices \
 && case " $EXTRAS " in *" ml "*) .venv/bin/python -c \
      "import sys; from fastembed import TextEmbedding; TextEmbedding(sys.argv[1], cache_dir='models')" "$EMBED_MODEL" ;; esac \
 && case " $EXTRAS " in *" explainer "*) .venv/bin/python -m piper.download_voices "$VOICE" --download-dir voices ;; esac \
 && chmod -R a+rX models voices

FROM python:3.12-slim
ARG EXTRAS
ARG EMBED_MODEL=snowflake/snowflake-arctic-embed-xs
ARG VOICE=en_US-lessac-medium
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ATTUNE_EMBED_MODEL=$EMBED_MODEL \
    ATTUNE_EMBED_MODEL_DIR=/app/models \
    ATTUNE_EXPLAINER_VOICE=$VOICE \
    ATTUNE_VOICE_DIR=/app/voices \
    HF_HUB_OFFLINE=1
# The explainer's tools: ffmpeg, an X server without a screen and software OpenGL for ManimGL,
# Pango for on-screen text, and just enough TeX for equations (see render.py).
RUN case " $EXTRAS " in *" explainer "*) \
      apt-get update && apt-get install -y --no-install-recommends \
        ffmpeg xvfb xauth libgl1 libegl1 libgl1-mesa-dri libpango-1.0-0 libpangocairo-1.0-0 libcairo2 \
        fonts-dejavu-core texlive-latex-base texlive-latex-recommended dvisvgm \
      && rm -rf /var/lib/apt/lists/* ;; esac
WORKDIR /app
COPY --from=build /app /app

# Run as an unprivileged user; the feed, embedding and voice caches live on a volume. Its home is
# there too: Hugging Face (the embedding model) and Matplotlib write below $HOME, and /app is read-only
# to this user, so with home in /app the model download failed and search fell back to lexical.
RUN useradd --system --uid 10001 --home-dir /data attune && mkdir -p /data && chown attune /data
USER attune
ENV HOME=/data \
    PATH="/app/.venv/bin:$PATH" \
    ATTUNE_CACHE_DIR=/data \
    ATTUNE_ENABLE_DOCS=false \
    ATTUNE_EXPLAINER_RENDER_PREFIX='["xvfb-run", "-a", "-s", "-screen 0 1920x1080x24"]' \
    PORT=8000
VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=120s \
  CMD python -c "import os,urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"8000\")}/health', timeout=4)"

CMD ["sh", "-c", "exec attune serve --host 0.0.0.0 --port ${PORT} --behind-proxy"]
