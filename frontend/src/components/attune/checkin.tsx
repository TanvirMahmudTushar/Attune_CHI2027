"use client";

import { BatteryFull, BatteryLow, BatteryMedium, BedDouble, HeartPulse } from "lucide-react";
import { Spotlight } from "@/components/attune/spotlight";
import { ErrorState } from "@/components/attune/states";
import { useCheckin, useConferenceNow, useMeta } from "@/lib/api/queries";
import { useOnline } from "@/lib/hooks";
import { plural } from "@/lib/labels";
import { useStore } from "@/lib/store";
import { dayOf } from "@/lib/time";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { left: 0, label: "Nothing left", help: "Free the rest of today", icon: BedDouble },
  { left: 3, label: "A little", help: "One calm session", icon: BatteryLow },
  { left: 5, label: "Some", help: "A lighter afternoon", icon: BatteryMedium },
  { left: 8, label: "Plenty", help: "Keep going", icon: BatteryFull },
] as const;

/**
 * A mid-day check-in. Energy estimates made in the morning are guesses; how you feel at 2 pm is
 * not. Attune keeps what has started and plans the rest of today again. Every answer can be undone.
 */
export function CheckinCard({ day, className }: { day: string; className?: string }) {
  const now = useConferenceNow();
  const { data: meta } = useMeta();
  const online = useOnline();
  const d = useStore((s) => s.plans[day]);
  const restoreDay = useStore((s) => s.restoreDay);
  const checkin = useCheckin();

  if (!now || !meta || !d?.plan || dayOf(now, meta.conference.timezone) !== day) return null;
  const ahead = d.plan.timeline.some((e) => e.kind === "session" && e.end_ms > now);
  if (!ahead) return null;

  const answer = (left: number) => {
    const before = useStore.getState().plans[day];
    checkin.mutate(
      { day, atMs: now, energyLeft: left },
      {
        onSuccess: (plan) => {
          const next = plan.timeline.filter((e) => e.kind === "session" && e.start_ms >= now).length;
          toast(left === 0 ? "The rest of today is free. Rest well." : `Re-planned: ${plural(next, "session")} still ahead.`, {
            label: "Undo",
            onAction: () => restoreDay(day, before),
          });
        },
      },
    );
  };

  return (
    <Spotlight as="section" aria-labelledby="checkin-h" className={cn("p-5 sm:p-6 print:hidden", className)}>
      <h2 id="checkin-h" className="flex items-center gap-2 font-semibold">
        <HeartPulse aria-hidden className="size-5 text-rose" /> How much energy do you have left?
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Attune keeps what you have done and plans the rest of today again. You can undo it.
      </p>
      <div role="group" aria-label="Energy left today" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {OPTIONS.map(({ left, label, help, icon: Icon }) => (
          <button
            key={left}
            type="button"
            disabled={checkin.isPending || !online}
            onClick={() => answer(left)}
            className="flex min-h-11 flex-col items-start gap-1 rounded-xl border border-white/10 bg-white/4 p-3 text-left transition-colors hover:bg-white/8 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <Icon aria-hidden className="size-4 text-muted-foreground" /> {label}
            </span>
            <span className="text-xs text-muted-foreground">{help}</span>
          </button>
        ))}
      </div>
      {!online && <p className="mt-3 text-xs text-muted-foreground">Check-ins need a connection.</p>}
      {checkin.isPending && (
        <p role="status" className="mt-3 text-xs text-muted-foreground">
          Planning the rest of today…
        </p>
      )}
      {checkin.isError && (
        <div className="mt-3">
          <ErrorState error={checkin.error} onRetry={() => checkin.reset()} />
        </div>
      )}
    </Spotlight>
  );
}
