/**
 * All times are shown in the conference's time zone, never the device's: a plan made at home
 * must read the same in Barcelona. Formatting uses Intl only (no date library).
 */

export type Clock = "24h" | "12h";

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(key: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", opts);
    cache.set(key, f);
  }
  return f;
}

export function formatTime(ms: number, tz: string, clock: Clock = "24h"): string {
  const f = fmt(`t|${tz}|${clock}`, { hour: clock === "12h" ? "numeric" : "2-digit", minute: "2-digit", hour12: clock === "12h", timeZone: tz });
  return f.format(ms).replace(/\s?([ap])m$/i, (_m, p: string) => ` ${p.toLowerCase()}m`);
}

export function formatRange(start: number, end: number, tz: string, clock: Clock = "24h"): string {
  return `${formatTime(start, tz, clock)}–${formatTime(end, tz, clock)}`;
}

/** Same range, written out for screen readers ("10:30 to 11:45"). */
export function spokenRange(start: number, end: number, tz: string, clock: Clock = "24h"): string {
  return `${formatTime(start, tz, clock)} to ${formatTime(end, tz, clock)}`;
}

/** "2026-04-14" → "Tue 14 Apr" / "Tuesday 14 April". Dates are calendar days: format in UTC. */
export function formatDay(date: string, style: "short" | "long" | "tab" = "short"): string {
  const d = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), 12);
  if (style === "tab") return fmt("tab", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(d);
  const opts: Intl.DateTimeFormatOptions =
    style === "long"
      ? { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }
      : { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" };
  return fmt(`d|${style}`, opts).format(d);
}

/** Calendar day (YYYY-MM-DD) of an instant in the conference time zone. */
export function dayOf(ms: number, tz: string): string {
  return fmt(`day|${tz}`, { year: "numeric", month: "2-digit", day: "2-digit", timeZone: tz }).format(ms).split("/").reverse().join("-");
}

export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** "in 12 min", "now", "in 1 h 5 min". For the next stop on the Now screen. */
export function formatUntil(targetMs: number, nowMs: number): string {
  const min = Math.round((targetMs - nowMs) / 60_000);
  if (min <= 0) return "now";
  return `in ${formatDuration(min)}`;
}

/** Short name of the time zone at an instant, e.g. "CEST" or "GMT+2". */
export function zoneName(ms: number, tz: string): string {
  const parts = fmt(`z|${tz}`, { timeZone: tz, timeZoneName: "short", hour: "numeric" }).formatToParts(ms);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? tz;
}

/** A readable city from an IANA zone: "Europe/Brussels" → "Brussels". */
export function zoneCity(tz: string): string {
  return (tz.split("/").pop() ?? tz).replace(/_/g, " ");
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
}

/** True if the device's clock reads differently from conference time right now. */
export function zoneDiffers(tz: string, at: number = Date.now()): boolean {
  const dev = deviceTimeZone();
  if (dev === tz) return false;
  return formatTime(at, dev) !== formatTime(at, tz) || dayOf(at, dev) !== dayOf(at, tz);
}
