"use client";

import { CheckinCard } from "@/components/attune/checkin";
import { ArrowRight, ArrowUpRight, BatteryMedium, Coffee, Compass, Footprints, Sparkles, TriangleAlert, X } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { UnitCard, RoomLine } from "@/components/attune/cards";
import { EnergyRing } from "@/components/attune/energy-ring";
import { PageHeader, Section } from "@/components/attune/page";
import { Spotlight } from "@/components/attune/spotlight";
import { ErrorState, Loading } from "@/components/attune/states";
import { CountdownRing, DayProgress, NumberTicker } from "@/components/attune/visuals";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAssistantStatus, useConferenceNow, useMeta, useNow } from "@/lib/api/queries";
import type { Unit } from "@/lib/api/types";
import { announce } from "@/lib/announce";
import { useTimeFormat } from "@/lib/hooks";
import { hasInterests, useStore } from "@/lib/store";
import { dayOf, formatDuration, formatTime, formatUntil, zoneCity, zoneDiffers, zoneName } from "@/lib/time";

const DAY_MS = 86_400_000;
const fade = (i: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.55, delay: 0.06 * i, ease: [0.16, 1, 0.3, 1] as const },
});

/** Show only small, quiet rooms: for when crowds and noise are too much right now. */
function CalmFilter({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="mb-8 flex items-center justify-between gap-4 rounded-2xl bg-white/4 px-4 py-3">
      <label htmlFor="calm-only" className="text-sm">
        <span className="font-medium">Calm rooms only</span>
        <span className="block text-muted-foreground">Small rooms that are usually quiet.</span>
      </label>
      <Switch
        id="calm-only"
        checked={on}
        onCheckedChange={(v) => {
          onChange(v);
          announce(v ? "Showing calm rooms only." : "Showing all rooms.");
        }}
      />
    </div>
  );
}

function UnitList({ units, initial = 4, label }: { units: Unit[]; initial?: number; label: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? units : units.slice(0, initial);
  return (
    <>
      <ul className="grid gap-3" aria-label={label}>
        {shown.map((u) => (
          <li key={u.uid}>
            <UnitCard unit={u} />
          </li>
        ))}
      </ul>
      {units.length > initial && (
        <Button variant="ghost" className="mt-3 w-full" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${units.length}`}
        </Button>
      )}
    </>
  );
}

function AskTile() {
  const router = useRouter();
  const ai = useAssistantStatus();
  const [q, setQ] = useState("");
  const examples = ["What should I see this afternoon?", "Find calm sessions about accessibility", "What is a late-breaking work?"];
  return (
    <Spotlight className="ring-aurora relative overflow-hidden p-5 sm:p-6">
      <div className="pointer-events-none absolute -top-24 -right-20 size-64 rounded-full bg-[radial-gradient(circle,oklch(0.72_0.19_292/35%),transparent_65%)] blur-2xl" aria-hidden />
      <div className="relative">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Sparkles aria-hidden className="size-4 text-violet" /> Ask Attune
          <span className="rounded-md bg-white/7 px-1.5 py-0.5 font-mono text-[0.65rem] text-muted-foreground">gpt-oss-120b</span>
        </p>
        <h2 className="mt-2 text-xl font-semibold tracking-tight">Ask anything about the programme.</h2>
        <p className="mt-1 text-sm text-muted-foreground">Answers come only from the CHI programme, with links to every session.</p>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const text = q.trim();
            router.push(text ? `/ask?q=${encodeURIComponent(text)}` : "/ask");
          }}
        >
          <label htmlFor="home-ask" className="sr-only">
            Your question for Ask Attune
          </label>
          <input
            id="home-ask"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="e.g. Who works on haptics for blind people?"
            className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/40 px-3.5 text-[0.95rem] placeholder:text-subtle focus-visible:border-white/25"
            maxLength={500}
          />
          <Button type="submit" variant="aurora" size="icon" aria-label="Ask">
            <ArrowUpRight aria-hidden />
          </Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {examples.map((x) => (
            <Link
              key={x}
              href={`/ask?q=${encodeURIComponent(x)}`}
              className="rounded-full border border-white/10 bg-white/4 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-white/20 hover:text-foreground"
            >
              {x}
            </Link>
          ))}
        </div>
        {ai.data && !ai.data.enabled && <p className="mt-3 text-xs text-subtle">Ask Attune is not switched on for this server yet.</p>}
      </div>
    </Spotlight>
  );
}

export function NowView() {
  const { data: meta } = useMeta();
  const nowMs = useConferenceNow(15_000);
  const now = useNow();
  const [calmOnly, setCalmOnly] = useState(false);
  const keep = (u: Unit) => !calmOnly || u.crowd === "calm";
  const happening = (now.data?.happening_now ?? []).filter(keep);
  const upNext = (now.data?.up_next ?? []).filter(keep);
  const t = useTimeFormat();
  const personal = useStore((s) => hasInterests(s));
  const dismissedIntro = useStore((s) => s.dismissedIntro);
  const dismissIntro = useStore((s) => s.dismissIntro);

  const tz = meta?.conference.timezone ?? "UTC";
  const today = nowMs !== null && meta ? dayOf(nowMs, tz) : undefined;
  const isConfDay = !!today && !!meta?.conference.days.includes(today);
  const myDay = useStore((s) => (today ? s.plans[today] : undefined));

  const start = meta ? Date.parse(meta.conference.start) : 0;
  const end = meta ? Date.parse(meta.conference.end) : 0;
  const before = nowMs !== null && !!meta && nowMs < start;
  const after = nowMs !== null && !!meta && nowMs >= end;

  const nextStop =
    nowMs !== null
      ? myDay?.plan?.timeline.find((e) => e.kind === "session" && e.unit && e.end_ms > nowMs && myDay.uids.includes(e.unit.uid))
      : undefined;

  const hhmm = nowMs !== null ? formatTime(nowMs, tz) : "";
  const [hh, mm] = hhmm.split(":");
  const minutesNow = hh && mm ? Number(hh) * 60 + Number(mm) : 0;
  const dayFraction = (minutesNow - 8 * 60) / (11 * 60);
  const minsToNext = nextStop && nowMs !== null ? Math.max(0, Math.round((nextStop.start_ms - nowMs) / 60_000)) : 0;

  return (
    <>
      <PageHeader
        title="Now"
        eyebrow={meta ? `${meta.conference.name} · ${meta.conference.location}` : "Now"}
        heading={
          nowMs !== null && meta ? (
            <span className="flex flex-col gap-1">
              <span className="text-muted-foreground">{t.day(dayOf(nowMs, tz), "long")},</span>
              <span className="text-7xl font-semibold tracking-[-0.05em] text-aurora tabular-nums sm:text-8xl">{t.time(nowMs)}</span>
            </span>
          ) : (
            "Now"
          )
        }
        lead={
          meta ? (
            <>
              All times are {zoneCity(tz)} time ({zoneName(nowMs ?? Date.parse(meta.now), tz)})
              {nowMs !== null && zoneDiffers(tz, nowMs) ? ", not your phone's time." : "."}
            </>
          ) : undefined
        }
      />

      {isConfDay && nowMs !== null && (
        <motion.div {...fade(0)} className="-mt-3 mb-8 max-w-xl">
          <DayProgress fraction={dayFraction} startLabel="08:00" endLabel="19:00" />
        </motion.div>
      )}

      {!personal && !dismissedIntro && (
        <motion.section {...fade(1)} aria-labelledby="intro-h" className="ring-aurora glass relative mb-6 overflow-hidden rounded-3xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -bottom-32 -left-16 size-80 rounded-full bg-[radial-gradient(circle,oklch(0.86_0.15_165/22%),transparent_65%)] blur-2xl" aria-hidden />
          <button
            type="button"
            onClick={dismissIntro}
            aria-label="Hide this suggestion"
            className="absolute top-4 right-4 grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-white/6 hover:text-foreground"
          >
            <X aria-hidden className="size-4" />
          </button>
          <div className="relative max-w-xl">
            <h2 id="intro-h" className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Make Attune yours in <span className="font-serif font-normal italic text-aurora">a minute</span>.
            </h2>
            <p className="mt-3 text-muted-foreground">
              Choose a few topics, then tell Attune how much energy you have. It plans a day that fits both. Nothing leaves your phone except to answer that one request.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button asChild size="lg">
                <Link href="/interests">
                  <Sparkles aria-hidden /> Choose my interests
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/guide">New to CHI? Start here</Link>
              </Button>
            </div>
          </div>
        </motion.section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {before && meta && nowMs !== null && (
          <motion.section {...fade(2)} aria-labelledby="before-h" className="md:col-span-2">
            <Spotlight className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:p-8">
              <div className="font-mono text-6xl font-semibold tracking-tighter text-aurora tabular-nums" aria-hidden>
                {Math.ceil((start - nowMs) / DAY_MS)}
              </div>
              <div className="flex-1">
                <h2 id="before-h" className="text-xl font-semibold">
                  {meta.conference.name} starts in {Math.ceil((start - nowMs) / DAY_MS)} days
                </h2>
                <p className="mt-1 text-muted-foreground">You can plan every day now. Your plan stays on this phone and works offline.</p>
              </div>
              <Button asChild>
                <Link href="/plan">
                  Plan my days <ArrowRight aria-hidden />
                </Link>
              </Button>
            </Spotlight>
          </motion.section>
        )}

        {after && meta && (
          <motion.section {...fade(2)} aria-labelledby="after-h" className="md:col-span-2">
            <Spotlight className="p-6 sm:p-8">
              <h2 id="after-h" className="text-xl font-semibold">
                {meta.conference.name} has ended
              </h2>
              <p className="mt-1 text-muted-foreground">You can still explore the programme, papers and videos.</p>
              <Button asChild variant="outline" className="mt-4">
                <Link href="/explore">
                  <Compass aria-hidden /> Explore the programme
                </Link>
              </Button>
            </Spotlight>
          </motion.section>
        )}

        {isConfDay && nowMs !== null && (
          <motion.section {...fade(2)} aria-labelledby="next-h" className="md:col-span-2">
            <Spotlight className="relative overflow-hidden p-6 sm:p-7">
              <h2 id="next-h" className="text-xs font-medium tracking-[0.18em] text-subtle uppercase">
                Your next stop
              </h2>
              {nextStop?.unit ? (
                <div className="mt-4 flex gap-5">
                  <CountdownRing minutes={nextStop.start_ms <= nowMs ? 0 : minsToNext} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-muted-foreground">
                      {nextStop.start_ms <= nowMs ? "On now" : `Starts ${formatUntil(nextStop.start_ms, nowMs)}`} · {t.range(nextStop.start_ms, nextStop.end_ms)}
                    </p>
                    <h3 className="mt-1 text-xl leading-snug font-semibold text-balance">
                      <Link href={`/session/${nextStop.unit.uid}`} className="hover:text-white hover:underline hover:decoration-white/30 hover:underline-offset-4">
                        {nextStop.unit.title}
                      </Link>
                    </h3>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                      <RoomLine unit={nextStop.unit} />
                    </p>
                    {nextStop.walk_label && nextStop.walk && nextStop.walk !== "same_room" && (
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Footprints aria-hidden className="size-3.5" /> {nextStop.walk_label} from your previous stop
                      </p>
                    )}
                    {nextStop.warnings.map((w) => (
                      <p key={w} className="mt-2 flex items-start gap-2 text-sm text-[color:var(--fg-amber)]">
                        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {w}
                      </p>
                    ))}
                    <Button asChild variant="outline" size="sm" className="mt-4">
                      <Link href={`/plan?day=${today}`}>See my whole day</Link>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-3">
                  <p className="text-lg">{myDay?.uids.length ? "Nothing else in your plan today. Rest well." : "You have no plan for today yet."}</p>
                  {!myDay?.uids.length && (
                    <Button asChild className="mt-4">
                      <Link href={`/plan/energy?day=${today}`}>
                        <BatteryMedium aria-hidden /> Plan today
                      </Link>
                    </Button>
                  )}
                </div>
              )}
            </Spotlight>
          </motion.section>
        )}

        {isConfDay && myDay?.plan && (
          <motion.section {...fade(3)} aria-labelledby="energy-h">
            <Spotlight className="flex h-full items-center gap-5 p-6">
              <EnergyRing used={myDay.plan.energy_used} budget={myDay.plan.budget} size={120} label="Energy for today" />
              <div>
                <h2 id="energy-h" className="text-xs font-medium tracking-[0.18em] text-subtle uppercase">
                  Energy today
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {myDay.plan.summary.sessions} {myDay.plan.summary.sessions === 1 ? "session" : "sessions"}, {formatDuration(myDay.plan.summary.free_minutes)} free between them.
                </p>
                <Link href={`/plan?day=${today}`} className="mt-3 inline-flex items-center gap-1 text-sm font-medium hover:underline">
                  Open plan <ArrowRight aria-hidden className="size-3.5" />
                </Link>
              </div>
            </Spotlight>
          </motion.section>
        )}

        {isConfDay && today && myDay?.plan && (
          <motion.div {...fade(3)} className="md:col-span-2">
            <CheckinCard day={today} />
          </motion.div>
        )}

        {isConfDay && now.data?.next_break && nowMs !== null && (
          <motion.section {...fade(4)} aria-labelledby="break-h">
            <Spotlight className="flex h-full items-center gap-5 p-6">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[oklch(0.84_0.15_75/12%)] text-amber">
                <Coffee aria-hidden className="size-6" />
              </span>
              <div>
                <h2 id="break-h" className="text-xs font-medium tracking-[0.18em] text-subtle uppercase">
                  {now.data.next_break.start_ms <= nowMs ? "Break now" : "Next break"}
                </h2>
                <p className="mt-1.5 text-lg font-semibold">{now.data.next_break.label ?? "Break"}</p>
                <p className="text-sm text-muted-foreground">
                  {t.range(now.data.next_break.start_ms, now.data.next_break.end_ms)} · {formatDuration(now.data.next_break.minutes)}
                </p>
              </div>
            </Spotlight>
          </motion.section>
        )}

        <motion.div {...fade(5)} className="md:col-span-2">
          <AskTile />
        </motion.div>

        {meta && (
          <motion.section {...fade(6)} aria-label="The programme in numbers" className="md:col-span-2">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ["Papers and talks", meta.counts.items],
                  ["Sessions", meta.counts.units],
                  ["People", meta.counts.people],
                  ["Topics", meta.counts.topics],
                ] as const
              ).map(([label, n]) => (
                <div key={label} className="glass rounded-2xl p-4">
                  <dt className="text-xs text-subtle">{label}</dt>
                  <dd className="mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums">
                    <NumberTicker value={n ?? 0} />
                  </dd>
                </div>
              ))}
            </dl>
          </motion.section>
        )}
      </div>

      {now.isPending && <Loading label="Loading what is on now" className="mt-10" />}
      {now.isError && (
        <div className="mt-10">
          <ErrorState error={now.error} onRetry={() => void now.refetch()} />
        </div>
      )}

      {now.data && (
        <div className="mt-12">
          <CalmFilter on={calmOnly} onChange={setCalmOnly} />
          {(happening.length > 0 || isConfDay) && (
            <Section title="Happening now" count={happening.length} id="now">
              {happening.length ? (
                <UnitList units={happening} label="Happening now" />
              ) : (
                <p className="text-muted-foreground">
                  {calmOnly && now.data.happening_now.length ? "No calm rooms right now. Try again in the next slot." : "Nothing is running right now. A good moment for a break."}
                </p>
              )}
            </Section>
          )}
          {upNext.length > 0 && (
            <Section
              title={`Up next at ${t.time(upNext[0]!.start_ms)}${before || !isConfDay ? `, ${t.day(upNext[0]!.day)}` : ""}`}
              count={upNext.length}
              id="next-slot"
            >
              <UnitList units={upNext} label="Up next" />
            </Section>
          )}
        </div>
      )}
    </>
  );
}
