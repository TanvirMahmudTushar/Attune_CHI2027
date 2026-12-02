import { CircleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Crowd, Format, Status } from "@/lib/api/types";
import { FORMAT_HUE, FORMAT_ICON, hueStyle } from "@/lib/format";
import { CROWD, STATUS } from "@/lib/labels";
import { cn } from "@/lib/utils";

export function FormatChip({ format, label, className }: { format: Format; label: string; className?: string }) {
  const Icon = FORMAT_ICON[format];
  return (
    <span
      className={cn("hue-chip inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium", className)}
      style={hueStyle(FORMAT_HUE[format])}
    >
      <Icon aria-hidden className="size-3.5" strokeWidth={2.2} />
      {label}
    </span>
  );
}

const CROWD_LEVEL: Record<Crowd, 0 | 1 | 2 | 3> = { calm: 1, moderate: 2, busy: 3, unknown: 0 };

/** Signal-style bars. Decorative: the crowd level is written next to them. */
export function CrowdBars({ level }: { level: 0 | 1 | 2 | 3 }) {
  return (
    <span className="inline-flex h-3 items-end gap-[2px]" aria-hidden>
      {[1, 2, 3].map((i) => (
        <i key={i} className={cn("w-[3px] rounded-full bg-current", i <= level ? "opacity-100" : "opacity-25")} style={{ height: `${i * 4}px` }} />
      ))}
    </span>
  );
}

export function CrowdBadge({ crowd }: { crowd: Crowd }) {
  const variant = crowd === "calm" ? "calm" : crowd === "busy" ? "warn" : "glass";
  return (
    <Badge variant={variant}>
      <CrowdBars level={CROWD_LEVEL[crowd]} />
      {CROWD[crowd].label}
    </Badge>
  );
}

export function StatusBadge({ status, note }: { status: Status; note?: string | null }) {
  const label = STATUS[status];
  if (!label) return null;
  return (
    <Badge variant={status === "cancelled" ? "danger" : "warn"}>
      <CircleAlert aria-hidden />
      {label}
      {note && status !== "cancelled" ? <span className="sr-only">: {note}</span> : null}
    </Badge>
  );
}
