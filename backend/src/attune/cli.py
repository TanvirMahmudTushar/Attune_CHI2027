"""Command line: ``attune serve`` · ``attune build`` · ``attune fetch``."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path


def _serve(args: argparse.Namespace) -> None:
    import uvicorn

    from attune.cpus import fit_to_cpu_quota
    from attune.logging import configure_logging

    configure_logging()
    fit_to_cpu_quota()  # before any thread pool starts; the explainer's renders inherit it

    uvicorn.run("attune.main:app", host=args.host, port=args.port, reload=args.reload,
                access_log=False, proxy_headers=True, forwarded_allow_ips="*" if args.behind_proxy else None)


def _build(args: argparse.Namespace) -> None:
    """Build a snapshot from the cached feed and print a data-quality + intelligence report."""
    from attune.config import Settings
    from attune.feed.client import FeedClient
    from attune.intelligence.embedder import EmbeddingCache, LexicalEmbedder, create_embedder
    from attune.logging import configure_logging
    from attune.snapshot import build_snapshot

    configure_logging()
    settings = Settings(edition=args.edition, embedder=args.embedder)
    cached = FeedClient(settings.feed_base_url, settings.edition, settings.feeds_dir).load_cached()
    if not cached:
        sys.exit(f"No cached feed for {settings.edition}. Run: attune fetch --edition {settings.edition}")
    raw, version = cached
    emb = create_embedder(settings.embedder, settings.embed_model, settings.models_dir)
    cache = None if isinstance(emb, LexicalEmbedder) else EmbeddingCache(settings.embeddings_dir, emb.name)
    snap = build_snapshot(raw, version, emb, cache, source="cache")
    if args.save:
        from attune.snapshot import save_snapshot

        save_snapshot(snap, Path(args.save))
    report = {
        "edition": version.edition, "revision": version.revision, "stats": snap.stats,
        "quality": snap.programme.quality, "days": snap.programme.days,
        "topics": [f"{t.label} ({len(t.item_ids)})" for t in sorted(snap.topics, key=lambda t: -len(t.item_ids))],
    }
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False))


def _fetch(args: argparse.Namespace) -> None:
    from attune.config import Settings
    from attune.feed.client import FeedClient

    settings = Settings(edition=args.edition)

    async def run() -> None:
        client = FeedClient(settings.feed_base_url, settings.edition, settings.feeds_dir)
        try:
            version = await client.fetch_version()
            await client.fetch_programme(version)
            print(f"Fetched {version.edition} revision {version.revision} → {settings.feeds_dir}")
        finally:
            await client.aclose()

    asyncio.run(run())


def main() -> None:
    parser = argparse.ArgumentParser(prog="attune", description="Attune API — CHI, tuned to you")
    sub = parser.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("serve", help="run the API server")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8000)
    p.add_argument("--reload", action="store_true")
    p.add_argument("--behind-proxy", action="store_true", help="trust X-Forwarded-For (for rate limiting)")
    p.set_defaults(func=_serve)
    b = sub.add_parser("build", help="build a snapshot from the cached feed and print a report")
    b.add_argument("--edition", default="chi2026")
    b.add_argument("--embedder", default="auto", choices=["auto", "fastembed", "lexical"])
    b.add_argument("--save", metavar="PATH", help="also save the snapshot, for ATTUNE_SNAPSHOT_FILE")
    b.set_defaults(func=_build)
    f = sub.add_parser("fetch", help="download the latest feed into the local cache")
    f.add_argument("--edition", default="chi2026")
    f.set_defaults(func=_fetch)
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
