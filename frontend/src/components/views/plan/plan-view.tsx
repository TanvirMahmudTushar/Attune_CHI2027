"use client";

import { CheckinCard } from "@/components/attune/checkin";
import { useQueries } from "@tanstack/react-query";
import { BatteryMedium, CalendarPlus, ChevronDown, Footprints, Hourglass, Printer, RefreshCw, Sparkles, TriangleAlert, Undo2, WifiOff } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ItemCard } from "@/components/attune/cards";
import { EnergyRing } from "@/components/attune/energy-ring";
import { PageHeader } from "@/components/attune/page";
import { Spotlight } from "@/components/attune/spotlight";
import { ErrorState, Loading } from "@/components/attune/states";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { fetchUnit, useBuildPlan, useConferenceNow, useMeta } from "@/lib/api/queries";
import { announce } from "@/lib/announce";
import { useDefaultDay, useOnline } from "@/lib/hooks";
import { plural } from "@/lib/labels";
import { hasInterests, useStore } from "@/lib/store";
import { formatDay, formatDuration } from "@/lib/time";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { downloadCalendar, ShareDialog } from "./share-dialog";
import { RestItem, SessionItem } from "./timeline";

function RemovedList({ day, uids }: { day: string; uids: string[] }) {
  const addStop = useStore((s) => s.addStop);
  const recent = uids.slice(-10).reverse();
  const results = useQueries({
    queries: recent.map((uid) => ({ queryKey: ["unit", uid], queryFn: ({ signal }: { signal: AbortSignal }) => fetchUnit(uid, signal), staleTime: 5 * 60_000 })),
  });
  return (
    <Collapsible className="group/rm glass mt-10 rounded-2xl">
      <h2 className="text-sm">
        <CollapsibleTrigger className="flex min-h-12 w-full items-center gap-2 px-4 text-left font-medium text-muted-foreground hover:text-foreground">
          <ChevronDown aria-hidden className="size-4 transition-transform group-data-[state=open]/rm:rotate-180" />
          Sessions you removed ({uids.length})
        </CollapsibleTrigger>
      </h2>
      <CollapsibleContent className="px-4 pb-4">
        <p className="mb-3 text-xs text-subtle">Attune will not suggest these again when you rebuild this day.</p>
        <ul className="space-y-2">
          {recent.map((uid, i) => {
            const u = results[i]?.data;
            return (
              <li key={uid} className="flex items-center justify-between gap-3 rounded-xl bg-white/3 p-3 text-sm">
                <span className="min-w-0">{u ? u.title : "A session"}</span>
                <Button variant="ghost" size="sm" onClick={() => addStop(day, uid)} aria-label={`Put back: ${u?.title ?? uid}`}>
                  <Undo2 aria-hidden /> Put back
                </Button>
              </li>
            );
          })}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

const NONE: string[] = [];

function EmptyDay({ day }: { day: string }) {
  const personal = useStore((s) => hasInterests(s));
  // A stable empty array: a fresh [] from a selector would re-render forever.
  const excluded = useStore((s) => s.plans[day]?.excluded ?? NONE);
  return (
    <>
      <Spotlight className="relative overflow-hidden px-6 py-14 text-center sm:px-10" data-tour="plan-empty">
        <div className="pointer-events-none absolute inset-x-0 -top-40 mx-auto size-96 rounded-full bg-[radial-gradient(circle,oklch(0.72_0.19_292/22%),transparent_65%)] blur-2xl" aria-hidden />
        <div className="relative mx-auto max-w-lg">
          <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-white/6">
            <BatteryMedium aria-hidden className="size-7 text-mint" />
          </span>
          <h2 className="mt-5 text-2xl font-semibold tracking-tight">No plan for {formatDay(day, "long")} yet</h2>
          <p className="mt-3 text-muted-foreground">
            Attune picks sessions that match your interests and fit your energy, with breaks built in. You can change everything afterwards.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild size="lg">
              <Link href={`/plan/energy?day=${day}`}>
                <Sparkles aria-hidden /> Plan this day
              </Link>
            </Button>
            {!personal && (
              <Button asChild variant="outline" size="lg">
                <Link href="/interests">Choose interests first</Link>
              </Button>
            )}
          </div>
          {!personal && <p className="mt-4 text-xs text-subtle">Without interests, Attune plans a taste of CHI: a keynote, demos and other good first sessions.</p>}
        </div>
      </Spotlight>
      {excluded.length > 0 && <RemovedList day={day} uids={excluded} />}
    </>
  );
}

function DayPlanView({ day }: { day: string }) {
  const online = useOnline();
  const d = useStore((s) => s.plans[day]);
  const hideWildcard = useStore((s) => s.settings.hideWildcard);
  const restoreDay = useStore((s) => s.restoreDay);
  const addStop = useStore((s) => s.addStop);
  const build = useBuildPlan();

  const rebuild = () => {
    const before = useStore.getState().plans[day];
    build.mutate(day, {
      onSuccess: (plan) => {
        toast(`New plan: ${plural(plan.summary.sessions, "session")}, ${plan.energy_used} of ${plan.budget} points.`, {
          label: "Undo",
          onAction: () => restoreDay(day, before),
        });
      },
    });
  };

  if (!d || (!d.uids.length && !d.plan)) return <EmptyDay day={day} />;

  const plan = d.plan;
  const timeline = (plan?.timeline ?? []).filter((e) => e.kind === "rest" || (e.unit && d.uids.includes(e.unit.uid)));
  const pending = d.uids.filter((u) => !timeline.some((e) => e.unit?.uid === u)).length;
  const used = plan?.energy_used ?? 0;
  const budget = plan?.budget ?? 10;
  const wildcard = !hideWildcard ? d.wildcard : null;
  const wildUnit = wildcard?.item.sessions.find((s) => s.status !== "cancelled");
  const wildInPlan = wildUnit ? d.uids.includes(wildUnit.uid) : false;

  return (
    <>
      <Spotlight as="section" aria-label="Day summary" className="relative overflow-hidden p-5 sm:p-7" data-tour="plan-summary">
        <div className="pointer-events-none absolute -top-24 -left-24 size-72 rounded-full bg-[radial-gradient(circle,oklch(0.86_0.15_165/16%),transparent_65%)] blur-2xl" aria-hidden />
        <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-center">
          <EnergyRing used={used} budget={budget} size={168} />
          <div className="w-full min-w-0 flex-1">
            <dl className="grid grid-cols-3 gap-3">
              {(
                [
                  ["Sessions", String(d.uids.length), Sparkles],
                  ["Free time", plan ? formatDuration(plan.summary.free_minutes) : "–", Hourglass],
                  ["Floor changes", plan ? String(plan.summary.floor_changes) : "–", Footprints],
                ] as const
              ).map(([label, value, Icon]) => (
                <div key={label} className="rounded-xl bg-white/4 p-3">
                  <dt className="flex items-center gap-1.5 text-xs text-subtle">
                    <Icon aria-hidden className="size-3.5" />
                    {label}
                  </dt>
                  <dd className="mt-1 font-mono text-lg font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            {d.stale && (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
                {online ? (
                  <>
                    <RefreshCw aria-hidden className="size-3 animate-spin" /> Updating the numbers…
                  </>
                ) : (
                  <>
                    <WifiOff aria-hidden className="size-3" /> Energy numbers will update when you are online.
                  </>
                )}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/plan/energy?day=${day}`}>
                  <BatteryMedium aria-hidden /> Energy settings
                </Link>
              </Button>
              <Button variant="outline" size="sm" onClick={rebuild} disabled={build.isPending || !online}>
                <RefreshCw aria-hidden className={cn(build.isPending && "animate-spin")} /> {build.isPending ? "Building…" : "Rebuild"}
              </Button>
              {d.uids.length > 0 && <ShareDialog day={day} uids={d.uids} />}
              {d.uids.length > 0 && (
                <Button variant="outline" size="sm" onClick={() => window.print()}>
                  <Printer aria-hidden /> Print
                </Button>
              )}
              {d.uids.length > 0 && (
                <Button variant="outline" size="sm" onClick={() => void downloadCalendar(d.uids)} disabled={!online}>
                  <CalendarPlus aria-hidden /> Calendar
                </Button>
              )}
            </div>
          </div>
        </div>
      </Spotlight>

      <CheckinCard day={day} className="mt-4" />

      {build.isError && (
        <div className="mt-4">
          <ErrorState error={build.error} onRetry={rebuild} />
        </div>
      )}

      {plan && (plan.warnings.length > 0 || plan.unplaced.length > 0) && (
        <ul className="mt-4 space-y-2">
          {plan.warnings.map((w) => (
            <li key={w} className="flex items-start gap-2 rounded-xl border border-[oklch(0.84_0.15_75/22%)] bg-[oklch(0.84_0.15_75/7%)] px-4 py-3 text-sm text-[color:var(--fg-amber)]">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {w}
            </li>
          ))}
          {plan.unplaced.length > 0 && (
            <li className="flex items-start gap-2 rounded-xl border border-[oklch(0.84_0.15_75/22%)] bg-[oklch(0.84_0.15_75/7%)] px-4 py-3 text-sm text-[color:var(--fg-amber)]">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> Did not fit: {plan.unplaced.map((u) => u.title).join("; ")}.
            </li>
          )}
        </ul>
      )}

      <h2 className="sr-only">Timeline</h2>
      {timeline.length === 0 && !pending ? (
        <p className="mt-8 text-muted-foreground">Your plan for this day is empty. Rebuild it or add sessions from Explore.</p>
      ) : (
        <ol className="mt-8">
          <AnimatePresence initial={false}>
            {timeline.map((e) =>
              e.kind === "rest" ? <RestItem key={`r-${e.start_ms}`} entry={e} /> : <SessionItem key={e.unit!.uid} entry={e} day={day} budget={budget} />,
            )}
          </AnimatePresence>
          {pending > 0 && (
            <li className="ml-[4.25rem] rounded-2xl border border-dashed border-white/15 p-4 text-sm text-muted-foreground sm:ml-[5.25rem]">
              {pending === 1 ? "1 session will appear here when you are online." : `${pending} sessions will appear here when you are online.`}
            </li>
          )}
        </ol>
      )}

      {wildcard && (
        <section className="mt-10" aria-labelledby={`wild-${day}`}>
          <div className="mb-3 flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-[oklch(0.76_0.17_355/15%)] text-rose">
              <Sparkles aria-hidden className="size-4" />
            </span>
            <div>
              <h2 id={`wild-${day}`} className="font-semibold">
                Something different
              </h2>
              <p className="text-xs text-muted-foreground">Outside your usual topics, but connected to two things you like.</p>
            </div>
          </div>
          <ItemCard item={wildcard.item} why={wildcard.why} className="ring-aurora">
            {wildUnit &&
              (wildInPlan ? (
                <span className="text-sm text-mint">Its session is in your plan</span>
              ) : (
                <Button
                  size="sm"
                  onClick={() => {
                    addStop(day, wildUnit.uid);
                    announce("Added to your plan.");
                  }}
                >
                  Add its session
                </Button>
              ))}
          </ItemCard>
        </section>
      )}

      {d.excluded.length > 0 && <RemovedList day={day} uids={d.excluded} />}
    </>
  );
}

export function PlanView() {
  const { data: meta, isPending, error, refetch } = useMeta();
  const nowMs = useConferenceNow();
  const fallback = useDefaultDay(nowMs);
  const params = useSearchParams();
  const router = useRouter();
  const plans = useStore((s) => s.plans);

  const days = meta?.conference.days ?? [];
  const asked = params.get("day");
  const day = asked && days.includes(asked) ? asked : fallback;

  return (
    <>
      <PageHeader title="My plan" eyebrow="Your days" lead="One day at a time. Every session shows why it is here and how tiring it may be." />
      {isPending && <Loading label="Loading your plan" />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {day && (
        <>
          <div role="tablist" aria-label="Conference days" className="no-scrollbar -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {days.map((dd) => {
              const selected = dd === day;
              const has = (plans[dd]?.uids.length ?? 0) > 0;
              const ev = has ? plans[dd]?.plan : null;
              const fill = ev ? Math.min(1, ev.energy_used / Math.max(ev.budget, 0.25)) : 0;
              const over = ev ? ev.energy_used > ev.budget + 1e-9 : false;
              return (
                <button
                  key={dd}
                  role="tab"
                  id={`tab-${dd}`}
                  aria-selected={selected}
                  aria-controls="day-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => router.replace(`/plan?day=${dd}`, { scroll: false })}
                  onKeyDown={(e) => {
                    const i = days.indexOf(dd);
                    const next = e.key === "ArrowRight" ? days[i + 1] : e.key === "ArrowLeft" ? days[i - 1] : e.key === "Home" ? days[0] : e.key === "End" ? days[days.length - 1] : undefined;
                    if (next) {
                      e.preventDefault();
                      router.replace(`/plan?day=${next}`, { scroll: false });
                      window.setTimeout(() => document.getElementById(`tab-${next}`)?.focus(), 0);
                    }
                  }}
                  className={cn(
                    "relative flex h-14 min-w-[4.5rem] shrink-0 flex-col items-center justify-center rounded-2xl px-4 text-sm transition-colors",
                    selected ? "text-black" : "glass text-muted-foreground hover:text-foreground",
                  )}
                >
                  {selected && <motion.span layoutId="day-tab" className="absolute inset-0 rounded-2xl bg-white" transition={{ type: "spring", stiffness: 500, damping: 40 }} aria-hidden />}
                  <span className="relative text-[0.7rem] font-medium tracking-wider uppercase opacity-70">{formatDay(dd, "tab").split(" ")[0]}</span>
                  <span className="relative font-semibold">{formatDay(dd, "tab").split(" ")[1]}</span>
                  {has && <span className={cn("absolute top-2 right-2 size-1.5 rounded-full", selected ? "bg-black" : "bg-mint")} aria-hidden />}
                  {ev && (
                    <span className={cn("absolute inset-x-3 bottom-1.5 h-1 overflow-hidden rounded-full", selected ? "bg-black/15" : "bg-white/10")} aria-hidden>
                      <span
                        className={cn("block h-full rounded-full", over ? "bg-destructive" : selected ? "bg-black/70" : "bg-mint")}
                        style={{ width: `${Math.round(fill * 100)}%` }}
                      />
                    </span>
                  )}
                  {has && (
                    <span className="sr-only">
                      {ev ? `, ${ev.energy_used} of ${ev.budget} energy points planned${over ? ", over budget" : ""}` : ", has a plan"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div id="day-panel" role="tabpanel" aria-labelledby={`tab-${day}`}>
            <h2 className="mb-5 text-xl font-semibold tracking-tight">{formatDay(day, "long")}</h2>
            <DayPlanView key={day} day={day} />
          </div>
        </>
      )}
    </>
  );
}
