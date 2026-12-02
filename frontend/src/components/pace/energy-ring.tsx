"use client";

import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useId, useState } from "react";
import { points } from "@/lib/labels";
import { useLessMotion } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 });

/** Eases a number towards its new value. Instant when motion is reduced. */
export function useAnimatedNumber(value: number, duration = 0.9): number {
  const less = useLessMotion();
  const mv = useMotionValue(value);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (less) {
      mv.jump(value);
      return;
    }
    const controls = animate(mv, value, { duration, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setShown(v) });
    return () => controls.stop();
  }, [value, duration, less, mv]);
  return less ? value : shown;
}

/**
 * Energy used against the day's budget, drawn as a ring with one segment per point (like counting
 * spoons). It is a real meter for screen readers, and the numbers are always written out: colour
 * is never the only cue. The ring turns rose only when the plan is over budget.
 */
export function EnergyRing({
  used,
  budget,
  size = 168,
  label = "Energy for the day",
  className,
  compact = false,
}: {
  used: number;
  budget: number;
  size?: number;
  label?: string;
  className?: string;
  compact?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const less = useLessMotion();
  const over = used > budget + 1e-9;
  const frac = Math.min(1, used / Math.max(budget, 0.01));
  const shown = useAnimatedNumber(used);
  const left = Math.max(0, budget - used);
  const stroke = compact ? 7 : 10;
  const r = 50 - stroke / 2 - 2;
  const c = 2 * Math.PI * r;
  const segs = Math.round(budget);
  const progress = useMotionValue(less ? frac : 0);
  const dash = useTransform(progress, (p) => `${p * c} ${c}`);

  useEffect(() => {
    if (less) {
      progress.set(frac);
      return;
    }
    const controls = animate(progress, frac, { duration: 1.1, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [frac, less, progress]);

  const valueText = `${points(used)} of ${budget.toLocaleString("en-GB")} planned${over ? ", over your budget" : ""}`;

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={budget}
      aria-valuenow={Math.min(used, budget)}
      aria-valuetext={valueText}
      className={cn("relative grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden focusable="false">
        <defs>
          <linearGradient id={`g-${id}`} x1="0" y1="0" x2="1" y2="1">
            {over ? (
              <>
                <stop offset="0" stopColor="oklch(0.78 0.17 20)" />
                <stop offset="1" stopColor="oklch(0.7 0.2 355)" />
              </>
            ) : (
              <>
                <stop offset="0" stopColor="oklch(0.88 0.15 165)" />
                <stop offset="0.5" stopColor="oklch(0.8 0.13 228)" />
                <stop offset="1" stopColor="oklch(0.72 0.19 292)" />
              </>
            )}
          </linearGradient>
          <filter id={`glow-${id}`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <circle cx="50" cy="50" r={r} fill="none" stroke="oklch(1 0 0 / 0.08)" strokeWidth={stroke} />
        <motion.circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={`url(#g-${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          style={{ strokeDasharray: dash }}
          filter={`url(#glow-${id})`}
        />
        {segs >= 2 && segs <= 30 &&
          Array.from({ length: segs }, (_, i) => {
            const a = (i / segs) * Math.PI * 2;
            const r1 = r - stroke / 2 - 0.5;
            const r2 = r + stroke / 2 + 0.5;
            return (
              <line
                key={i}
                x1={50 + r1 * Math.cos(a)}
                y1={50 + r1 * Math.sin(a)}
                x2={50 + r2 * Math.cos(a)}
                y2={50 + r2 * Math.sin(a)}
                stroke="black"
                strokeWidth={compact ? 1.4 : 1.8}
              />
            );
          })}
      </svg>
      <div className="relative text-center" aria-hidden>
        <div className={cn("font-mono font-semibold tracking-tight tabular-nums", compact ? "text-base" : "text-4xl")}>
          {fmt(shown)}
          <span className={cn("text-subtle", compact ? "text-[0.65rem]" : "text-lg")}>/{fmt(budget)}</span>
        </div>
        {!compact && (
          <div className={cn("mt-1 text-xs", over ? "text-[oklch(0.85_0.11_22)]" : "text-muted-foreground")}>
            {over ? `${fmt(used - budget)} over budget` : `${fmt(left)} ${left === 1 ? "point" : "points"} left`}
          </div>
        )}
      </div>
    </div>
  );
}
