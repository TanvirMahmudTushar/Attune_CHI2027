"use client";

import { ArrowLeft, ArrowRight, Check, Map as MapIcon, Volume2, VolumeX, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { Button } from "@/components/ui/button";
import { TOUR } from "@/lib/atti/lines";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Atti } from "./atti";
import { say, stopSpeaking, useVoice } from "./voice";

/*
 * Atti's guided tour. Atti opens each screen, points at one feature, explains it in words on
 * screen and out loud, and waits for Next. It never moves on by itself (WCAG 2.2.1), Escape ends it
 * at any time, the arrow keys step through it, and focus returns to where it was when it ends.
 */

interface TourState {
  index: number | null;
  start: () => void;
  go: (index: number) => void;
  end: () => void;
}

export const useTour = create<TourState>()((set) => ({
  index: null,
  start: () => set({ index: 0 }),
  go: (index) => set({ index: Math.max(0, Math.min(TOUR.length - 1, index)) }),
  end: () => set({ index: null }),
}));

export const startTour = () => useTour.getState().start();

/** A button that starts the tour (Settings, the command menu, Atti's menu). */
export function TourButton({ className }: { className?: string }) {
  return (
    <Button variant="outline" className={cn("mt-2", className)} onClick={startTour}>
      <MapIcon aria-hidden /> Take the tour with Atti
    </Button>
  );
}

type Rect = { x: number; y: number; w: number; h: number };
const PAD = 8;

const reducedMotion = () =>
  document.documentElement.dataset.calm === "true" ||
  document.documentElement.dataset.motion === "reduce" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The first visible element, trying each comma-separated selector in turn (not in page order). */
function visible(selectors: string): HTMLElement | null {
  for (const selector of selectors.split(",")) {
    for (const el of document.querySelectorAll<HTMLElement>(selector.trim())) {
      if (el.getClientRects().length > 0) return el;
    }
  }
  return null;
}

function rectOf(el: HTMLElement): Rect {
  const r = el.getBoundingClientRect();
  return { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 };
}

export function AttiTour() {
  const index = useTour((s) => s.index);
  const go = useTour((s) => s.go);
  const end = useTour((s) => s.end);
  const router = useRouter();
  const pathname = usePathname();
  const voiceOn = useStore((s) => s.settings.attiVoice);
  const setSetting = useStore((s) => s.setSetting);
  const { speaking } = useVoice();

  // What is shown for which step: a step is ready once its feature was found (or given up on).
  const [view, setView] = useState<{ index: number; rect: Rect | null } | null>(null);
  const ready = view !== null && view.index === index;
  const rect = ready ? view.rect : null;
  const target = useRef<HTMLElement | null>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const [bubbleSize, setBubbleSize] = useState({ w: 360, h: 220 });
  const returnFocus = useRef<HTMLElement | null>(null);

  const step = index === null ? null : TOUR[index];
  const last = index === TOUR.length - 1;

  // Remember where focus was, and put it back when the tour ends.
  useEffect(() => {
    if (index === null) return;
    if (!returnFocus.current) returnFocus.current = document.activeElement as HTMLElement | null;
  }, [index]);
  useEffect(() => {
    if (index !== null) return;
    stopSpeaking();
    returnFocus.current?.focus?.({ preventScroll: true });
    returnFocus.current = null;
    target.current = null;
  }, [index]);

  // Open the step's screen, wait for the feature to appear, bring it into view, then speak.
  useEffect(() => {
    if (!step || index === null) return;
    target.current = null;
    if (step.route && pathname !== step.route) {
      router.push(step.route);
      return; // runs again once the new screen is open
    }
    let cancelled = false;
    const t0 = performance.now();
    let timer = 0;
    const show = (el: HTMLElement | null) => {
      if (cancelled) return;
      target.current = el;
      if (el) {
        const r = el.getBoundingClientRect();
        const behavior = reducedMotion() ? "auto" : "smooth";
        if (window.innerWidth < 640) {
          // Phones: the bubble sits at the bottom, so bring the feature up under the top bar.
          if (r.top < 72 || r.top > window.innerHeight * 0.3) window.scrollTo({ top: r.top + window.scrollY - 84, behavior });
        } else if (r.top < 72 || r.bottom > window.innerHeight - 120) {
          el.scrollIntoView({ block: "center", behavior });
        }
      }
      timer = window.setTimeout(() => {
        if (cancelled) return;
        setView({ index, rect: el ? rectOf(el) : null });
        // A new screen moves focus to its heading; bring it back to the tour.
        nextBtn.current?.focus({ preventScroll: true });
        void say(step);
      }, el ? 420 : 60);
    };
    // The main feature gets 1.5 s to appear (data may still be loading) before the fallbacks count.
    const look = () => {
      if (cancelled) return;
      const waited = performance.now() - t0;
      const selectors = step.target && waited < 1500 ? step.target.split(",")[0] : step.target;
      const el = selectors ? visible(selectors) : null;
      if (el || !step.target || waited > 5000) show(el);
      else timer = window.setTimeout(look, 120);
    };
    look();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [step, index, pathname, router]);

  // Keep the highlight on the feature as the page scrolls or changes size.
  useEffect(() => {
    if (!ready || !target.current || index === null) return;
    const el = target.current;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setView({ index, rect: rectOf(el) }));
    };
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("scroll", update, { passive: true, capture: true });
    window.addEventListener("resize", update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("scroll", update, { capture: true });
      window.removeEventListener("resize", update);
    };
  }, [ready, index]);

  useLayoutEffect(() => {
    const el = bubble.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBubbleSize({ w: el.offsetWidth, h: el.offsetHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [index]);

  const next = useCallback(() => (last ? end() : index !== null && go(index + 1)), [last, end, go, index]);
  const back = useCallback(() => index !== null && index > 0 && go(index - 1), [go, index]);

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if (e.key === "Escape") {
        e.preventDefault();
        end();
      } else if (!typing && e.key === "ArrowRight") {
        e.preventDefault();
        next();
      } else if (!typing && e.key === "ArrowLeft") {
        e.preventDefault();
        back();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, end, next, back]);

  if (!step || index === null) return null;

  // Place the bubble below the feature if it fits, else above, else over the bottom of the screen.
  const vw = typeof window === "undefined" ? 1024 : window.innerWidth;
  const vh = typeof window === "undefined" ? 768 : window.innerHeight;
  const phone = vw < 640;
  let pos: React.CSSProperties;
  if (phone || !rect) {
    pos = phone ? { left: 12, right: 12, bottom: "calc(6.5rem + env(safe-area-inset-bottom))" } : { left: (vw - bubbleSize.w) / 2 + (vw >= 1024 ? 140 : 0), top: Math.max(24, (vh - bubbleSize.h) / 2) };
  } else {
    const below = rect.y + rect.h + 14;
    const above = rect.y - 14 - bubbleSize.h;
    const top = below + bubbleSize.h < vh - 16 ? below : above > 16 ? above : Math.max(16, vh - bubbleSize.h - 16);
    const left = Math.min(Math.max(16, rect.x + rect.w / 2 - bubbleSize.w / 2), vw - bubbleSize.w - 16);
    pos = { left, top };
  }

  return (
    <div className="atti-tour fixed inset-0 z-[70] print:hidden" data-ready={ready ? "" : undefined}>
      {/* Dim everything but the feature. Clicks on the dimmed page do nothing during the tour. */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />
      {rect ? (
        <div
          className="atti-spot pointer-events-none absolute top-0 left-0 rounded-2xl"
          style={{ transform: `translate(${rect.x}px, ${rect.y}px)`, width: rect.w, height: rect.h }}
        />
      ) : (
        <div className="atti-dim pointer-events-none absolute inset-0" />
      )}

      <div
        ref={bubble}
        role="dialog"
        aria-modal="false"
        aria-labelledby="atti-tour-title"
        aria-describedby="atti-tour-text"
        className="glass-strong absolute w-auto rounded-3xl bg-[oklch(0.17_0.03_265/0.96)]! p-5 shadow-2xl sm:w-[26rem] contrast:bg-background"
        style={pos}
      >
        <div className="flex gap-4">
          <Atti size={72} voice mood={last || index === 0 ? "happy" : "idle"} waving={index === 0 || last} className="-mt-1 -ml-1 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium tracking-[0.14em] text-subtle uppercase">
              Tour · {index + 1} of {TOUR.length}
            </p>
            <h2 id="atti-tour-title" className="mt-1 text-lg font-semibold tracking-tight">
              {step.title}
            </h2>
            <p id="atti-tour-text" aria-live="polite" className="mt-1.5 text-[0.95rem] leading-relaxed text-muted-foreground">
              {step.text}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              if (voiceOn) stopSpeaking();
              setSetting("attiVoice", !voiceOn);
            }}
            aria-pressed={!voiceOn}
            aria-label={voiceOn ? "Mute Atti" : "Unmute Atti"}
            title={voiceOn ? "Mute Atti" : "Unmute Atti"}
          >
            {voiceOn ? <Volume2 aria-hidden className={cn(speaking && "text-sky")} /> : <VolumeX aria-hidden />}
          </Button>
          <div className="mr-auto flex gap-1" aria-hidden>
            {TOUR.map((t, i) => (
              <span key={t.id} className={cn("h-1.5 rounded-full transition-all", i === index ? "w-4 bg-foreground" : "w-1.5 bg-white/25")} />
            ))}
          </div>
          <Button variant="ghost" onClick={back} disabled={index === 0}>
            <ArrowLeft aria-hidden /> Back
          </Button>
          <Button ref={nextBtn} variant="aurora" onClick={next}>
            {last ? (
              <>
                <Check aria-hidden /> Done
              </>
            ) : (
              <>
                Next <ArrowRight aria-hidden />
              </>
            )}
          </Button>
        </div>

        <button
          type="button"
          onClick={end}
          className="absolute top-3 right-3 grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-white/8 hover:text-foreground"
          aria-label="End the tour"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  );
}
