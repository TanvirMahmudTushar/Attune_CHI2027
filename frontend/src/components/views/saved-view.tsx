"use client";

import { Bookmark, Copy, Download, ExternalLink, NotebookPen, Trash2 } from "lucide-react";
import Link from "next/link";
import { BackLink, PageHeader, Section } from "@/components/pace/page";
import { Spotlight } from "@/components/pace/spotlight";
import { Empty } from "@/components/pace/states";
import { Button } from "@/components/ui/button";
import { useUnit } from "@/lib/api/queries";
import { plural } from "@/lib/labels";
import { noteKey, useStore, type SavedItem } from "@/lib/store";
import { toast } from "@/lib/toast";

/** The reading list as plain text: one paper per line with its DOI, then any note. */
export function readingListText(saved: SavedItem[], notes: Record<string, string>): string {
  const lines = saved.map((s, i) => {
    const note = notes[noteKey.item(s.id)];
    return [`${i + 1}. ${s.title}`, s.doi ? `   ${s.doi}` : null, note ? `   Note: ${note.replace(/\s+/g, " ").trim()}` : null].filter(Boolean).join("\n");
  });
  return `My CHI reading list (from Pace)\n\n${lines.join("\n\n")}\n`;
}

function SavedRow({ item }: { item: SavedItem }) {
  const note = useStore((s) => s.notes[noteKey.item(item.id)]);
  const toggleSaved = useStore((s) => s.toggleSaved);
  const restoreSaved = useStore((s) => s.restoreSaved);
  return (
    <Spotlight className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:p-5">
      <div className="min-w-0 flex-1">
        <h3 className="font-medium leading-snug">
          <Link href={`/paper/${item.id}`} className="hover:underline">
            {item.title}
          </Link>
        </h3>
        {note && (
          <p className="mt-2 line-clamp-3 flex gap-2 text-sm text-muted-foreground">
            <NotebookPen aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span>
              <span className="sr-only">Your note: </span>
              {note}
            </span>
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-2">
        {item.doi && (
          <Button asChild variant="outline" size="sm">
            <a href={item.doi} target="_blank" rel="noreferrer noopener">
              <ExternalLink aria-hidden /> Read<span className="sr-only"> {item.title} (opens the ACM Digital Library in a new tab)</span>
            </a>
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Remove from reading list: ${item.title}`}
          onClick={() => {
            const before = useStore.getState().saved;
            toggleSaved(item);
            toast("Removed from your reading list.", { label: "Undo", onAction: () => restoreSaved(before) });
          }}
        >
          <Trash2 aria-hidden /> Remove
        </Button>
      </div>
    </Spotlight>
  );
}

function SessionNote({ uid, text }: { uid: string; text: string }) {
  const { data } = useUnit(uid);
  return (
    <Spotlight className="p-4 sm:p-5">
      <h3 className="font-medium">
        <Link href={`/session/${uid}`} className="hover:underline">
          {data?.title ?? "Session"}
        </Link>
      </h3>
      {data && <p className="mt-0.5 text-xs text-muted-foreground">{data.time_label}</p>}
      <p className="mt-2 text-sm whitespace-pre-line text-muted-foreground">{text}</p>
    </Spotlight>
  );
}

export function SavedView() {
  const saved = useStore((s) => s.saved);
  const notes = useStore((s) => s.notes);
  const sessionNotes = Object.entries(notes).filter(([k]) => !k.startsWith("i:"));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(readingListText(saved, notes));
      toast("Reading list copied.");
    } catch {
      toast("Could not copy. Try Download instead.");
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([readingListText(saved, notes)], { type: "text/plain;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "chi-reading-list.txt" });
    a.click();
    URL.revokeObjectURL(url);
    toast("Reading list downloaded.");
  };

  return (
    <>
      <PageHeader
        title="Reading list"
        eyebrow="Saved for later"
        lead="Papers you want to read, and your private notes. Everything here stays on this device."
        back={<BackLink href="/explore">Explore</BackLink>}
        actions={
          saved.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void copy()}>
                <Copy aria-hidden /> Copy list
              </Button>
              <Button variant="outline" onClick={download}>
                <Download aria-hidden /> Download
              </Button>
            </div>
          )
        }
      />

      <Section title="Papers" id="papers" count={saved.length}>
        {saved.length === 0 ? (
          <Empty title="Nothing saved yet" icon={<Bookmark aria-hidden />}>
            On any paper, press <strong>Save for later</strong>. It will wait here, even offline.{" "}
            <Link href="/explore" className="underline underline-offset-4">
              Explore the programme
            </Link>
            .
          </Empty>
        ) : (
          <ul className="grid gap-3">
            {saved.map((s) => (
              <li key={s.id}>
                <SavedRow item={s} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {sessionNotes.length > 0 && (
        <Section title="Notes on sessions" id="notes" description={`${plural(sessionNotes.length, "note")}, only on this device.`}>
          <ul className="grid gap-3 md:grid-cols-2">
            {sessionNotes.map(([uid, text]) => (
              <li key={uid}>
                <SessionNote uid={uid} text={text} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
