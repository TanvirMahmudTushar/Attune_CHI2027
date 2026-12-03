/**
 * Share a plan as a link. The plan lives in the URL *fragment* (after #), which browsers never
 * send to any server: sharing does not tell Attune, or anyone else, what is in your plan.
 */
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string";

export interface SharedPlan {
  day: string;
  uids: string[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UID = /^[se]:\d{1,12}$/;
const MAX_FRAGMENT = 4000;

export function encodeShare(p: SharedPlan): string {
  return compressToEncodedURIComponent(JSON.stringify({ v: 1, d: p.day, u: p.uids.slice(0, 40) }));
}

export function decodeShare(fragment: string): SharedPlan | null {
  const raw = fragment.replace(/^#/, "").replace(/^p=/, "");
  if (!raw || raw.length > MAX_FRAGMENT) return null;
  try {
    const json = decompressFromEncodedURIComponent(raw);
    if (!json) return null;
    const data: unknown = JSON.parse(json);
    if (typeof data !== "object" || data === null) return null;
    const { v, d, u } = data as { v?: unknown; d?: unknown; u?: unknown };
    if (v !== 1 || typeof d !== "string" || !DATE.test(d) || !Array.isArray(u)) return null;
    const uids = u.filter((x): x is string => typeof x === "string" && UID.test(x)).slice(0, 40);
    return uids.length ? { day: d, uids } : null;
  } catch {
    return null;
  }
}

export function shareUrl(p: SharedPlan, origin: string = window.location.origin): string {
  return `${origin}/shared#p=${encodeShare(p)}`;
}
