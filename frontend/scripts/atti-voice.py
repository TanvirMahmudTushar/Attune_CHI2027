"""Record Atti's scripted lines in Atti's own voice.

Reads every line from src/lib/atti/lines.ts, speaks it with Kokoro (an open text-to-speech model,
Apache-2.0) on this machine, gives it Atti's small-robot brightness with ffmpeg, and writes MP3s
plus a manifest to public/atti/voice. Each file is named by a hash of its text, and the app only
plays a recording whose hash matches the current text, so an edited line can never play stale
audio. Lines that are already recorded are skipped.

Setup, once (outside the repo):
    python -m venv .venv-voice && .venv-voice/Scripts/pip install kokoro-onnx soundfile
    download kokoro-v1.0.onnx and voices-v1.0.bin from
    https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0

Run from frontend/:
    .venv-voice/Scripts/python scripts/atti-voice.py --models path/to/model-dir
Needs Node (to read lines.ts) and ffmpeg on PATH.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "atti" / "voice"


def line_hash(text: str) -> str:
    """FNV-1a (32-bit) of the UTF-8 text; must match lineHash() in lines.ts."""
    h = 0x811C9DC5
    for b in text.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


def read_lines() -> list[dict[str, str]]:
    script = "import('./src/lib/atti/lines.ts').then(m => console.log(JSON.stringify(m.LINES)))"
    out = subprocess.run(
        ["node", "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", script],
        cwd=ROOT, check=True, capture_output=True, text=True,
    ).stdout
    return json.loads(out)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--models", type=Path, required=True, help="folder with kokoro-v1.0.onnx and voices-v1.0.bin")
    ap.add_argument("--voice", default="af_heart", help="Kokoro voice (default: af_heart)")
    ap.add_argument("--speed", type=float, default=1.0)
    ap.add_argument("--pitch", type=float, default=1.06, help="pitch factor for Atti's brightness (1 = none)")
    ap.add_argument("--force", action="store_true", help="record every line again")
    args = ap.parse_args()

    import soundfile as sf
    from kokoro_onnx import Kokoro

    lines = read_lines()
    OUT.mkdir(parents=True, exist_ok=True)
    manifest_path = OUT / "manifest.json"
    manifest: dict[str, dict[str, str]] = {}
    if manifest_path.exists() and not args.force:
        manifest = json.loads(manifest_path.read_text("utf-8") or "{}")

    kokoro = Kokoro(str(args.models / "kokoro-v1.0.onnx"), str(args.models / "voices-v1.0.bin"))
    keep: set[str] = set()
    for line in lines:
        lid, text = line["id"], line["text"]
        h = line_hash(text)
        name = f"{lid}-{h}.mp3"
        keep.add(name)
        if not args.force and manifest.get(lid, {}).get("hash") == h and (OUT / name).exists():
            print(f"  ok    {lid}")
            continue
        samples, rate = kokoro.create(text, voice=args.voice, speed=args.speed, lang="en-us")
        with tempfile.TemporaryDirectory() as tmp:
            wav = Path(tmp) / "line.wav"
            sf.write(wav, samples, rate)
            p = args.pitch
            # Brighter, slightly smaller-sounding voice: raise pitch, keep the tempo, even the level.
            filters = f"asetrate={rate}*{p},aresample={rate},atempo={1 / p:.5f},highpass=f=80,loudnorm=I=-17:TP=-1.5:LRA=7"
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-af", filters, "-ac", "1", "-b:a", "64k", str(OUT / name)],
                check=True,
            )
        manifest[lid] = {"file": name, "hash": h}
        print(f"  made  {lid}")

    ids = {line["id"] for line in lines}
    manifest = {k: v for k, v in manifest.items() if k in ids}
    for f in OUT.glob("*.mp3"):
        if f.name not in keep:
            f.unlink()
    manifest_path.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", "utf-8")
    print(f"{len(manifest)} lines in {manifest_path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
