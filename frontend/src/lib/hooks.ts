"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useMeta } from "./api/queries";
import { useStore } from "./store";
import { formatDay, formatRange, formatTime, spokenRange, type Clock } from "./time";

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

export const useOnline = () =>
  useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

/** Time formatting bound to the conference time zone and the person's 12/24 h choice. */
export function useTimeFormat() {
  const { data: meta } = useMeta();
  const clock: Clock = useStore((s) => s.settings.clock);
  const tz = meta?.conference.timezone ?? "UTC";
  return {
    tz,
    ready: !!meta,
    time: (ms: number) => formatTime(ms, tz, clock),
    range: (a: number, b: number) => formatRange(a, b, tz, clock),
    spoken: (a: number, b: number) => spokenRange(a, b, tz, clock),
    day: formatDay,
  };
}

export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** The conference day to show by default: today if it is a conference day, else the first day. */
export function useDefaultDay(nowMs: number | null): string | undefined {
  const { data: meta } = useMeta();
  if (!meta) return undefined;
  const days = meta.conference.days;
  if (nowMs !== null) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: meta.conference.timezone }).format(nowMs);
    if (days.includes(today)) return today;
  }
  return days[0];
}

const motionQuery = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (cb: () => void) => {
  const mq = window.matchMedia(motionQuery);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** True when the OS asks for less motion, or the person chose Reduce motion / Calm mode in Attune. */
export function useLessMotion(): boolean {
  const os = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(motionQuery).matches,
    () => false,
  );
  const motion = useStore((s) => s.settings.motion);
  const calm = useStore((s) => s.settings.calm);
  return os || motion === "reduce" || calm;
}
