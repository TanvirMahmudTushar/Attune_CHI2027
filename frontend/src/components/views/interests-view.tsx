"use client";

import { ArrowRight, Check, Plus, Search, ShieldCheck, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader, Section } from "@/components/pace/page";
import { ErrorState, Loading } from "@/components/pace/states";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useSearch, useTopics } from "@/lib/api/queries";
import { announce } from "@/lib/announce";
import { hueStyle, topicHue } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import { plural, topicName } from "@/lib/labels";
import { useInterestCount, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

function TopicPicker() {
  const { data, isPending, error, refetch } = useTopics();
  const topicIds = useStore((s) => s.topicIds);
  const toggleTopic = useStore((s) => s.toggleTopic);
  if (isPending) return <Loading label="Loading topics" lines={2} />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  const total = data.reduce((n, t) => n + t.size, 0);
  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground" id="topics-help">
        Topics come from the abstracts of all {total.toLocaleString("en-GB")} papers and talks. Each shows how many there are.
      </p>
      <ul className="flex flex-wrap gap-2" aria-describedby="topics-help">
        {data.map((t) => {
          const on = topicIds.includes(t.id);
          return (
            <li key={t.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggleTopic(t.id)}
                style={hueStyle(topicHue(t.id))}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm transition-all",
                  on ? "hue-chip border-transparent shadow-[0_0_24px_-6px_oklch(0.78_0.16_var(--h))]" : "border-white/10 bg-white/3 text-muted-foreground hover:border-white/25 hover:text-foreground",
                )}
              >
                {on ? <Check aria-hidden className="size-4" /> : <Plus aria-hidden className="size-4" />}
                <span>{topicName(t.label)}</span>
                <span className="font-mono text-xs opacity-70">
                  <span className="sr-only">, </span>
                  {t.size}
                  <span className="sr-only"> papers</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function PaperFinder() {
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim(), 300);
  const { data, isFetching, error } = useSearch(dq);
  const seeds = useStore((s) => s.seeds);
  const toggleSeed = useStore((s) => s.toggleSeed);
  const results = dq.length >= 2 ? (data?.items ?? []) : [];

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="find" className="text-sm font-medium">
          Search by title, topic or author
        </label>
        <div className="glass mt-2 flex h-12 items-center gap-2 rounded-xl px-3.5 focus-within:border-white/25">
          <Search aria-hidden className="size-4 text-subtle" />
          <input
            id="find"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="For example: sign language, or an author's name"
            className="h-full min-w-0 flex-1 bg-transparent text-[0.95rem] outline-none placeholder:text-subtle focus-visible:outline-none"
            aria-describedby="find-help"
          />
          {q && (
            <button type="button" className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:text-foreground" aria-label="Clear search" onClick={() => setQ("")}>
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>
        <p id="find-help" className="mt-2 text-xs text-subtle">
          Tip: search for your own name to start from your own paper.
        </p>
      </div>

      {seeds.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium">Papers you chose ({seeds.length})</p>
          <ul className="flex flex-wrap gap-2" aria-label="Papers you chose">
            <AnimatePresence initial={false}>
              {seeds.map((s) => (
                <motion.li key={s.id} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="flex max-w-full items-center gap-1 rounded-full border border-white/15 bg-white/7 py-1 pr-1 pl-3.5 text-sm">
                  <span className="truncate">{s.title}</span>
                  <button type="button" className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-white/10" aria-label={`Remove: ${s.title}`} onClick={() => toggleSeed(s)}>
                    <X aria-hidden className="size-3.5" />
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </div>
      )}

      <div aria-live="polite" className="sr-only">
        {dq.length >= 2 && !isFetching ? `${plural(results.length, "result")}.` : ""}
      </div>
      {error && <ErrorState error={error} />}
      {results.length > 0 && (
        <ul className="divide-y divide-white/6 overflow-hidden rounded-2xl border border-white/8 bg-white/2" aria-label="Search results">
          {results.slice(0, 12).map((it) => {
            const chosen = seeds.some((s) => s.id === it.id);
            return (
              <li key={it.id} className="flex items-center gap-3 p-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-snug font-medium">{it.title}</p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {it.format_label}
                    {it.authors_short ? ` · ${it.authors_short}` : ""}
                  </p>
                </div>
                <Button
                  variant={chosen ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => {
                    toggleSeed({ id: it.id, title: it.title });
                    announce(chosen ? "Removed." : "Added to your interests.");
                  }}
                  aria-label={`${chosen ? "Added" : "Add"}: ${it.title}`}
                  aria-pressed={chosen}
                >
                  {chosen ? <Check aria-hidden className="text-mint" /> : <Plus aria-hidden />}
                  {chosen ? "Added" : "Add"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function InterestsView() {
  const text = useStore((s) => s.text);
  const setText = useStore((s) => s.setText);
  const count = useInterestCount();

  return (
    <>
      <PageHeader title="Your interests" eyebrow="Step 1 of 2" heading="What are you interested in?" lead="Choose 3 or more. Any mix of topics and papers works. You can change this at any time." />

      <Section title="Topics" id="topics">
        <TopicPicker />
      </Section>

      <Section title="Papers you liked, or your own" id="papers">
        <PaperFinder />
      </Section>

      <Section title="Describe your work (optional)" id="text">
        <label htmlFor="about" className="text-sm font-medium">
          A few sentences, or your abstract
        </label>
        <Textarea id="about" value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} rows={5} className="glass mt-2 min-h-32 rounded-xl text-[0.95rem]" aria-describedby="about-help" />
        <p id="about-help" className="mt-2 flex items-start gap-1.5 text-xs text-subtle">
          <ShieldCheck aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Saved only on this device. When you ask for suggestions, it is sent with that one request and the server forgets it straight after. It is never stored or logged.
            {text.length > 0 && ` ${text.length.toLocaleString("en-GB")} of 5,000 characters.`}
          </span>
        </p>
      </Section>

      <div className="sticky bottom-24 z-20 mt-10 lg:bottom-6">
        <div className="glass-strong flex items-center justify-between gap-3 rounded-2xl p-3 pl-5">
          <p role="status" className="text-sm">
            <span className="font-medium">{count === 0 ? "Nothing chosen yet" : plural(count, "choice", "choices")}</span>
            {count > 0 && count < 3 && <span className="block text-xs text-muted-foreground">A few more give better suggestions</span>}
          </p>
          <Button asChild variant="aurora">
            <Link href="/plan/energy">
              Next: energy <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      </div>
    </>
  );
}
