import { createHash, randomBytes } from "node:crypto";

/**
 * In-memory sliding-window limits per client, so one person (or bot) cannot drain the model quota.
 * Clients are keyed by a hash of their IP with a random salt that rotates daily and never leaves
 * memory: no IP address is stored or logged, and keys cannot be linked across days.
 */
const PER_MINUTE = Number(process.env.ASK_RATE_PER_MINUTE ?? 10);
const PER_DAY = Number(process.env.ASK_RATE_PER_DAY ?? 150);

let salt = randomBytes(16);
let saltDay = new Date().toISOString().slice(0, 10);
const hits = new Map<string, number[]>();
let lastSweep = Date.now();

function keyFor(ip: string): string {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== saltDay) {
    salt = randomBytes(16);
    saltDay = today;
    hits.clear();
  }
  return createHash("sha256").update(salt).update(ip).digest("base64url").slice(0, 22);
}

export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "local";
}

/** Returns seconds to wait, or 0 if the request may go ahead (and records it). */
export function rateLimit(ip: string): number {
  const now = Date.now();
  const key = keyFor(ip);
  const list = (hits.get(key) ?? []).filter((t) => now - t < 86_400_000);
  const lastMinute = list.filter((t) => now - t < 60_000);
  if (lastMinute.length >= PER_MINUTE) return Math.ceil((60_000 - (now - lastMinute[0]!)) / 1000);
  if (list.length >= PER_DAY) return Math.ceil((86_400_000 - (now - list[0]!)) / 1000);
  list.push(now);
  hits.set(key, list);
  if (now - lastSweep > 300_000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < 86_400_000)) hits.delete(k);
    lastSweep = now;
  }
  return 0;
}
