import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LINES, TOUR, lineHash } from "@/lib/atti/lines";

const ROOT = path.resolve(__dirname, "../..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(name) ? [readFileSync(p, "utf8")] : [];
  });
}

describe("Atti's script", () => {
  it("hashes text the same way as scripts/atti-voice.py", () => {
    // Value computed by line_hash() in scripts/atti-voice.py.
    expect(lineHash("Hi, I'm Atti!")).toBe("00328eac");
    expect(lineHash("")).toBe("811c9dc5");
    expect(lineHash("café")).not.toBe(lineHash("cafe"));
  });

  it("has unique ids and speakable text", () => {
    const ids = LINES.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of LINES) {
      expect(l.text.length, l.id).toBeGreaterThan(10);
      expect(l.text.length, `${l.id} is long for one breath`).toBeLessThan(220);
    }
  });

  it("points only at features that exist in the app", () => {
    // The components only: lines.ts itself names every target.
    const code = sources(path.join(ROOT, "src/components")).join("\n");
    for (const step of TOUR) {
      for (const selector of step.target?.split(",") ?? []) {
        const name = selector.match(/data-tour="([^"]+)"/)?.[1];
        if (name) expect(code, `${step.id}: nothing has data-tour="${name}"`).toMatch(new RegExp(`data-tour=[^>\\n]{0,40}["']${name}["']`));
      }
      if (step.route) expect(existsSync(path.join(ROOT, "src/app", step.route, "page.tsx")), step.route).toBe(true);
    }
  });

  it("ships only recordings that match the current text", () => {
    const dir = path.join(ROOT, "public/atti/voice");
    const manifest = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8")) as Record<string, { file: string; hash: string }>;
    for (const [id, entry] of Object.entries(manifest)) {
      const line = LINES.find((l) => l.id === id);
      expect(line, `recording for a line that no longer exists: ${id}`).toBeDefined();
      expect(entry.hash, `${id} was recorded from different text: run scripts/atti-voice.py`).toBe(lineHash(line!.text));
      expect(existsSync(path.join(dir, entry.file)), entry.file).toBe(true);
    }
  });
});
