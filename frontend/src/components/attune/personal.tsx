"use client";

import { Bookmark, BookmarkCheck, Lock, NotebookPen } from "lucide-react";
import { useId, useState } from "react";
import { Spotlight } from "@/components/attune/spotlight";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { announce } from "@/lib/announce";
import { NOTE_MAX, useStore, type SavedItem } from "@/lib/store";
import { tap } from "@/lib/haptics";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Save a paper to read later. Removing it can be undone. */
export function SaveToggle({ item, size = "sm" }: { item: Omit<SavedItem, "savedAt">; size?: "sm" | "default" }) {
  const saved = useStore((s) => s.saved.some((x) => x.id === item.id));
  const toggleSaved = useStore((s) => s.toggleSaved);
  const restoreSaved = useStore((s) => s.restoreSaved);
  return (
    <Button
      variant={saved ? "secondary" : "outline"}
      size={size}
      // The name starts with the visible words, so speech users can say what they see (WCAG 2.5.3).
      aria-label={`${saved ? "Saved" : "Save for later"}: ${item.title}`}
      onClick={() => {
        const before = useStore.getState().saved;
        tap();
        toggleSaved(item);
        if (saved) toast("Removed from your reading list.", { label: "Undo", onAction: () => restoreSaved(before) });
        else announce("Saved to your reading list.");
      }}
      className={cn(saved && "text-[color:var(--fg-sky)]")}
    >
      {saved ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />} {saved ? "Saved" : "Save for later"}
    </Button>
  );
}

/**
 * A private note on a session or paper. It saves as you type (nothing to forget to press) and
 * never leaves the device: it is not sent with plans, questions or anything else.
 */
export function NoteEditor({ noteKey, about }: { noteKey: string; about: string }) {
  const stored = useStore((s) => s.notes[noteKey] ?? "");
  const setNote = useStore((s) => s.setNote);
  const [open, setOpen] = useState(stored.length > 0);
  // Focus the field only when the person opened it, never on page load.
  const [justOpened, setJustOpened] = useState(false);
  const id = useId();

  if (!open) {
    return (
      <Button variant="ghost" size="sm" onClick={() => {
          setOpen(true);
          setJustOpened(true);
        }} aria-label={`Add a note: ${about}`}>
        <NotebookPen aria-hidden /> Add a note
      </Button>
    );
  }

  const left = NOTE_MAX - stored.length;
  return (
    <Spotlight className="p-4 sm:p-5">
      <label htmlFor={id} className="flex items-center gap-2 font-medium">
        <NotebookPen aria-hidden className="size-4 text-muted-foreground" /> My note
      </label>
      <p id={`${id}-h`} className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Lock aria-hidden className="size-3" /> Only on this device. It saves as you type.
      </p>
      <Textarea
        id={id}
        aria-describedby={`${id}-h${left < 200 ? ` ${id}-c` : ""}`}
        value={stored}
        autoFocus={justOpened}
        maxLength={NOTE_MAX}
        onChange={(e) => setNote(noteKey, e.target.value)}
        placeholder="Questions to ask, people to meet, why it matters to you…"
        className="mt-3 min-h-24 bg-white/3 text-base"
      />
      {left < 200 && (
        <p id={`${id}-c`} className="mt-1.5 text-right text-xs text-muted-foreground tabular-nums">
          {left} characters left
        </p>
      )}
    </Spotlight>
  );
}
