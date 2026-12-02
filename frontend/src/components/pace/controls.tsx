"use client";

import { Check, CircleHelp, Plus, ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useGuide } from "@/lib/api/queries";
import type { Format, Unit, UnitRef } from "@/lib/api/types";
import { announce } from "@/lib/announce";
import { useStore } from "@/lib/store";
import { formatDay } from "@/lib/time";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Add a session to (or take it out of) the plan for its day. Works offline; energy updates later. */
export function PlanToggle({ unit, day, size = "sm" }: { unit: Pick<Unit, "uid" | "title" | "status"> | UnitRef; day: string; size?: "sm" | "default" }) {
  const inPlan = useStore((s) => s.plans[day]?.uids.includes(unit.uid) ?? false);
  const addStop = useStore((s) => s.addStop);
  const removeStop = useStore((s) => s.removeStop);
  const restoreDay = useStore((s) => s.restoreDay);

  if (unit.status === "cancelled" && !inPlan) return null;

  const onPress = () => {
    const before = useStore.getState().plans[day];
    if (inPlan) {
      removeStop(day, unit.uid);
      toast(`Removed from your ${formatDay(day)} plan.`, { label: "Undo", onAction: () => restoreDay(day, before) });
    } else {
      addStop(day, unit.uid);
      toast(`Added to your ${formatDay(day, "long")} plan.`);
    }
  };

  return inPlan ? (
    <Button variant="secondary" size={size} onClick={onPress} aria-label={`In your plan. Remove from my plan: ${unit.title}`}>
      <Check aria-hidden className="text-mint" /> In your plan
    </Button>
  ) : (
    <Button variant="default" size={size} onClick={onPress} aria-label={`Add to plan: ${unit.title}, ${formatDay(day, "long")}`}>
      <Plus aria-hidden /> Add to plan
    </Button>
  );
}

/** "More like this" / "Less like this": shapes future suggestions. Pressed state is announced. */
export function InterestToggles({ id, title, showAvoid = true }: { id: number; title: string; showAvoid?: boolean }) {
  const liked = useStore((s) => s.seeds.some((x) => x.id === id));
  const avoided = useStore((s) => s.avoid.some((x) => x.id === id));
  const toggleSeed = useStore((s) => s.toggleSeed);
  const toggleAvoid = useStore((s) => s.toggleAvoid);
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant={liked ? "secondary" : "outline"}
        size="sm"
        aria-pressed={liked}
        aria-label={`More like this: ${title}`}
        onClick={() => {
          toggleSeed({ id, title });
          announce(liked ? "Removed from your interests." : "Added to your interests. Suggestions will include more like this.");
        }}
        className={cn(liked && "text-mint")}
      >
        {liked ? <Check aria-hidden /> : <ThumbsUp aria-hidden />} More like this
      </Button>
      {showAvoid && (
        <Button
          variant={avoided ? "secondary" : "ghost"}
          size="sm"
          aria-pressed={avoided}
          aria-label={`Less like this: ${title}`}
          onClick={() => {
            toggleAvoid({ id, title });
            announce(avoided ? "Okay, this can be suggested again." : "Got it. Pace will suggest less like this.");
          }}
          className={cn(avoided && "text-[oklch(0.85_0.11_22)]")}
        >
          {avoided ? <Check aria-hidden /> : <ThumbsDown aria-hidden />} Less like this
        </Button>
      )}
    </div>
  );
}

/** "What is a paper session?" — the plain-language explanation, right where the jargon appears. */
export function FormatHelp({ format, label }: { format: Format; label: string }) {
  const { data } = useGuide();
  const info = data?.formats.find((f) => f.format === format);
  if (!info) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex h-7 items-center gap-1 rounded-full bg-white/6 px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-white/12 hover:text-foreground"
        >
          <CircleHelp aria-hidden className="size-3.5" /> What is this?<span className="sr-only"> ({label.toLowerCase()})</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="glass-strong w-80 rounded-2xl p-4 text-sm" align="start">
        <p className="font-semibold">{info.label}</p>
        <p className="mt-2 text-muted-foreground">{info.what}</p>
        <p className="mt-2">
          <strong>Tip:</strong> <span className="text-muted-foreground">{info.tip}</span>
        </p>
        <p className="mt-2 text-xs text-subtle">
          {info.standing ? "Mostly standing and walking." : "Mostly seated."} {info.social ? "Involves talking with people." : "Mostly listening."}
        </p>
      </PopoverContent>
    </Popover>
  );
}
