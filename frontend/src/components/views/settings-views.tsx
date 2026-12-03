"use client";

import { Bot, ChevronRight, Download, RotateCcw, ExternalLink, ShieldCheck, Sparkles, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, type ReactNode } from "react";
import { TourButton } from "@/components/atti/tour";
import { KeepSafe } from "@/components/attune/keep-safe";
import { BackLink, PageHeader, Section } from "@/components/attune/page";
import { Spotlight } from "@/components/attune/spotlight";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useMeta } from "@/lib/api/queries";
import { announce } from "@/lib/announce";
import { useAsk } from "@/lib/assistant/client";
import { plural } from "@/lib/labels";
import { DEFAULT_SETTINGS, exportData, sanitizeImport, STORAGE_KEY, useStore, type Settings } from "@/lib/store";
import { formatDay } from "@/lib/time";
import { SITE } from "@/lib/site";
import { toast } from "@/lib/toast";

function Segmented<K extends keyof Settings>({ k, label, options, help }: { k: K; label: string; options: { value: Settings[K]; label: ReactNode; aria?: string }[]; help?: string }) {
  const value = useStore((s) => s.settings[k]);
  const set = useStore((s) => s.setSetting);
  const id = useId();
  return (
    <div role="group" aria-labelledby={`${id}-l`} className="py-5 first:pt-0 last:pb-0">
      <p id={`${id}-l`} className="font-medium">
        {label}
      </p>
      {help && <p className="mt-0.5 text-sm text-muted-foreground">{help}</p>}
      <ToggleGroup
        type="single"
        value={String(value)}
        onValueChange={(v) => {
          const o = options.find((x) => String(x.value) === v);
          if (o) set(k, o.value);
        }}
        aria-label={label}
        className="mt-3 flex w-full flex-wrap gap-1 rounded-xl bg-white/4 p-1"
      >
        {options.map((o) => (
          <ToggleGroupItem
            key={String(o.value)}
            value={String(o.value)}
            aria-label={o.aria}
            className="h-11 min-w-16 flex-1 rounded-lg px-3 text-sm text-muted-foreground data-[state=on]:bg-white data-[state=on]:text-black"
          >
            {o.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

function Toggle<K extends "calm" | "hideWildcard" | "aiShareContext" | "keyShortcuts" | "atti" | "attiVoice">({ k, label, help }: { k: K; label: string; help: string }) {
  const value = useStore((s) => s.settings[k]);
  const set = useStore((s) => s.setSetting);
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-5 first:pt-0 last:pb-0" data-tour={k === "calm" ? "calm" : undefined}>
      <div>
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <p className="mt-0.5 text-sm text-muted-foreground" id={`${id}-h`}>
          {help}
        </p>
      </div>
      <Switch id={id} checked={value} onCheckedChange={(v) => set(k, v)} aria-describedby={`${id}-h`} />
    </div>
  );
}

function ResetComfort() {
  const changed = useStore((s) => Object.entries(DEFAULT_SETTINGS).some(([k, v]) => k !== "aiShareContext" && s.settings[k as keyof Settings] !== v));
  if (!changed) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => {
        const { settings, resetComfort, restoreSettings } = useStore.getState();
        resetComfort();
        toast("Comfort settings are back to the defaults.", { label: "Undo", onAction: () => restoreSettings(settings) });
      }}
    >
      <RotateCcw aria-hidden /> Reset to defaults
    </Button>
  );
}

export function SettingsView() {
  const { data: meta } = useMeta();
  return (
    <>
      <PageHeader title="Settings" eyebrow="Comfort and privacy" lead="Make Attune comfortable for you. Changes apply straight away and stay on this device." />

      <Section title="Comfort and access" id="comfort" aside={<ResetComfort />}>
        <Spotlight className="divide-y divide-white/6 p-5 sm:p-6">
          <Segmented
            k="theme"
            label="Appearance"
            help="Light can be easier to read in bright rooms and with astigmatism."
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
              { value: "system", label: "Like my device" },
            ]}
          />
          <Segmented
            k="textSize"
            label="Text size"
            options={[
              { value: 100, label: <span style={{ fontSize: "1rem" }}>A</span>, aria: "Standard" },
              { value: 115, label: <span style={{ fontSize: "1.15rem" }}>A</span>, aria: "Large" },
              { value: 130, label: <span style={{ fontSize: "1.3rem" }}>A</span>, aria: "Larger" },
              { value: 150, label: <span style={{ fontSize: "1.5rem" }}>A</span>, aria: "Largest" },
            ]}
          />
          <Segmented
            k="font"
            label="Font"
            help="Atkinson Hyperlegible Next was designed for readers with low vision."
            options={[
              { value: "geist", label: "Standard" },
              { value: "legible", label: <span style={{ fontFamily: "var(--font-atkinson)" }}>Hyperlegible</span>, aria: "Hyperlegible" },
            ]}
          />
          <Segmented
            k="contrast"
            label="Contrast"
            options={[
              { value: "system", label: "Like my device" },
              { value: "normal", label: "Standard" },
              { value: "more", label: "More contrast" },
            ]}
          />
          <Segmented
            k="motion"
            label="Motion"
            options={[
              { value: "system", label: "Like my device" },
              { value: "reduce", label: "Reduce motion" },
            ]}
          />
          <Toggle k="calm" label="Calm mode" help="Fewer colours, no moving light or animation, and explanations folded away until you open them." />
          <Toggle k="hideWildcard" label="Hide “Something different”" help="Attune will not suggest a talk outside your usual topics." />
          <Toggle
            k="keyShortcuts"
            label="Single-key shortcuts"
            help="Keys like / and ? work when you are not typing. Turn off if you use speech input. Ctrl+K always works."
          />
          <Segmented
            k="clock"
            label="Clock"
            options={[
              { value: "24h", label: "14:30" },
              { value: "12h", label: "2:30 pm" },
            ]}
          />
        </Spotlight>
      </Section>

      <Section title="Atti, your guide" id="atti" icon={<Bot aria-hidden />}>
        <Spotlight className="p-5 sm:p-6">
          <Toggle k="atti" label="Show Atti" help="The little robot in the corner. It can give you a tour of Attune and tell you what is on next." />
          <Toggle k="attiVoice" label="Atti speaks" help="Atti reads its words aloud. They are always shown on screen too." />
          <TourButton />
        </Spotlight>
      </Section>

      <Section title="Ask Attune (AI)" id="ai" icon={<Sparkles aria-hidden />}>
        <Spotlight className="p-5 sm:p-6">
          <Toggle k="aiShareContext" label="Use my interests and plan" help="When you ask a question, include your interests, energy setting and plan so answers fit you. Turn off to send only the question." />
        </Spotlight>
      </Section>

      <Section title="Your data" id="data">
        <Link href="/settings/data" className="glass group flex items-center gap-4 rounded-2xl p-5 transition-colors hover:bg-white/6">
          <span className="grid size-11 place-items-center rounded-xl bg-[oklch(0.86_0.15_165/12%)] text-mint">
            <ShieldCheck aria-hidden className="size-5" />
          </span>
          <span className="flex-1">
            <span className="block font-medium">What Attune stores, export and delete</span>
            <span className="block text-sm text-muted-foreground">Everything stays on this device. You can take it with you or delete it.</span>
          </span>
          <ChevronRight aria-hidden className="size-5 text-subtle transition-transform group-hover:translate-x-0.5" />
        </Link>
      </Section>

      <Section title="About Attune" id="about">
        <p className="text-muted-foreground">Attune plans CHI around your interests and your energy. It is an entry to the CHI 2027 Digital Experience Competition, and it is open source.</p>
        {meta && (
          <>
            <ul className="mt-4 space-y-2">
              {meta.privacy.map((p) => (
                <li key={p} className="flex items-start gap-2.5 text-sm">
                  <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-mint" /> {p}
                </li>
              ))}
              <li className="flex items-start gap-2.5 text-sm">
                <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-mint" /> Ask Attune is optional. It sends your question to Groq (model gpt-oss-120b) only after you agree, and Attune keeps no copy.
              </li>
            </ul>
            <p className="mt-4 text-xs text-subtle">
              {meta.attribution} Programme: {meta.conference.name}, revision {meta.revision ?? "unknown"}. API version {meta.version}.
            </p>
          </>
        )}
        <p className="mt-3 text-sm">
          <Link href="/about" className="underline underline-offset-4">
            Accessibility statement, privacy and credits
          </Link>
        </p>
        <p className="mt-3 text-sm">
          <a className="inline-flex items-center gap-1 underline underline-offset-4" href={SITE.repo} target="_blank" rel="noreferrer noopener">
            Source code and feedback <ExternalLink aria-hidden className="size-3.5" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      </Section>
    </>
  );
}

// ---- data --------------------------------------------------------------------------------------------

function storedBytes(): number {
  try {
    return (localStorage.getItem(STORAGE_KEY) ?? "").length * 2;
  } catch {
    return 0;
  }
}

async function clearCaches() {
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("attune-")).map((k) => caches.delete(k)));
  } catch {
    /* Cache Storage unavailable */
  }
}

export function DataView() {
  const s = useStore();
  const clearAsk = useAsk((a) => a.clear);
  const fileInput = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const days = Object.entries(s.plans).filter(([, d]) => d.uids.length > 0);
  const kb = Math.max(1, Math.round(storedBytes() / 1024));

  const download = () => {
    const blob = new Blob([JSON.stringify(exportData(s), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attune-data-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    announce("Your data was downloaded.");
  };

  const onFile = async (file: File | undefined) => {
    setImportError(null);
    if (!file) return;
    if (file.size > 2_000_000) {
      setImportError("This file is too big to be an Attune export.");
      return;
    }
    try {
      const raw: unknown = JSON.parse(await file.text());
      if (typeof raw !== "object" || raw === null || !["attune", "pace"].includes((raw as { app?: unknown }).app as string)) {
        // "pace" is the app's earlier name: exports made before the rename still import.
        setImportError("This is not an Attune export file.");
        return;
      }
      s.importData(sanitizeImport(raw as Record<string, unknown>));
      toast("Your data was imported.");
    } catch {
      setImportError("Attune could not read this file.");
    }
  };

  const rows: [string, string][] = [
    [
      "Interests",
      `${plural(s.topicIds.length, "topic")}, ${plural(s.seeds.length, "paper")}${s.text.trim() ? ", a description of your work" : ""}${s.avoid.length ? `, ${plural(s.avoid.length, "paper")} marked “less like this”` : ""}`,
    ],
    ["Plans", days.length ? days.map(([d, p]) => `${formatDay(d)} (${plural(p.uids.length, "session")})`).join(", ") : "None yet"],
    ["Recently viewed", s.recent.length ? `${plural(s.recent.length, "session or paper", "sessions and papers")} you opened` : "Nothing yet"],
    ["Reading list", s.saved.length ? plural(s.saved.length, "saved paper") : "Empty"],
    ["Private notes", Object.keys(s.notes).length ? `${plural(Object.keys(s.notes).length, "note")}. Never sent anywhere, not even to Ask Attune.` : "None yet"],
    ["Energy and comfort settings", "Your choices on the energy and settings pages"],
    ["Ask Attune", s.aiConsent ? "You agreed to how Ask Attune works. Conversations are kept in memory only and vanish when you close the tab." : "Not used yet"],
    ["Size", `About ${kb} KB in this browser's local storage. The programme itself is also cached so Attune works offline.`],
  ];

  return (
    <>
      <PageHeader title="Your data" eyebrow="Privacy you can see" lead="Attune has no accounts and no database of people. This is everything it knows about you, and it lives only on this device." back={<BackLink href="/settings">Settings</BackLink>} />

      <Section title="Stored on this device" id="stored">
        <Spotlight className="p-5 sm:p-6">
          <dl className="divide-y divide-white/6">
            {rows.map(([k, v]) => (
              <div key={k} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[14rem_1fr] sm:gap-4">
                <dt className="font-medium">{k}</dt>
                <dd className="text-sm text-muted-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        </Spotlight>
        <p className="mt-4 text-sm text-muted-foreground">
          What is sent, and when: to build a plan or suggestions, Attune sends your interests and energy settings with that one request. The server answers and forgets them. It keeps no logs of what you send, no IP addresses and no cookies. Ask Attune sends your question (and, if you allow it, your interests and plan) to Groq to write the answer.
        </p>
      </Section>

      <Section title="Keep it safe" id="keep" description="Plans made weeks before CHI should still be here when you arrive.">
        <KeepSafe />
      </Section>

      <Section title="Take it with you" id="export">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={download}>
            <Download aria-hidden /> Download my data
          </Button>
          <Button variant="outline" onClick={() => fileInput.current?.click()}>
            <Upload aria-hidden /> Import a file
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              void onFile(e.currentTarget.files?.[0]);
              e.currentTarget.value = "";
            }}
          />
        </div>
        {importError && (
          <p className="mt-3 text-sm text-[color:var(--fg-danger)]" role="alert">
            {importError}
          </p>
        )}
        <p className="mt-3 text-xs text-subtle">Importing replaces what is on this device now. To move a single day, use Share on the plan page instead.</p>
      </Section>

      <Section title="Delete everything" id="delete">
        <p className="text-muted-foreground">Removes your interests, plans and settings from this device, and clears the offline copy of the programme. This cannot be undone.</p>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="destructive" className="mt-4">
              <Trash2 aria-hidden /> Delete everything
            </Button>
          </DialogTrigger>
          <DialogContent role="alertdialog" className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-lg">Delete everything?</DialogTitle>
              <DialogDescription>
                Your interests, {days.length ? plural(days.length, "day plan") : "plans"} and settings will be removed from this device. Attune has no other copy.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:justify-start">
              <DialogClose asChild>
                <Button variant="outline" autoFocus>
                  Keep my data
                </Button>
              </DialogClose>
              <DialogClose asChild>
                <Button
                  variant="destructive"
                  onClick={() => {
                    s.deleteEverything();
                    clearAsk();
                    void clearCaches();
                    toast("Everything was deleted from this device.");
                  }}
                >
                  Delete everything
                </Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </Section>
    </>
  );
}
