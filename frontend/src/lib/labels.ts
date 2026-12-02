import type { Crowd, Format, Sensitivity, Status } from "./api/types";

export const CROWD: Record<Crowd, { label: string; long: string }> = {
  calm: { label: "Calm", long: "Small room. Usually quiet." },
  moderate: { label: "Some crowd", long: "Medium room or a hall that can get busy." },
  busy: { label: "Busy", long: "Large hall or a crowded, noisy format." },
  unknown: { label: "Crowd unknown", long: "No room size in the programme yet." },
};

export const STATUS: Record<Status, string | null> = {
  scheduled: null,
  cancelled: "Cancelled",
  relocated: "Room changed",
  rescheduled: "Time changed",
};

export const LEVELS = {
  low: { label: "Low", hint: "About 2 sessions, with plenty of rest", budget: 6 },
  medium: { label: "Medium", hint: "About 3 sessions and some free time", budget: 10 },
  high: { label: "High", hint: "A full day, with breaks", budget: 14 },
} as const;

export const SENSITIVITY: Record<Sensitivity, string> = {
  low: "Less than most",
  normal: "About average",
  high: "More than most",
};

/** Formats where you can come and go: useful to say on cards. */
export const DROP_IN: ReadonlySet<Format> = new Set(["posters", "demos", "late_breaking", "video", "papers"]);

export function points(n: number): string {
  const v = Math.round(n * 100) / 100;
  return `${v.toLocaleString("en-GB", { maximumFractionDigits: 2 })} ${Math.abs(v) === 1 ? "point" : "points"}`;
}

/** Topic labels arrive as "VR · Virtual · Avatars"; read better as "VR, virtual, avatars". */
export function topicName(label: string): string {
  const parts = label.split(" · ");
  return parts.map((p, i) => (i === 0 || /^[A-Z0-9]{2,}/.test(p) ? p : p.charAt(0).toLowerCase() + p.slice(1))).join(", ");
}

/** Explanations quote topic labels ("BLV · Accessibility · Deaf"); read them as a list. */
export function prettyWhy(why: string): string {
  return why.replace(/([\p{L}\p{N}-]+(?: [\p{L}\p{N}-]+)*)((?: · [\p{L}\p{N}-]+(?: [\p{L}\p{N}-]+)*)+)/gu, (m) => topicName(m));
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
}
