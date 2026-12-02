"use client";

import { Award, MapPin, Sparkles } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { Item, Unit } from "@/lib/api/types";
import { FORMAT_HUE, FORMAT_ICON, hueStyle } from "@/lib/format";
import { useTimeFormat } from "@/lib/hooks";
import { DROP_IN, prettyWhy } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { CrowdBadge, StatusBadge } from "./badges";
import { Spotlight } from "./spotlight";

type H = "h2" | "h3" | "h4";

export function RoomLine({ unit }: { unit: Pick<Unit, "room" | "is_remote"> }) {
  if (unit.is_remote) return <span>Online</span>;
  if (!unit.room) return <span>Room to be confirmed</span>;
  const floor = unit.room.floor;
  return (
    <span>
      {unit.room.name}
      {floor && !unit.room.name.includes(floor.name) ? <span className="text-subtle"> · {floor.name}</span> : null}
    </span>
  );
}

/**
 * A session or event. The whole card is clickable through the title link (stretched), while
 * buttons inside stay separately reachable. Lists of these are the core of the app.
 */
export function UnitCard({
  unit,
  as: Heading = "h3",
  children,
  showDay,
  note,
  className,
}: {
  unit: Unit;
  as?: H;
  children?: ReactNode;
  showDay?: boolean;
  note?: ReactNode;
  className?: string;
}) {
  const t = useTimeFormat();
  const cancelled = unit.status === "cancelled";
  const Icon = FORMAT_ICON[unit.format];
  return (
    <Spotlight as="article" className={cn("group relative flex gap-4 overflow-hidden p-4 sm:p-5", cancelled && "opacity-70", className)} style={hueStyle(FORMAT_HUE[unit.format])}>
      <span className="hue-bar absolute inset-y-4 left-0 w-[3px] rounded-r-full opacity-80" aria-hidden />
      <div className="w-14 shrink-0 pt-0.5 font-mono text-sm tabular-nums" aria-hidden>
        <div className="font-semibold text-foreground">{t.time(unit.start_ms)}</div>
        <div className="text-xs text-subtle">{t.time(unit.end_ms)}</div>
      </div>
      <div className="min-w-0 flex-1">
        <p className="hue-text mb-1.5 flex items-center gap-1.5 text-xs font-medium">
          <Icon aria-hidden className="size-3.5" />
          {showDay && <span aria-hidden className="text-subtle">{t.day(unit.day)} ·</span>}
          {unit.format_label}
          {unit.item_count > 1 && <span className="text-subtle"> · {unit.item_count} talks</span>}
        </p>
        <Heading className={cn("text-[1.02rem] leading-snug font-semibold text-balance", cancelled && "line-through decoration-white/40")}>
          <Link href={`/session/${unit.uid}`} className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:after:outline-2 focus-visible:after:outline-ring hover:text-white">
            {unit.title}
          </Link>
        </Heading>
        <p className="sr-only">
          {showDay ? `${t.day(unit.day, "long")}, ` : ""}
          {t.spoken(unit.start_ms, unit.end_ms)}.
        </p>
        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
          <MapPin aria-hidden className="size-3.5 shrink-0" /> <RoomLine unit={unit} />
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <StatusBadge status={unit.status} note={unit.status_note} />
          {!cancelled && <CrowdBadge crowd={unit.crowd} />}
          {!cancelled && DROP_IN.has(unit.format) && <Badge variant="glass">Come and go</Badge>}
          {unit.invitation_only && <Badge variant="glass">Invitation only</Badge>}
        </div>
        {note}
        {children && <div className="relative z-10 mt-4 flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </Spotlight>
  );
}

/** A paper, poster, demo or other contribution. */
export function ItemCard({
  item,
  as: Heading = "h3",
  why,
  children,
  className,
}: {
  item: Item;
  as?: H;
  why?: string | null;
  children?: ReactNode;
  className?: string;
}) {
  const where = item.sessions[0];
  const Icon = FORMAT_ICON[item.format];
  return (
    <Spotlight as="article" data-testid="item-card" className={cn("group relative overflow-hidden p-4 sm:p-5", className)} style={hueStyle(FORMAT_HUE[item.format])}>
      <p className="hue-text mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-medium">
        <Icon aria-hidden className="size-3.5" />
        {item.format_label}
        {item.award && (
          <span className="inline-flex items-center gap-1 text-amber">
            · <Award aria-hidden className="size-3.5" /> {item.award}
          </span>
        )}
      </p>
      <Heading className="text-[1.02rem] leading-snug font-semibold text-balance">
        <Link href={`/paper/${item.id}`} className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:after:outline-2 focus-visible:after:outline-ring hover:text-white">
          {item.title}
        </Link>
      </Heading>
      {item.authors_short && <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{item.authors_short}</p>}
      {where && (
        <p className="mt-1 text-xs text-subtle">
          {where.time_label}
          {where.room ? ` · ${where.room}` : ""}
          {where.status === "cancelled" ? " · Cancelled" : ""}
        </p>
      )}
      {why && (
        <p data-testid="why" className="mt-3 flex gap-2 rounded-xl bg-white/4 px-3 py-2 text-[0.84rem] leading-relaxed text-muted-foreground">
          <Sparkles aria-hidden className="mt-0.5 size-3.5 shrink-0 text-violet" />
          <span>{prettyWhy(why)}</span>
        </p>
      )}
      {children && <div className="relative z-10 mt-4 flex flex-wrap items-center gap-2">{children}</div>}
    </Spotlight>
  );
}
