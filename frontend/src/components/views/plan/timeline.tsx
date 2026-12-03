"use client";

import { ArrowLeftRight, ChevronDown, Coffee, Footprints, MapPin, NotebookPen, Pin, PinOff, Sparkles, Trash2, TriangleAlert, Zap } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CrowdBadge, FormatChip, StatusBadge } from "@/components/attune/badges";
import { RoomLine } from "@/components/attune/cards";
import { Spotlight } from "@/components/attune/spotlight";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { EnergyBreakdown, TimelineEntry } from "@/lib/api/types";
import { FORMAT_HUE, hueStyle } from "@/lib/format";
import { useTimeFormat } from "@/lib/hooks";
import { CROWD, points, prettyWhy } from "@/lib/labels";
import { useStore } from "@/lib/store";
import { formatDay, formatDuration } from "@/lib/time";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

function More({ title, children, defaultOpen, level = 4 }: { title: string; children: ReactNode; defaultOpen?: boolean; level?: 2 | 3 | 4 }) {
  const H = `h${level}` as "h4";
  return (
    <Collapsible defaultOpen={defaultOpen} className="group/more mt-3 rounded-xl border border-white/7 bg-white/2">
      <H className="text-sm">
        <CollapsibleTrigger className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left font-medium text-muted-foreground transition-colors hover:text-foreground">
          <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-data-[state=open]/more:rotate-180" />
          {title}
        </CollapsibleTrigger>
      </H>
      <CollapsibleContent className="px-3 pb-3">{children}</CollapsibleContent>
    </Collapsible>
  );
}

function Breakdown({ e, budget, formatLabel, minutes, crowdLabel, walkLabel }: { e: EnergyBreakdown; budget: number; formatLabel: string; minutes: number; crowdLabel: string; walkLabel: string | null }) {
  const rows: [string, number][] = [
    [`${formatLabel}, ${formatDuration(minutes)}`, e.base],
    [`Crowd: ${crowdLabel.toLowerCase()}`, e.crowd],
    ["Talking with people", e.social],
    [walkLabel ? `Getting there: ${walkLabel.toLowerCase()}` : "Getting there", e.transition],
  ];
  const max = Math.max(...rows.map(([, v]) => Math.abs(v)), 0.01);
  return (
    <>
      <table className="w-full text-sm">
        <caption className="sr-only">How the energy estimate is made</caption>
        <tbody>
          {rows
            .filter(([, v], i) => v !== 0 || i === 0)
            .map(([k, v]) => (
              <tr key={k} className="border-b border-white/6">
                <th scope="row" className="py-2 pr-3 text-left font-normal text-muted-foreground">
                  {k}
                </th>
                <td className="w-28 py-2" aria-hidden>
                  <span className="block h-1.5 rounded-full bg-[linear-gradient(90deg,var(--aurora-sky),var(--aurora-violet))]" style={{ width: `${(Math.abs(v) / max) * 100}%` }} />
                </td>
                <td className="py-2 pl-3 text-right font-mono tabular-nums">{v > 0 ? `+${v}` : v}</td>
              </tr>
            ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="pt-2 text-left font-medium">
              This stop
            </th>
            <td />
            <td className="pt-2 text-right font-mono font-semibold tabular-nums">{points(e.total)}</td>
          </tr>
          <tr>
            <th scope="row" className="text-left font-normal text-muted-foreground">
              Used so far today
            </th>
            <td />
            <td className="text-right font-mono text-muted-foreground tabular-nums">
              {e.after} of {budget}
            </td>
          </tr>
        </tfoot>
      </table>
      <p className="mt-2 text-xs text-subtle">Estimates from your settings, not medical advice. A long break before a session gives a little energy back.</p>
    </>
  );
}

function Rail({ hue, children, time }: { hue?: number; children: ReactNode; time: string }) {
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 8 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="relative grid grid-cols-[3.25rem_1fr] gap-3 sm:grid-cols-[4rem_1fr] sm:gap-5"
    >
      <div className="pt-5 text-right font-mono text-sm text-muted-foreground tabular-nums" aria-hidden>
        {time}
      </div>
      <div className="relative border-l border-white/9 pb-4 pl-6 sm:pl-7">
        <span
          className={cn("absolute top-6 -left-px size-2.5 -translate-x-1/2 rounded-full ring-4 ring-black", hue !== undefined ? "hue-dot" : "bg-white/30")}
          style={hue !== undefined ? hueStyle(hue) : undefined}
          aria-hidden
        />
        {children}
      </div>
    </motion.li>
  );
}

export function RestItem({ entry }: { entry: TimelineEntry }) {
  const t = useTimeFormat();
  return (
    <Rail time={t.time(entry.start_ms)}>
      <div className="flex items-center gap-3 rounded-2xl border border-dashed border-white/12 px-4 py-3.5 text-sm">
        <Coffee aria-hidden className="size-4 shrink-0 text-amber" />
        <p>
          <span className="sr-only">{t.spoken(entry.start_ms, entry.end_ms)}: </span>
          <strong className="font-medium">{entry.label ?? "Free time"}</strong> · {formatDuration(entry.minutes)}
          <span className="text-muted-foreground"> · Rest, eat or explore. Nothing planned.</span>
        </p>
      </div>
    </Rail>
  );
}

export function SessionItem({ entry, day, budget }: { entry: TimelineEntry; day: string; budget: number }) {
  const t = useTimeFormat();
  const calm = useStore((s) => s.settings.calm);
  const pinned = useStore((s) => s.plans[day]?.pinned.includes(entry.unit?.uid ?? "") ?? false);
  const note = useStore((s) => (entry.unit ? s.notes[entry.unit.uid] : undefined));
  const u = entry.unit!;

  const snapshot = () => useStore.getState().plans[day];
  const { removeStop, swapStop, togglePin, restoreDay } = useStore.getState();

  const remove = () => {
    const before = snapshot();
    removeStop(day, u.uid);
    toast(`Removed “${u.title}”.`, { label: "Undo", onAction: () => restoreDay(day, before) });
  };
  const swap = (toUid: string, toTitle: string) => {
    const before = snapshot();
    swapStop(day, u.uid, toUid);
    toast(`Swapped for “${toTitle}”.`, { label: "Undo", onAction: () => restoreDay(day, before) });
  };

  return (
    <Rail time={t.time(entry.start_ms)} hue={FORMAT_HUE[u.format]}>
      <Spotlight as="article" data-testid="plan-stop" className={cn("p-4 sm:p-5", u.status === "cancelled" && "opacity-70")} aria-labelledby={`h-${u.uid}`}>
        <div className="flex flex-wrap items-center gap-2">
          <FormatChip format={u.format} label={u.format_label} />
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            <span className="sr-only">{t.spoken(u.start_ms, u.end_ms)}</span>
            <span aria-hidden>{t.range(u.start_ms, u.end_ms)}</span>
          </span>
          {pinned && (
            <Badge variant="accent">
              <Pin aria-hidden /> Must go
            </Badge>
          )}
        </div>
        <h3 id={`h-${u.uid}`} className={cn("mt-2.5 text-[1.08rem] leading-snug font-semibold text-balance", u.status === "cancelled" && "line-through decoration-white/40")}>
          <Link href={`/session/${u.uid}`} className="hover:underline hover:decoration-white/30 hover:underline-offset-4">
            {u.title}
          </Link>
        </h3>
        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
          <MapPin aria-hidden className="size-3.5 shrink-0" /> <RoomLine unit={u} />
        </p>
        {entry.walk && entry.walk !== "same_room" && entry.walk_label && (
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
            <Footprints aria-hidden className="size-3.5 shrink-0" /> {entry.walk_label} from your previous stop
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <StatusBadge status={u.status} note={u.status_note} />
          {u.status !== "cancelled" && <CrowdBadge crowd={u.crowd} />}
          {entry.energy && (
            <Badge variant="sky">
              <Zap aria-hidden /> Uses {points(entry.energy.total)}
            </Badge>
          )}
        </div>
        {note && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-white/4 px-3 py-2 text-sm whitespace-pre-line">
            <NotebookPen aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              <span className="sr-only">Your note: </span>
              {note}
            </span>
          </p>
        )}
        {entry.warnings.map((w) => (
          <p key={w} className="mt-3 flex items-start gap-2 text-sm text-[color:var(--fg-amber)]">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {w}
          </p>
        ))}
        {entry.why &&
          (calm ? (
            <More title="Why this session?">
              <p className="text-sm text-muted-foreground">{prettyWhy(entry.why)}</p>
            </More>
          ) : (
            <p className="mt-3 flex gap-2 rounded-xl bg-white/4 px-3 py-2.5 text-sm leading-relaxed text-muted-foreground">
              <Sparkles aria-hidden className="mt-0.5 size-3.5 shrink-0 text-violet" />
              <span>
                <span className="font-medium text-foreground">Why this: </span>
                {prettyWhy(entry.why)}
              </span>
            </p>
          ))}
        {entry.energy && (
          <More title={`Why ${points(entry.energy.total)}?`}>
            <Breakdown e={entry.energy} budget={budget} formatLabel={u.format_label} minutes={u.duration_min} crowdLabel={CROWD[u.crowd].label} walkLabel={entry.walk_label} />
          </More>
        )}
        {entry.alternatives.length > 0 && (
          <More title={`Other options at this time (${entry.alternatives.length})`}>
            <ul className="space-y-2">
              {entry.alternatives.map((a) => (
                <li key={a.unit.uid} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/3 p-3">
                  <div className="min-w-0 flex-1">
                    <Link className="text-sm font-medium hover:underline" href={`/session/${a.unit.uid}`}>
                      {a.unit.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {a.unit.format_label} · {CROWD[a.unit.crowd].label} · uses {points(a.energy)}
                    </p>
                    {a.tags.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {a.tags.map((tag) => (
                          <Badge key={tag} variant="calm">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                  <Button variant="outline" size="sm" onClick={() => swap(a.unit.uid, a.unit.title)} aria-label={`Swap for ${a.unit.title}`}>
                    <ArrowLeftRight aria-hidden /> Swap
                  </Button>
                </li>
              ))}
            </ul>
          </More>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" onClick={() => togglePin(day, u.uid)} aria-label={`${pinned ? "Not a must" : "Must go"}: ${u.title}`}>
            {pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
            {pinned ? "Not a must" : "Must go"}
          </Button>
          <Button variant="ghost" size="sm" onClick={remove} aria-label={`Remove from ${formatDay(day)} plan: ${u.title}`}>
            <Trash2 aria-hidden /> Remove
          </Button>
        </div>
      </Spotlight>
    </Rail>
  );
}
