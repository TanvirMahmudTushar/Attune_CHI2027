"use client";

import { Battery, BatteryFull, BatteryLow, Footprints, MessagesSquare, Sparkles, Users, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, type ReactNode } from "react";
import { BackLink, PageHeader } from "@/components/pace/page";
import { Spotlight } from "@/components/pace/spotlight";
import { ErrorState } from "@/components/pace/states";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useBuildPlan, useConferenceNow, useMeta } from "@/lib/api/queries";
import type { Sensitivity } from "@/lib/api/types";
import { announce } from "@/lib/announce";
import { useDefaultDay, useOnline } from "@/lib/hooks";
import { LEVELS, plural, SENSITIVITY } from "@/lib/labels";
import { hasInterests, useStore } from "@/lib/store";
import { formatDay } from "@/lib/time";
import { cn } from "@/lib/utils";

const LEVEL_ICON: Record<"low" | "medium" | "high", LucideIcon> = { low: BatteryLow, medium: Battery, high: BatteryFull };

function Segmented({ label, icon, value, onChange, description }: { label: string; icon: ReactNode; value: Sensitivity; onChange: (v: Sensitivity) => void; description: string }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={`${id}-l`} aria-describedby={`${id}-d`} className="py-4 first:pt-0 last:pb-0">
      <p id={`${id}-l`} className="flex items-center gap-2 font-medium">
        {icon} {label}
      </p>
      <p id={`${id}-d`} className="mt-0.5 mb-3 text-sm text-muted-foreground">
        {description}
      </p>
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(v) => v && onChange(v as Sensitivity)}
        className="grid w-full grid-cols-3 gap-1 rounded-xl bg-white/4 p-1"
        aria-label={label}
      >
        {(["low", "normal", "high"] as const).map((s) => (
          <ToggleGroupItem
            key={s}
            value={s}
            className="h-11 rounded-lg text-sm text-muted-foreground data-[state=on]:bg-white data-[state=on]:text-black data-[state=on]:shadow-[0_6px_20px_-8px_white]"
          >
            {SENSITIVITY[s]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

const REST_OPTIONS = [
  { id: "120", label: "Every 2 hours" },
  { id: "150", label: "Every 2 hours 30 minutes" },
  { id: "180", label: "Every 3 hours" },
  { id: "off", label: "No reminder" },
];

export function EnergyView() {
  const { data: meta } = useMeta();
  const nowMs = useConferenceNow();
  const fallback = useDefaultDay(nowMs);
  const params = useSearchParams();
  const router = useRouter();
  const online = useOnline();
  const energy = useStore((s) => s.energy);
  const setEnergy = useStore((s) => s.setEnergy);
  const personal = useStore((s) => hasInterests(s));
  const existing = useStore((s) => s.plans);
  const build = useBuildPlan();

  const days = meta?.conference.days ?? [];
  const asked = params.get("day");
  const day = asked && days.includes(asked) ? asked : fallback;
  const hasPlan = !!day && (existing[day]?.uids.length ?? 0) > 0;
  const budget = energy.level === "custom" ? (energy.budget ?? 10) : LEVELS[energy.level].budget;

  const go = () => {
    if (!day) return;
    build.mutate(day, {
      onSuccess: (plan) => {
        announce(`Your plan is ready: ${plural(plan.summary.sessions, "session")}, ${plan.energy_used} of ${plan.budget} energy points.`);
        router.push(`/plan?day=${day}`);
      },
    });
  };

  return (
    <>
      <PageHeader
        title="Your energy"
        eyebrow="Step 2 of 2"
        heading="How much energy do you have?"
        lead="Pace uses this to decide how much to plan and where to leave breaks. These are your own estimates, not medical advice. You can change them at any time."
        back={<BackLink href={day ? `/plan?day=${day}` : "/plan"}>My plan</BackLink>}
      />
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        {days.length > 0 && day && (
          <div className="max-w-sm space-y-2">
            <label className="text-sm font-medium" id="day-label">
              Day to plan
            </label>
            <Select value={day} onValueChange={(v) => router.replace(`/plan/energy?day=${v}`, { scroll: false })}>
              <SelectTrigger className="glass h-11! w-full rounded-xl px-3.5" aria-labelledby="day-label">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {days.map((d) => (
                  <SelectItem key={d} value={d} className="min-h-10">
                    {formatDay(d, "long")}
                    {(existing[d]?.uids.length ?? 0) > 0 ? " (has a plan)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <fieldset>
          <legend className="mb-3 text-sm font-medium">Energy for this day</legend>
          <RadioGroup
            value={energy.level}
            onValueChange={(v) => setEnergy({ level: v as typeof energy.level, budget: v === "custom" ? budget : energy.budget })}
            className="grid gap-3 sm:grid-cols-3"
          >
            {(["low", "medium", "high"] as const).map((lvl, i) => {
              const Icon = LEVEL_ICON[lvl];
              const selected = energy.level === lvl;
              return (
                <label
                  key={lvl}
                  className={cn(
                    "glass relative flex cursor-pointer flex-col gap-3 rounded-2xl p-5 transition-all has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
                    selected ? "border-[oklch(0.86_0.15_165/60%)] bg-[oklch(0.86_0.15_165/9%)] shadow-[0_0_0_1px_oklch(0.86_0.15_165/45%),0_24px_60px_-24px_oklch(0.86_0.15_165/55%)]" : "hover:bg-white/5",
                  )}
                >
                  <RadioGroupItem value={lvl} className="sr-only" />
                  {selected && (
                    <span className="absolute top-4 right-4 rounded-full bg-mint px-2 py-0.5 text-[0.65rem] font-semibold text-black" aria-hidden>
                      Selected
                    </span>
                  )}
                  <span className="flex items-center justify-between">
                    <Icon aria-hidden className={cn("size-7", selected ? "text-mint" : "text-subtle")} />
                    <span className={cn("flex gap-0.5", selected && "invisible")} aria-hidden>
                      {[0, 1, 2].map((k) => (
                        <span key={k} className={cn("h-4 w-1.5 rounded-full", k <= i ? (selected ? "bg-mint" : "bg-white/40") : "bg-white/10")} />
                      ))}
                    </span>
                  </span>
                  <span>
                    <span className="block text-lg font-semibold">{LEVELS[lvl].label}</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{LEVELS[lvl].hint}</span>
                    <span className="mt-2 block font-mono text-xs text-subtle">{LEVELS[lvl].budget} points</span>
                  </span>
                </label>
              );
            })}
            <RadioGroupItem value="custom" className="sr-only" aria-label={`Custom: ${budget} points`} disabled={energy.level !== "custom"} />
          </RadioGroup>
        </fieldset>

        <Spotlight className="p-5">
          <div className="flex items-center justify-between gap-3">
            <label id="points-label" className="font-medium">
              Or set an exact number of points
            </label>
            <motion.span key={budget} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="font-mono text-2xl font-semibold tabular-nums">
              {budget}
            </motion.span>
          </div>
          <Slider
            min={2}
            max={24}
            step={1}
            value={[budget]}
            onValueChange={([v]) => setEnergy({ level: "custom", budget: v ?? budget })}
            thumbLabel="Energy points for the day"
            valueText={`${budget} points`}
            className="mt-3"
          />
          <p className="text-xs text-subtle">A 90-minute paper session is about 3 points. Low is 6, medium 10, high 14.</p>
        </Spotlight>

        <Spotlight as="section" className="p-5" aria-labelledby="tires-h">
          <h2 id="tires-h" className="text-lg font-semibold">
            What tires you?
          </h2>
          <p className="mt-1 mb-5 text-sm text-muted-foreground">Compared with most people at a conference. This changes how much each session costs.</p>
          <div className="divide-y divide-white/6">
            <Segmented
              label="Crowds and noise"
              icon={<Users aria-hidden className="size-4 text-sky" />}
              description="Big halls, poster sessions, receptions."
              value={energy.crowds}
              onChange={(v) => setEnergy({ crowds: v })}
            />
            <Segmented
              label="Walking and standing"
              icon={<Footprints aria-hidden className="size-4 text-mint" />}
              description="Changing floors or buildings, standing at posters and demos."
              value={energy.walking}
              onChange={(v) => setEnergy({ walking: v })}
            />
            <Segmented
              label="Talking with people"
              icon={<MessagesSquare aria-hidden className="size-4 text-violet" />}
              description="Meet-ups, demos, panels with discussion."
              value={energy.social}
              onChange={(v) => setEnergy({ social: v })}
            />
          </div>
        </Spotlight>

        <Spotlight as="section" className="space-y-5 p-5" aria-labelledby="breaks-h">
          <h2 id="breaks-h" className="text-lg font-semibold">
            Breaks
          </h2>
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
            <span>
              <span className="block font-medium">Keep lunch free</span>
              <span className="block text-sm text-muted-foreground">No sessions over the lunch break.</span>
            </span>
            <Switch checked={energy.keepLunchFree} onCheckedChange={(v) => setEnergy({ keepLunchFree: v })} aria-label="Keep lunch free" />
          </label>
          <div className="space-y-2">
            <label id="rest-label" className="block font-medium">
              Warn me when I go too long without a real break
            </label>
            <Select value={energy.restEveryMinutes === null ? "off" : String(energy.restEveryMinutes)} onValueChange={(k) => setEnergy({ restEveryMinutes: k === "off" ? null : Number(k) })}>
              <SelectTrigger className="glass h-11! w-full max-w-sm rounded-xl px-3.5" aria-labelledby="rest-label">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REST_OPTIONS.map((o) => (
                  <SelectItem key={o.id} value={o.id} className="min-h-10">
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </Spotlight>

        {!personal && (
          <p className="flex items-start gap-3 rounded-2xl border border-[oklch(0.72_0.19_292/25%)] bg-[oklch(0.72_0.19_292/8%)] p-4 text-sm">
            <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0 text-violet" />
            <span>
              You have not chosen interests, so Pace will plan a taste of CHI.{" "}
              <Link className="font-medium underline underline-offset-4" href="/interests">
                Choose interests
              </Link>{" "}
              for a plan around your topics.
            </span>
          </p>
        )}

        {build.isError && <ErrorState error={build.error} onRetry={go} />}

        <div className="glass-strong sticky bottom-24 z-20 flex flex-wrap items-center gap-3 rounded-2xl p-2.5 lg:bottom-6">
          <Button type="submit" variant="aurora" size="lg" className="h-12 px-7 text-base" disabled={!day || build.isPending || !online}>
            <Sparkles aria-hidden className={cn(build.isPending && "animate-spin")} />
            {build.isPending ? "Building your day…" : hasPlan ? `Build a new plan for ${day ? formatDay(day) : ""}` : "Build my day"}
          </Button>
          {hasPlan && day && (
            <Button asChild variant="outline" size="lg">
              <Link href={`/plan?day=${day}`}>Keep my sessions</Link>
            </Button>
          )}
        </div>
        {!online && <p className="text-sm text-muted-foreground">You are offline. Building a plan needs a connection.</p>}
        {hasPlan && <p className="text-xs text-subtle">A new plan keeps sessions you marked “Must go”. Your settings are saved already, so “Keep my sessions” just updates the numbers.</p>}
      </form>
    </>
  );
}
