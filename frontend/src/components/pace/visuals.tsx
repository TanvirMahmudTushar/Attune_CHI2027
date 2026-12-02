"use client";

import { motion } from "motion/react";
import { useAnimatedNumber } from "./energy-ring";

/**
 * Decorative visuals. Each one is aria-hidden or paired with text: the same facts are always
 * written out nearby, so nothing depends on seeing a picture.
 */

export function NumberTicker({ value, className }: { value: number; className?: string }) {
  const shown = useAnimatedNumber(value, 1.6);
  return <span className={className}>{Math.round(shown).toLocaleString("en-GB")}</span>;
}

/** Fills as a start time approaches (over the last hour). */
export function CountdownRing({ minutes, size = 72 }: { minutes: number; size?: number }) {
  const f = minutes <= 0 ? 1 : Math.max(0.04, 1 - Math.min(minutes, 60) / 60);
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90">
        <defs>
          <linearGradient id="cd-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="oklch(0.88 0.15 165)" />
            <stop offset="1" stopColor="oklch(0.72 0.19 292)" />
          </linearGradient>
        </defs>
        <circle cx="20" cy="20" r="17" fill="none" stroke="oklch(1 0 0 / 0.08)" strokeWidth="3" />
        <motion.circle
          cx="20"
          cy="20"
          r="17"
          fill="none"
          stroke="url(#cd-g)"
          strokeWidth="3"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: f }}
          transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <span className="font-mono text-sm font-semibold tabular-nums">{minutes <= 0 ? "Now" : minutes < 100 ? `${minutes}′` : `${Math.round(minutes / 60)}h`}</span>
    </span>
  );
}

/** The conference day from morning to evening, with a glowing dot at "now". */
export function DayProgress({ fraction, startLabel, endLabel }: { fraction: number; startLabel: string; endLabel: string }) {
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <div className="w-full" aria-hidden>
      <div className="relative h-1.5 rounded-full bg-white/8">
        <motion.div
          className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,var(--aurora-mint),var(--aurora-sky),var(--aurora-violet))]"
          initial={{ width: 0 }}
          animate={{ width: `${f * 100}%` }}
          transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
        />
        <motion.div
          className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-black shadow-[0_0_16px_oklch(0.8_0.13_228)]"
          initial={{ left: 0 }}
          animate={{ left: `${f * 100}%` }}
          transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>
      <div className="mt-2 flex justify-between font-mono text-[0.7rem] text-subtle tabular-nums">
        <span>{startLabel}</span>
        <span>{endLabel}</span>
      </div>
    </div>
  );
}
