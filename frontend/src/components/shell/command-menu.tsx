"use client";

import { Accessibility, BatteryMedium, Bot, Bookmark, Clapperboard, Database, Keyboard, FileText, Heart, Leaf, Settings, Sparkles, Type, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { useAssistantStatus, useConferenceNow, useSearch } from "@/lib/api/queries";
import { FORMAT_HUE, FORMAT_ICON, hueStyle } from "@/lib/format";
import { useDebounced, useDefaultDay, useTimeFormat } from "@/lib/hooks";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toast";
import { startTour } from "@/components/atti/tour";
import { setCommandMenuOpen, useCommandMenuOpen } from "./command-state";
import { NAV } from "./nav";
import { setShortcutsOpen } from "./shortcuts";

const PAGES = [
  ...NAV.map((n) => ({ href: n.href, label: n.label, icon: n.icon, keywords: "" })),
  { href: "/interests", label: "Choose my interests", icon: Heart, keywords: "topics papers seed" },
  { href: "/plan/energy", label: "Energy settings", icon: BatteryMedium, keywords: "budget crowds walking" },
  { href: "/saved", label: "Reading list and notes", icon: Bookmark, keywords: "saved bookmarks later notes papers" },
  { href: "/explain", label: "Explain a paper as a video", icon: Clapperboard, keywords: "pdf upload animation video summary explainer" },
  { href: "/settings", label: "Settings", icon: Settings, keywords: "comfort text size contrast motion theme light dark appearance" },
  { href: "/settings/data", label: "Your data: export or delete", icon: Database, keywords: "privacy download import" },
  { href: "/about", label: "About, accessibility and privacy", icon: Accessibility, keywords: "statement wcag credits licence open source" },
];

function isTyping(el: EventTarget | null) {
  const t = el as HTMLElement | null;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

/** ⌘K / Ctrl+K (or "/"): search the programme, jump anywhere, run a command, or ask Attune. */
export function CommandMenu() {
  const open = useCommandMenuOpen();
  const router = useRouter();
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim(), 200);
  const search = useSearch(open ? dq : "");
  const ai = useAssistantStatus();
  const nowMs = useConferenceNow();
  const today = useDefaultDay(nowMs);
  const t = useTimeFormat();
  const calm = useStore((s) => s.settings.calm);
  const textSize = useStore((s) => s.settings.textSize);
  const setSetting = useStore((s) => s.setSetting);
  const keyShortcuts = useStore((s) => s.settings.keyShortcuts);

  const close = () => {
    setQ("");
    setCommandMenuOpen(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (open) {
          setQ("");
          setCommandMenuOpen(false);
        } else setCommandMenuOpen(true);
      } else if (e.key === "/" && keyShortcuts && !open && !isTyping(e.target)) {
        e.preventDefault();
        setCommandMenuOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, keyShortcuts]);

  const go = (href: string) => {
    close();
    router.push(href);
  };

  const needle = q.trim().toLowerCase();
  const pages = PAGES.filter((p) => !needle || `${p.label} ${p.keywords}`.toLowerCase().includes(needle));
  const results = dq.length >= 2 ? search.data : undefined;

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setCommandMenuOpen(true) : close())}>
      <DialogContent showCloseButton={false} className="top-[12%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Search and commands</DialogTitle>
        <DialogDescription className="sr-only">Search the programme, go to a screen, run a command or ask Attune a question.</DialogDescription>
        <Command shouldFilter={false} loop className="rounded-none! bg-transparent p-1.5">
          <CommandInput value={q} onValueChange={setQ} placeholder="Search papers, sessions, people… or ask anything" className="h-11 text-[0.95rem]" />
          <CommandList className="max-h-[min(62vh,30rem)] px-0.5 pb-1">
            {needle && ai.data?.enabled && (
              <CommandGroup heading="Ask Attune">
                <CommandItem value="ask-attune" onSelect={() => go(`/ask?q=${encodeURIComponent(q.trim())}`)} className="h-11">
                  <Sparkles className="text-violet" aria-hidden />
                  <span className="truncate">
                    Ask: <span className="text-foreground">“{q.trim()}”</span>
                  </span>
                  <CommandShortcut>gpt-oss-120b</CommandShortcut>
                </CommandItem>
              </CommandGroup>
            )}

            {results && results.sessions.length > 0 && (
              <CommandGroup heading="Sessions">
                {results.sessions.slice(0, 5).map((u) => {
                  const Icon = FORMAT_ICON[u.format];
                  return (
                    <CommandItem key={u.uid} value={`s-${u.uid}`} onSelect={() => go(`/session/${u.uid}`)} className="h-auto min-h-11 py-2" style={hueStyle(FORMAT_HUE[u.format])}>
                      <Icon className="hue-text" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-1">{u.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {t.day(u.day)} · {t.range(u.start_ms, u.end_ms)}
                          {u.room ? ` · ${u.room.name}` : ""}
                        </span>
                      </span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}

            {results && results.items.length > 0 && (
              <CommandGroup heading="Papers and talks">
                {results.items.slice(0, 8).map((it) => (
                  <CommandItem key={it.id} value={`p-${it.id}`} onSelect={() => go(`/paper/${it.id}`)} className="h-auto min-h-11 py-2" style={hueStyle(FORMAT_HUE[it.format])}>
                    <FileText className="hue-text" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-1">{it.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {it.format_label}
                        {it.authors_short ? ` · ${it.authors_short}` : ""}
                      </span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {needle && results && results.items.length + results.sessions.length === 0 && !search.isFetching && (
              <p className="px-3 py-4 text-sm text-muted-foreground">No papers or sessions match “{q.trim()}”.</p>
            )}

            {pages.length > 0 && (
              <CommandGroup heading="Go to">
                {pages.map((p) => (
                  <CommandItem key={p.href} value={`go-${p.href}`} onSelect={() => go(p.href)} className="h-11">
                    <p.icon aria-hidden />
                    {p.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {(!needle || "calm mode quiet plan today text size bigger people tour atti help guide".includes(needle)) && (
              <CommandGroup heading="Actions">
                <CommandItem
                  value="tour"
                  onSelect={() => {
                    close();
                    startTour();
                  }}
                  className="h-11"
                >
                  <Bot aria-hidden /> Take the tour with Atti
                </CommandItem>
                {today && (
                  <CommandItem value="plan-today" onSelect={() => go(`/plan/energy?day=${today}`)} className="h-11">
                    <BatteryMedium aria-hidden /> Build a plan for {t.day(today, "long")}
                  </CommandItem>
                )}
                <CommandItem
                  value="calm"
                  onSelect={() => {
                    setSetting("calm", !calm);
                    close();
                    toast(calm ? "Calm mode is off." : "Calm mode is on: less colour and no motion.");
                  }}
                  className="h-11"
                >
                  <Leaf aria-hidden /> {calm ? "Turn off calm mode" : "Turn on calm mode"}
                </CommandItem>
                <CommandItem
                  value="text-size"
                  onSelect={() => {
                    const next = textSize === 150 ? 100 : textSize === 130 ? 150 : textSize === 115 ? 130 : 115;
                    setSetting("textSize", next);
                    toast(`Text size ${next}%.`);
                  }}
                  className="h-11"
                >
                  <Type aria-hidden /> Make text bigger <CommandShortcut>{textSize}%</CommandShortcut>
                </CommandItem>
                <CommandItem value="people" onSelect={() => go("/explore#people")} className="h-11">
                  <Users aria-hidden /> People presenting near my interests
                </CommandItem>
                <CommandItem
                  value="shortcuts"
                  onSelect={() => {
                    close();
                    setShortcutsOpen(true);
                  }}
                  className="h-11"
                >
                  <Keyboard aria-hidden /> Keyboard shortcuts {keyShortcuts && <CommandShortcut>?</CommandShortcut>}
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
        <div className="flex items-center gap-4 border-t border-white/7 px-4 py-2.5 text-xs text-subtle" aria-hidden>
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> move
          </span>
          <span className="flex items-center gap-1">
            <Kbd>↵</Kbd> open
          </span>
          <span className="flex items-center gap-1">
            <Kbd>esc</Kbd> close
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
