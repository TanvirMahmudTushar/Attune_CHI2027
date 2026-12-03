"use client";

import { useEffect, useId, useRef, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { registerMouth, useVoice } from "./voice";

/*
 * Atti, Attune's robot guide. Its antenna is one of Pittsburgh's yellow arch bridges (CHI 2027),
 * its chest light is your energy for the day, and it listens through big headphones.
 *
 * Performance: the drawing is one still SVG. Everything that moves (floating, blinking, glancing,
 * following the pointer, waving, the heartbeat, the antenna lights and the mouth) is a separate
 * layer animated only with transform and opacity, which the GPU composites without repainting.
 * Reduced motion and Calm mode stop all of it (see globals.css).
 */

export type AttiMood = "idle" | "happy" | "think";

// ---- staying alive cheaply --------------------------------------------------------------------------
// One timer for every Atti on screen starts a short blink or glance now and then. Nothing runs in
// between, so an idle Atti costs nothing per frame. Off with reduced motion, Calm mode or a
// hidden tab.

const alive = new Set<HTMLElement>();
let lifeTimer = 0;

const calmOrReduced = () =>
  document.documentElement.dataset.calm === "true" ||
  document.documentElement.dataset.motion === "reduce" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function flag(el: HTMLElement, name: "blink" | "glance", value: string, ms: number) {
  el.dataset[name] = value;
  window.setTimeout(() => delete el.dataset[name], ms);
}

function live() {
  if (document.hidden || calmOrReduced()) return;
  for (const el of alive) {
    if (Math.random() < 0.13) {
      flag(el, "blink", "", 220);
      // Now and then, a double blink.
      if (Math.random() < 0.25) window.setTimeout(() => flag(el, "blink", "", 220), 330);
    }
    if (!el.hasAttribute("data-tracking") && !el.hasAttribute("data-glance") && Math.random() < 0.05) {
      flag(el, "glance", Math.random() < 0.5 ? "l" : "r", 1500);
    }
  }
}

function bringToLife(el: HTMLElement): () => void {
  alive.add(el);
  lifeTimer ||= window.setInterval(live, 700);
  return () => {
    alive.delete(el);
    if (!alive.size) {
      window.clearInterval(lifeTimer);
      lifeTimer = 0;
    }
  };
}

const VIEW = {
  full: { x: 0, y: -2, w: 120, h: 124 },
  head: { x: 6, y: -3, w: 108, h: 86 },
} as const;

// The bridge on its head: an outer and an inner arch joined by struts. Quadratic curves with the
// control point half-way across, so x moves linearly along each curve.
const OUTER = { x0: 36, x1: 84, y: 11, c: -13 };
const INNER = { x0: 40.5, x1: 79.5, y: 11, c: 0 };
const archY = (a: typeof OUTER, x: number) => {
  const t = (x - a.x0) / (a.x1 - a.x0);
  return (1 - t) ** 2 * a.y + 2 * t * (1 - t) * a.c + t ** 2 * a.y;
};
const STRUTS = [46, 53, 60, 67, 74].map((x) => `M${x} ${(archY(OUTER, x) + 0.9).toFixed(2)}V${archY(INNER, x).toFixed(2)}`).join("");

export function Atti({
  size = 96,
  variant = "full",
  mood = "idle",
  still = false,
  talking = false,
  waving = false,
  voice = false,
  className,
  style,
}: {
  size?: number;
  variant?: "full" | "head";
  mood?: AttiMood;
  /** No idle animation (e.g. many Attis on one screen). */
  still?: boolean;
  /** Talk without a voice (e.g. while an answer is being written). */
  talking?: boolean;
  waving?: boolean;
  /** Let the mouth follow Atti's voice. */
  voice?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const u = (n: string) => `url(#${id}-${n})`;
  const v = VIEW[variant];
  const viewBox = `${v.x} ${v.y} ${v.w} ${v.h}`;
  // Where a point of the drawing sits in the box, as a percentage (for the HTML glow layers).
  const at = (x: number, y: number) => {
    const s = Math.max(v.w, v.h);
    const ox = (s - v.w) / 2;
    const oy = (s - v.h) / 2;
    return { left: `${((x - v.x + ox) / s) * 100}%`, top: `${((y - v.y + oy) / s) * 100}%` };
  };
  const root = useRef<HTMLSpanElement>(null);
  const mouthRef = useRef<HTMLSpanElement>(null);
  const { speaking: voiceSpeaking } = useVoice();
  const speaking = talking || (voice && voiceSpeaking);
  useEffect(() => {
    if (!voice || !mouthRef.current) return;
    return registerMouth(mouthRef.current);
  }, [voice]);
  useEffect(() => {
    if (still || !root.current) return;
    return bringToLife(root.current);
  }, [still]);

  const mouthOrigin = at(60, 53.4);
  const shoulder = at(80.5, 80.5);

  return (
    <span
      ref={root}
      className={cn("atti", still && "atti-still", talking && "atti-talking", waving && "atti-waving", className)}
      data-mood={mood}
      data-speaking={speaking ? "" : undefined}
      data-variant={variant}
      style={{ width: size, height: size, fontSize: size, ...style }}
      aria-hidden
    >
      {variant === "full" && <span className="atti-shadow" style={{ ...at(60, 117.5) }} />}
      <span className="atti-float">
        {/* The still drawing */}
        <svg viewBox={viewBox} focusable="false" className="atti-layer">
          <defs>
            <radialGradient id={`${id}-shell`} cx="0.36" cy="0.24" r="0.92">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.35" stopColor="#f8eee2" />
              <stop offset="0.72" stopColor="#ead7c2" />
              <stop offset="1" stopColor="#c4a287" />
            </radialGradient>
            <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="0.35" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="0.8" stopColor="#7a4e2f" stopOpacity="0" />
              <stop offset="1" stopColor="#7a4e2f" stopOpacity="0.28" />
            </linearGradient>
            <radialGradient id={`${id}-teal`} cx="0.35" cy="0.28" r="0.85">
              <stop offset="0" stopColor="#6fd3d0" />
              <stop offset="0.55" stopColor="#2b8a8f" />
              <stop offset="1" stopColor="#174f56" />
            </radialGradient>
            <radialGradient id={`${id}-coral`} cx="0.35" cy="0.3" r="0.85">
              <stop offset="0" stopColor="#ff9b78" />
              <stop offset="1" stopColor="#c8502f" />
            </radialGradient>
            <linearGradient id={`${id}-visor`} x1="0.2" y1="0" x2="0.5" y2="1">
              <stop offset="0" stopColor="#2a3743" />
              <stop offset="0.5" stopColor="#111820" />
              <stop offset="1" stopColor="#05080b" />
            </linearGradient>
            <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffe08a" />
              <stop offset="0.6" stopColor="#f5b53b" />
              <stop offset="1" stopColor="#d48a1d" />
            </linearGradient>
            <linearGradient id={`${id}-heart`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff1c4" />
              <stop offset="0.5" stopColor="#ffc24d" />
              <stop offset="1" stopColor="#ff8a4c" />
            </linearGradient>
            <clipPath id={`${id}-visorclip`}>
              <rect x="33" y="28" width="54" height="34" rx="16" />
            </clipPath>
          </defs>

          {variant === "full" && (
            <g>
              {/* Wheels */}
              <rect x="44" y="102" width="13" height="10" rx="5" fill={u("teal")} />
              <rect x="63" y="102" width="13" height="10" rx="5" fill={u("teal")} />
              <path d="M47 109.6h7M66 109.6h7" stroke="#8ff6ff" strokeWidth="1.3" strokeLinecap="round" strokeOpacity="0.9" />
              {/* Body */}
              <ellipse cx="60" cy="90" rx="23" ry="17.5" fill={u("shell")} />
              <ellipse cx="60" cy="90" rx="23" ry="17.5" fill="none" stroke={u("rim")} strokeWidth="1.2" />
              {/* Left arm, resting */}
              <ellipse cx="37.5" cy="89" rx="5.6" ry="9.5" transform="rotate(18 37.5 89)" fill={u("shell")} />
              <ellipse cx="35.4" cy="95.5" rx="4" ry="3" transform="rotate(18 35.4 95.5)" fill={u("teal")} />
              {/* Chest light: today's energy */}
              <circle cx="60" cy="90" r="8.6" fill="#1b2730" />
              <circle cx="60" cy="90" r="8.6" fill="none" stroke={u("teal")} strokeWidth="1.6" />
              <path d="M60 94.6c-6.6-4.3-5-9.3-1.9-8.7 1 .2 1.5.9 1.9 1.7.4-.8.9-1.5 1.9-1.7 3.1-.6 4.7 4.4-1.9 8.7z" fill={u("heart")} />
              {/* Lanyard and CHI badge */}
              <path d="M53 76.5 66.5 95" stroke="#2b8a8f" strokeWidth="1.3" />
              <rect x="64" y="94" width="9.5" height="11.5" rx="1.8" fill="#fbf7f1" stroke="#d9c7b4" strokeWidth="0.6" />
              <path d="M65.8 100.6q3-4 6 0" fill="none" stroke="#f5b53b" strokeWidth="1.2" strokeLinecap="round" />
              <path d="M66 102.6h5.5" stroke="#2b8a8f" strokeWidth="0.9" strokeLinecap="round" />
            </g>
          )}

          {/* Scarf */}
          <path d="M35.5 69.5Q60 82 84.5 69.5l1.8 6.4Q60 90.5 33.7 75.9z" fill={u("teal")} />
          <path d="M37 71.2Q60 82.6 83 71.2" fill="none" stroke="#9be7e3" strokeOpacity="0.55" strokeWidth="0.9" />
          {variant === "full" && <path d="M73 77.5l4.5 10.5-5 .6-2.6-9.6z" fill={u("teal")} />}

          {/* Antenna: posts and the arch bridge */}
          <path d="M46 22 41.5 11.5M74 22 78.5 11.5" stroke="#1f6970" strokeWidth="3" strokeLinecap="round" />
          <path d={`M${OUTER.x0} ${OUTER.y}Q60 ${OUTER.c} ${OUTER.x1} ${OUTER.y}`} fill="none" stroke={u("gold")} strokeWidth="3.4" strokeLinecap="round" />
          <path d={`M${INNER.x0} ${INNER.y}Q60 ${INNER.c} ${INNER.x1} ${INNER.y}`} fill="none" stroke={u("gold")} strokeWidth="1.7" strokeLinecap="round" />
          <path d={STRUTS} stroke="#e09a26" strokeWidth="1.7" />
          <path d={`M${OUTER.x0 + 4} ${OUTER.y - 3.2}Q60 ${OUTER.c + 2} ${OUTER.x1 - 4} ${OUTER.y - 3.2}`} fill="none" stroke="#fff6d0" strokeOpacity="0.7" strokeWidth="0.8" strokeLinecap="round" />
          <circle cx={OUTER.x0} cy={OUTER.y} r="3" fill="#fff4cc" />
          <circle cx={OUTER.x1} cy={OUTER.y} r="3" fill="#fff4cc" />

          {/* Headphones */}
          <circle cx="23" cy="45" r="10.6" fill={u("coral")} />
          <circle cx="97" cy="45" r="10.6" fill={u("coral")} />
          <circle cx="22" cy="45" r="7.8" fill={u("teal")} />
          <circle cx="98" cy="45" r="7.8" fill={u("teal")} />
          <path d="M17.6 41.2a6 6 0 0 1 5-3M93.6 41.2a6 6 0 0 1 5-3" fill="none" stroke="#c8fbf8" strokeOpacity="0.7" strokeWidth="1.2" strokeLinecap="round" />

          {/* Head */}
          <rect x="24" y="18" width="72" height="54" rx="25" fill={u("shell")} />
          <rect x="24.6" y="18.6" width="70.8" height="52.8" rx="24.4" fill="none" stroke={u("rim")} strokeWidth="1.3" />
          <path d="M33 29q8-8.5 22-9" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeOpacity="0.9" />

          {/* Face */}
          <rect x="33" y="28" width="54" height="34" rx="16" fill={u("visor")} />
          <g clipPath={u("visorclip")}>
            <path d="M62 28h13L57 62H44z" fill="#ffffff" fillOpacity="0.05" />
            <path d="M40 31.5q20-5 40 0" fill="none" stroke="#ffffff" strokeOpacity="0.2" strokeWidth="1.4" strokeLinecap="round" />
          </g>
          <rect x="33" y="28" width="54" height="34" rx="16" fill="none" stroke="#000000" strokeOpacity="0.35" strokeWidth="1" />
          <ellipse cx="40.5" cy="54.5" rx="3.4" ry="1.9" fill="#ff8a6b" fillOpacity="0.55" />
          <ellipse cx="79.5" cy="54.5" rx="3.4" ry="1.9" fill="#ff8a6b" fillOpacity="0.55" />
        </svg>

        {/* Antenna lights and chest light: glows that pulse */}
        <span className="atti-glow atti-bulb" style={{ ...at(OUTER.x0, OUTER.y) }} />
        <span className="atti-glow atti-bulb" style={{ ...at(OUTER.x1, OUTER.y) }} />
        {variant === "full" && <span className="atti-glow atti-heart" style={{ ...at(60, 90) }} />}

        {/* Right arm: waves */}
        {variant === "full" && (
          <span className="atti-layer atti-arm" style={{ transformOrigin: `${shoulder.left} ${shoulder.top}` }}>
            <svg viewBox={viewBox} focusable="false">
              <ellipse cx="82.5" cy="89" rx="5.6" ry="9.5" transform="rotate(-18 82.5 89)" fill={u("shell")} />
              <ellipse cx="84.6" cy="95.5" rx="4" ry="3" transform="rotate(-18 84.6 95.5)" fill={u("teal")} />
            </svg>
          </span>
        )}

        {/* Eyes: follow the pointer, glance about and blink */}
        <span className="atti-layer atti-eyes">
          <span className="atti-layer atti-look">
            <span className="atti-layer atti-blink" style={{ transformOrigin: `50% ${at(60, 45).top}` }}>
              <svg viewBox={viewBox} focusable="false">
                <defs>
                  <linearGradient id={`${id}-eye`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#f2ffff" />
                    <stop offset="1" stopColor="#6eeeff" />
                  </linearGradient>
                </defs>
                <g className="atti-pill">
                  <rect x="42.2" y="34.6" width="13.6" height="17.8" rx="6.8" fill="#5fe9ff" fillOpacity="0.2" />
                  <rect x="64.2" y="34.6" width="13.6" height="17.8" rx="6.8" fill="#5fe9ff" fillOpacity="0.2" />
                  <rect x="44.5" y="37" width="9" height="13" rx="4.5" fill={u("eye")} />
                  <rect x="66.5" y="37" width="9" height="13" rx="4.5" fill={u("eye")} />
                  <circle cx="47.6" cy="40.3" r="1.5" fill="#ffffff" />
                  <circle cx="69.6" cy="40.3" r="1.5" fill="#ffffff" />
                </g>
                <g className="atti-arc" fill="none" strokeLinecap="round">
                  <path d="M44 46.5q5-7 10 0M66 46.5q5-7 10 0" stroke="#5fe9ff" strokeOpacity="0.25" strokeWidth="6" />
                  <path d="M44 46.5q5-7 10 0M66 46.5q5-7 10 0" stroke={u("eye")} strokeWidth="3.2" />
                </g>
              </svg>
            </span>
          </span>
        </span>

        {/* Mouth: follows the voice */}
        <span ref={mouthRef} className="atti-layer atti-mouth" style={{ transformOrigin: `${mouthOrigin.left} ${mouthOrigin.top}` }}>
          <svg viewBox={viewBox} focusable="false">
            <path d="M56.2 53.4q3.8 5.4 7.6 0q-3.8 1.6-7.6 0z" fill="#ff8a6b" />
          </svg>
        </span>
      </span>
    </span>
  );
}
