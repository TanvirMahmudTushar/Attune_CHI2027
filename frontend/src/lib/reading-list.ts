import { noteKey, type SavedItem } from "./store";

/** The reading list as plain text: one paper per line with its DOI, then any note. */
export function readingListText(saved: SavedItem[], notes: Record<string, string>): string {
  const lines = saved.map((s, i) => {
    const note = notes[noteKey.item(s.id)];
    return [`${i + 1}. ${s.title}`, s.doi ? `   ${s.doi}` : null, note ? `   Note: ${note.replace(/\s+/g, " ").trim()}` : null].filter(Boolean).join("\n");
  });
  return `My CHI reading list (from Attune)\n\n${lines.join("\n\n")}\n`;
}
