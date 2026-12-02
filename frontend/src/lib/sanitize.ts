/**
 * Imported files and stored data are untrusted: keep only well-formed fields, cap every size.
 *
 * This lives in its own module on purpose: the store rehydrates from localStorage synchronously
 * while it is being created, so everything `merge` calls must already be initialised.
 */
import type { Plan, Recommendation } from "./api/types";
import type { Data, DayPlan, Seed } from "./store";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UID = /^[se]:\d{1,12}$/;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const strs = (x: unknown, re: RegExp, max: number) =>
  Array.isArray(x) ? x.filter((v): v is string => typeof v === "string" && re.test(v)).slice(0, max) : [];
const ints = (x: unknown, max: number) => (Array.isArray(x) ? x.filter((v): v is number => Number.isInteger(v)).slice(0, max) : []);
const seeds = (x: unknown, max: number): Seed[] =>
  Array.isArray(x)
    ? x
        .filter((v): v is Seed => isObj(v) && Number.isInteger(v.id) && typeof v.title === "string")
        .slice(0, max)
        .map((v) => ({ id: v.id, title: v.title.slice(0, 300) }))
    : [];
const pick = <T,>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

export function sanitizeImport(raw: Partial<Data> | Record<string, unknown>): Partial<Data> {
  if (!isObj(raw)) return {};
  const out: Partial<Data> = {};
  if (isObj(raw.settings)) {
    const st = raw.settings;
    out.settings = {
      theme: pick(st.theme, ["dark", "light", "system"] as const, "dark"),
      contrast: pick(st.contrast, ["normal", "more"] as const, "normal"),
      textSize: pick(st.textSize, [100, 115, 130, 150] as const, 100),
      motion: pick(st.motion, ["system", "reduce"] as const, "system"),
      font: pick(st.font, ["geist", "legible"] as const, "geist"),
      calm: st.calm === true,
      hideWildcard: st.hideWildcard === true,
      clock: pick(st.clock, ["24h", "12h"] as const, "24h"),
      aiShareContext: st.aiShareContext !== false,
    };
  }
  if ("seeds" in raw) out.seeds = seeds(raw.seeds, 50);
  if ("avoid" in raw) out.avoid = seeds(raw.avoid, 100);
  if ("topicIds" in raw) out.topicIds = ints(raw.topicIds, 20);
  if (typeof raw.text === "string") out.text = raw.text.slice(0, 5000);
  if (isObj(raw.energy)) {
    const e = raw.energy;
    const sens = ["low", "normal", "high"] as const;
    out.energy = {
      level: pick(e.level, ["low", "medium", "high", "custom"] as const, "medium"),
      budget: typeof e.budget === "number" && e.budget >= 1 && e.budget <= 30 ? e.budget : null,
      crowds: pick(e.crowds, sens, "normal"),
      walking: pick(e.walking, sens, "normal"),
      social: pick(e.social, sens, "normal"),
      keepLunchFree: e.keepLunchFree !== false,
      restEveryMinutes: pick(e.restEveryMinutes, [120, 150, 180, 240, null] as const, 150),
    };
  }
  if (isObj(raw.plans)) {
    const plans: Record<string, DayPlan> = {};
    for (const [day, d] of Object.entries(raw.plans).slice(0, 10)) {
      if (!DATE.test(day) || !isObj(d)) continue;
      const plan = isObj(d.plan) && d.plan.day === day && Array.isArray(d.plan.timeline) ? (d.plan as unknown as Plan) : null;
      const wildcard = isObj(d.wildcard) && isObj(d.wildcard.item) ? (d.wildcard as unknown as Recommendation) : null;
      plans[day] = {
        uids: strs(d.uids, UID, 40),
        pinned: strs(d.pinned, UID, 40),
        excluded: strs(d.excluded, UID, 300),
        plan,
        wildcard,
        stale: d.stale === true || !plan,
        savedAt: typeof d.savedAt === "number" ? d.savedAt : 0,
      };
    }
    out.plans = plans;
  }
  if (typeof raw.checkedRevision === "number") out.checkedRevision = raw.checkedRevision;
  if (typeof raw.dismissedIntro === "boolean") out.dismissedIntro = raw.dismissedIntro;
  if (typeof raw.aiConsent === "boolean") out.aiConsent = raw.aiConsent;
  return out;
}
