"use client";

import { ArrowUp, Check, Eraser, FileText, Loader2, ShieldCheck, Sparkles, Square, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import Markdown from "react-markdown";
import { PlanToggle } from "@/components/pace/controls";
import { PageHeader } from "@/components/pace/page";
import { Spotlight } from "@/components/pace/spotlight";
import { LogoMark } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAssistantStatus } from "@/lib/api/queries";
import type { Item, Unit } from "@/lib/api/types";
import { announce } from "@/lib/announce";
import { linkedRefs, useAsk, type Turn } from "@/lib/assistant/client";
import { FORMAT_HUE, FORMAT_ICON, hueStyle } from "@/lib/format";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const SUGGESTIONS = [
  { title: "What fits my interests today?", hint: "Personal picks with reasons" },
  { title: "Find calm, seated sessions about accessibility", hint: "Energy-aware search" },
  { title: "I'm new to CHI. How does a day work?", hint: "First-timer guide" },
  { title: "Who presents work on older adults and voice assistants?", hint: "People and papers" },
];

function MdLink({ href, children }: ComponentProps<"a">) {
  if (href?.startsWith("/")) {
    return (
      <Link href={href} className="font-medium">
        {children}
      </Link>
    );
  }
  return (
    <a href={href} target="_blank" rel="noreferrer noopener">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function RefRow({ unit, item }: { unit?: Unit; item?: Item }) {
  const format = unit?.format ?? item!.format;
  const Icon = FORMAT_ICON[format];
  const session = unit ? { uid: unit.uid, title: unit.title, status: unit.status, day: unit.day } : item!.sessions.find((s) => s.status !== "cancelled");
  return (
    <li className="flex items-center gap-3 rounded-xl border border-white/7 bg-white/[0.025] p-3" style={hueStyle(FORMAT_HUE[format])}>
      <span className="hue-chip grid size-9 shrink-0 place-items-center rounded-lg">
        <Icon aria-hidden className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <Link href={unit ? `/session/${unit.uid}` : `/paper/${item!.id}`} className="line-clamp-1 text-sm font-medium hover:underline">
          {unit?.title ?? item!.title}
        </Link>
        <p className="truncate text-xs text-muted-foreground">
          {unit ? `${unit.time_label}${unit.room ? ` · ${unit.room.name}` : ""}` : `${item!.format_label}${item!.sessions[0] ? ` · ${item!.sessions[0].time_label}` : ""}`}
        </p>
      </div>
      {session && <PlanToggle unit={session} day={session.day} size="sm" />}
    </li>
  );
}

function AnswerTurn({ turn }: { turn: Turn }) {
  const refs = turn.status === "streaming" ? { units: [], items: [] } : linkedRefs(turn);
  const working = turn.status === "streaming" && !turn.content;
  return (
    <div className="flex gap-3">
      <LogoMark size={30} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <p className="sr-only">Pace said:</p>
        {turn.steps.length > 0 && (
          <ul className="mb-3 flex flex-wrap gap-1.5" aria-label="What Pace looked up">
            {turn.steps.map((s, i) => {
              const live = working && i === turn.steps.length - 1;
              return (
                <li key={i} className={cn("inline-flex h-7 items-center gap-1.5 rounded-full border border-white/10 bg-white/4 px-2.5 text-xs", live ? "text-foreground" : "text-muted-foreground")}>
                  {live ? <Loader2 aria-hidden className="size-3 animate-spin" /> : <Check aria-hidden className="size-3 text-mint" />}
                  <span className={cn(live && "text-shine")}>{s}</span>
                </li>
              );
            })}
          </ul>
        )}
        {working && !turn.steps.length && (
          <p className="text-shine text-sm" aria-hidden>
            Reading the programme…
          </p>
        )}
        {turn.content && (
          <div className="md-answer text-[0.97rem]">
            <Markdown components={{ a: MdLink }} disallowedElements={["img"]} unwrapDisallowed>
              {turn.content}
            </Markdown>
            {turn.status === "streaming" && <span className="ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 animate-pulse rounded-sm bg-violet" aria-hidden />}
          </div>
        )}
        {turn.status === "error" && (
          <p className="mt-2 flex items-start gap-2 rounded-xl border border-[oklch(0.72_0.19_22/30%)] bg-[oklch(0.72_0.19_22/10%)] p-3 text-sm text-[oklch(0.88_0.08_22)]" role="alert">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {turn.error}
          </p>
        )}
        {turn.status === "stopped" && <p className="mt-2 text-xs text-subtle">Stopped.</p>}
        {refs.units.length + refs.items.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-xs font-medium tracking-[0.14em] text-subtle uppercase">Mentioned in this answer</p>
            <ul className="grid gap-2">
              {refs.units.map((u) => (
                <RefRow key={u.uid} unit={u} />
              ))}
              {refs.items.map((it) => (
                <RefRow key={it.id} item={it} />
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function Consent({ onAccept }: { onAccept: () => void }) {
  return (
    <Spotlight className="ring-aurora mx-auto max-w-2xl p-6 sm:p-8">
      <span className="grid size-12 place-items-center rounded-2xl bg-[oklch(0.72_0.19_292/15%)] text-violet">
        <ShieldCheck aria-hidden className="size-6" />
      </span>
      <h2 className="mt-4 text-xl font-semibold">Before you ask</h2>
      <ul className="mt-3 space-y-2 text-[0.95rem] text-muted-foreground">
        <li>• Ask Pace uses OpenAI&apos;s open-weight model gpt-oss-120b, run by Groq, a company outside Pace.</li>
        <li>• Your question is sent to Groq to write the answer. If you allow it below, your interests and plan are sent too, so answers fit you.</li>
        <li>• Pace stores nothing: no accounts, no logs of your questions. Groq does not keep API inputs by default.</li>
        <li>• Answers come from the CHI programme, but a model can still make mistakes. Check times and rooms before you go.</li>
        <li>• Do not type personal details such as your name, email or health information.</li>
      </ul>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="aurora" size="lg" onClick={onAccept}>
          <Sparkles aria-hidden /> I understand, start asking
        </Button>
        <Button asChild variant="outline" size="lg">
          <Link href="/explore">Search the programme instead</Link>
        </Button>
      </div>
    </Spotlight>
  );
}

export function AskView() {
  const status = useAssistantStatus();
  const consent = useStore((s) => s.aiConsent);
  const setConsent = useStore((s) => s.setAiConsent);
  const share = useStore((s) => s.settings.aiShareContext);
  const setSetting = useStore((s) => s.setSetting);
  const { turns, busy, ask, stop, clear } = useAsk();
  const params = useSearchParams();
  const [draft, setDraft] = useState(() => params.get("q") ?? "");
  const autoAsked = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const enabled = status.data?.enabled ?? false;

  // A question handed over from the home screen or the command menu: ask it once.
  useEffect(() => {
    const q = params.get("q");
    if (!q || autoAsked.current || !consent || !enabled || busy) return;
    autoAsked.current = true;
    setDraft("");
    void ask(q);
    window.history.replaceState(null, "", "/ask");
  }, [params, consent, enabled, busy, ask]);

  const last = turns[turns.length - 1];
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [turns.length, last?.content.length, last?.steps.length]);

  // Screen readers hear the finished answer once, not every streamed word.
  const lastStatus = last?.status;
  useEffect(() => {
    if (!last || last.role !== "assistant") return;
    if (lastStatus === "done") announce(`Answer ready. ${last.content.replace(/[*_#`[\]]|\(\/[^)]*\)/g, "").slice(0, 400)}`);
    if (lastStatus === "error") announce(last.error ?? "Ask Pace could not answer.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastStatus]);

  const send = (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setDraft("");
    void ask(q);
    input.current?.focus();
  };

  return (
    <>
      <PageHeader
        title="Ask Pace"
        eyebrow={
          <span className="inline-flex items-center gap-2">
            <Sparkles aria-hidden className="size-3.5 text-violet" /> AI assistant · {status.data?.model ?? "openai/gpt-oss-120b"} on Groq
          </span>
        }
        heading={
          <>
            Ask anything about <span className="font-serif font-normal italic text-aurora">CHI</span>.
          </>
        }
        lead="Answers come from the live CHI programme, with a link to every session and paper. Add what you like to your plan in one tap."
        actions={
          turns.length > 0 ? (
            <Button variant="outline" onClick={clear}>
              <Eraser aria-hidden /> New conversation
            </Button>
          ) : undefined
        }
      />

      {status.isPending ? null : !enabled ? (
        <Spotlight className="mx-auto max-w-2xl p-6 sm:p-8">
          <h2 className="text-xl font-semibold">Ask Pace is not switched on here</h2>
          <p className="mt-2 text-muted-foreground">
            This server has no model key, so the assistant is off. Everything else in Pace works without it: search the programme, build an energy-aware plan and read the guide.
          </p>
          <p className="mt-3 text-sm text-subtle">
            For the person running Pace: set <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs">GROQ_API_KEY</code> in{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs">frontend/.env.local</code> and restart.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/explore">Search the programme</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/plan">Plan my day</Link>
            </Button>
          </div>
        </Spotlight>
      ) : !consent ? (
        <Consent
          onAccept={() => {
            setConsent(true);
            announce("Thanks. You can ask your question now.");
            window.setTimeout(() => input.current?.focus(), 50);
          }}
        />
      ) : (
        <div className="mx-auto max-w-3xl">
          {turns.length === 0 && (
            <motion.ul initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.06 } } }} className="mb-8 grid gap-3 sm:grid-cols-2" aria-label="Example questions">
              {SUGGESTIONS.map((s) => (
                <motion.li key={s.title} variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}>
                  <button type="button" onClick={() => send(s.title)} className="glass spotlight group h-full w-full rounded-2xl p-4 text-left transition-colors hover:bg-white/6">
                    <span className="block font-medium">{s.title}</span>
                    <span className="mt-1 block text-xs text-subtle">{s.hint}</span>
                  </button>
                </motion.li>
              ))}
            </motion.ul>
          )}

          <section aria-label="Conversation" className="space-y-8">
            <AnimatePresence initial={false}>
              {turns.map((t) => (
                <motion.div key={t.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  {t.role === "user" ? (
                    <div className="flex justify-end">
                      <p className="max-w-[85%] rounded-2xl rounded-br-md bg-white px-4 py-2.5 text-[0.97rem] whitespace-pre-wrap text-black">
                        <span className="sr-only">You asked: </span>
                        {t.content}
                      </p>
                    </div>
                  ) : (
                    <AnswerTurn turn={t} />
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
            <div ref={endRef} />
          </section>

          <form
            className="sticky bottom-24 z-20 mt-8 lg:bottom-6"
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
            }}
          >
            <div className="glass-strong ring-aurora rounded-2xl p-2">
              <label htmlFor="ask-input" className="sr-only">
                Your question
              </label>
              <div className="flex items-end gap-2">
                <textarea
                  id="ask-input"
                  ref={input}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      send(draft);
                    }
                  }}
                  rows={1}
                  maxLength={2000}
                  placeholder="Ask about sessions, people, rooms or how CHI works…"
                  className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-[0.97rem] outline-none placeholder:text-subtle focus-visible:outline-none"
                  aria-describedby="ask-help"
                />
                {busy ? (
                  <Button type="button" variant="secondary" size="icon" onClick={stop} aria-label="Stop answering">
                    <Square aria-hidden className="fill-current" />
                  </Button>
                ) : (
                  <Button type="submit" variant="aurora" size="icon" aria-label="Send question" disabled={!draft.trim()}>
                    <ArrowUp aria-hidden />
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/6 px-2 pt-2 pb-0.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <Switch checked={share} onCheckedChange={(v) => setSetting("aiShareContext", v)} aria-label="Use my interests and plan" />
                  Use my interests and plan
                </label>
                <p id="ask-help" className="text-xs text-subtle">
                  Enter to send · Shift+Enter for a new line
                </p>
              </div>
            </div>
          </form>
        </div>
      )}

      <p className="mx-auto mt-10 flex max-w-3xl items-start gap-2 text-xs text-subtle">
        <FileText aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        Ask Pace runs gpt-oss-120b on Groq. Questions are not stored by Pace. It can make mistakes, so check important details on the session page.
      </p>
    </>
  );
}
