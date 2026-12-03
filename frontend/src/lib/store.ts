/**
 * Everything Attune knows about you lives here, on this device only (localStorage).
 * Nothing in this store is ever sent to a server except, per request, the parts a feature needs
 * (e.g. your interests when you ask for a plan). The server forgets them after answering.
 */
import { useMemo } from "react";
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import type { EnergyIn, EnergyLevel, Interests, Plan, Recommendation, Sensitivity } from "./api/types";
import { sanitizeImport } from "./sanitize";

export { sanitizeImport };

export interface Seed {
  id: number;
  title: string;
}

export type Theme = "dark" | "light" | "system";

/** A paper on the reading list: enough to show it offline and cite it. */
export interface SavedItem {
  id: number;
  title: string;
  doi: string | null;
  savedAt: number;
}

/** A session ("s:12") or paper ("i:42") the person opened, newest first. */
export interface Recent {
  key: string;
  title: string;
}

/** Notes are keyed by session uid ("s:12", "e:3") or paper ("i:42"). */
export const noteKey = { item: (id: number) => `i:${id}`, unit: (uid: string) => uid };
export const NOTE_MAX = 2000;

export interface Settings {
  /** Dark is Attune's designed look; light suits bright rooms and some readers with astigmatism. */
  theme: Theme;
  /** "system" follows the device's Increase contrast setting (prefers-contrast: more). */
  contrast: "system" | "normal" | "more";
  textSize: 100 | 115 | 130 | 150;
  motion: "system" | "reduce";
  /** "legible" switches every text to Atkinson Hyperlegible Next, designed for low vision. */
  font: "geist" | "legible";
  calm: boolean;
  hideWildcard: boolean;
  clock: "24h" | "12h";
  /** Ask Attune may include your interests and plan in its question to the language model. */
  aiShareContext: boolean;
  /** Single-key shortcuts ("/", "?", "g" then a letter). Off for speech input users (WCAG 2.1.4). */
  keyShortcuts: boolean;
  /** Atti, the robot guide in the corner of the screen. */
  atti: boolean;
  /** Atti speaks its lines aloud (the text is always shown as well). */
  attiVoice: boolean;
}

export interface EnergyPrefs {
  level: EnergyLevel;
  budget: number | null;
  crowds: Sensitivity;
  walking: Sensitivity;
  social: Sensitivity;
  keepLunchFree: boolean;
  restEveryMinutes: number | null;
}

export interface DayPlan {
  /** Sessions in the plan (uids), in any order. */
  uids: string[];
  /** Sessions the person added or marked "must go"; rebuilding keeps them. */
  pinned: string[];
  /** Sessions the person removed; rebuilding will not suggest them again. */
  excluded: string[];
  /** Last full answer from the server for exactly these uids (null until first evaluated). */
  plan: Plan | null;
  wildcard: Recommendation | null;
  /** True when uids changed since `plan` was computed (e.g. edited offline). */
  stale: boolean;
  savedAt: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  contrast: "system",
  textSize: 100,
  motion: "system",
  font: "geist",
  calm: false,
  hideWildcard: false,
  clock: "24h",
  aiShareContext: true,
  keyShortcuts: true,
  atti: true,
  attiVoice: true,
};

export const DEFAULT_ENERGY: EnergyPrefs = {
  level: "medium",
  budget: null,
  crowds: "normal",
  walking: "normal",
  social: "normal",
  keepLunchFree: true,
  restEveryMinutes: 150,
};

const EMPTY_DAY: DayPlan = { uids: [], pinned: [], excluded: [], plan: null, wildcard: null, stale: false, savedAt: 0 };

export interface Data {
  settings: Settings;
  seeds: Seed[];
  avoid: Seed[];
  topicIds: number[];
  text: string;
  energy: EnergyPrefs;
  plans: Record<string, DayPlan>;
  /** Programme revision the plans were last checked against. */
  checkedRevision: number | null;
  dismissedIntro: boolean;
  /** The person read and accepted how Ask Attune uses a third-party language model. */
  aiConsent: boolean;
  /** Papers saved to read later (newest first). */
  saved: SavedItem[];
  /** Private notes, only ever on this device. */
  notes: Record<string, string>;
  /** Sessions and papers opened recently, so nobody has to remember where they saw something. */
  recent: Recent[];
}

interface Actions {
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  /** Comfort settings back to their defaults; the AI sharing choice is kept. */
  resetComfort: () => void;
  restoreSettings: (settings: Settings) => void;
  toggleSeed: (seed: Seed) => void;
  toggleAvoid: (seed: Seed) => void;
  toggleTopic: (id: number) => void;
  setTopics: (ids: number[]) => void;
  setText: (text: string) => void;
  setEnergy: (patch: Partial<EnergyPrefs>) => void;
  /** Store a freshly built plan (from /v1/plan). */
  acceptPlan: (plan: Plan) => void;
  /** Store the server's accounting for the current uids (from /v1/plan/evaluate). */
  storeEvaluation: (day: string, uids: string[], plan: Plan) => void;
  addStop: (day: string, uid: string) => void;
  removeStop: (day: string, uid: string) => void;
  swapStop: (day: string, from: string, to: string) => void;
  togglePin: (day: string, uid: string) => void;
  restoreDay: (day: string, snapshot: DayPlan | undefined) => void;
  markAllStale: () => void;
  clearDay: (day: string) => void;
  setCheckedRevision: (rev: number | null) => void;
  dismissIntro: () => void;
  setAiConsent: (v: boolean) => void;
  toggleSaved: (item: Omit<SavedItem, "savedAt">) => void;
  restoreSaved: (saved: SavedItem[]) => void;
  setNote: (key: string, text: string) => void;
  visit: (item: Recent) => void;
  clearRecent: () => void;
  importData: (data: Partial<Data>) => void;
  deleteEverything: () => void;
}

export type Store = Data & Actions;

const INITIAL: Data = {
  settings: DEFAULT_SETTINGS,
  seeds: [],
  avoid: [],
  topicIds: [],
  text: "",
  energy: DEFAULT_ENERGY,
  plans: {},
  checkedRevision: null,
  dismissedIntro: false,
  aiConsent: false,
  saved: [],
  notes: {},
  recent: [],
};

const without = <T,>(xs: T[], x: T) => xs.filter((y) => y !== x);
const withOne = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs : [...xs, x]);

function dropFromTimeline(plan: Plan | null, uid: string): Plan | null {
  if (!plan) return plan;
  return { ...plan, timeline: plan.timeline.filter((e) => e.unit?.uid !== uid) };
}

export const STORAGE_KEY = "attune:v1";
export const META_KEY = "attune:meta";

/** localStorage in the browser; a no-op on the server (Next.js renders modules there too). */
const memory: StateStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
/** Keys used before the app was renamed from Pace to Attune: their data moves over once. */
const LEGACY_KEYS: [string, string][] = [
  ["pace:v1", STORAGE_KEY],
  ["pace:meta", META_KEY],
];
function migrateLegacyKeys(ls: Storage) {
  for (const [from, to] of LEGACY_KEYS) {
    const old = ls.getItem(from);
    if (old !== null && ls.getItem(to) === null) ls.setItem(to, old);
    if (old !== null) ls.removeItem(from);
  }
}

const deviceStorage = (): StateStorage => {
  try {
    if (typeof window === "undefined" || !window.localStorage) return memory;
    migrateLegacyKeys(window.localStorage);
    return window.localStorage;
  } catch {
    return memory; // storage blocked (private mode, enterprise policy)
  }
};

export const useStore = create<Store>()(
  persist(
    (set) => {
      const editDay = (day: string, fn: (d: DayPlan) => DayPlan) =>
        set((s) => ({ plans: { ...s.plans, [day]: { ...fn(s.plans[day] ?? EMPTY_DAY), savedAt: Date.now() } } }));

      return {
        ...INITIAL,
        setSetting: (key, value) => set((s) => ({ settings: { ...s.settings, [key]: value } })),
        resetComfort: () => set((s) => ({ settings: { ...DEFAULT_SETTINGS, aiShareContext: s.settings.aiShareContext } })),
        restoreSettings: (settings) => set({ settings }),
        toggleSeed: (seed) =>
          set((s) => ({
            seeds: s.seeds.some((x) => x.id === seed.id) ? s.seeds.filter((x) => x.id !== seed.id) : [...s.seeds, seed].slice(-50),
            avoid: s.avoid.filter((x) => x.id !== seed.id),
          })),
        toggleAvoid: (seed) =>
          set((s) => ({
            avoid: s.avoid.some((x) => x.id === seed.id) ? s.avoid.filter((x) => x.id !== seed.id) : [...s.avoid, seed].slice(-100),
            seeds: s.seeds.filter((x) => x.id !== seed.id),
          })),
        toggleTopic: (id) =>
          set((s) => ({ topicIds: s.topicIds.includes(id) ? without(s.topicIds, id) : [...s.topicIds, id].slice(-20) })),
        setTopics: (ids) => set({ topicIds: ids.slice(0, 20) }),
        setText: (text) => set({ text: text.slice(0, 5000) }),
        setEnergy: (patch) => set((s) => ({ energy: { ...s.energy, ...patch } })),

        acceptPlan: (plan) =>
          editDay(plan.day, (d) => {
            const uids = plan.timeline.flatMap((e) => (e.unit ? [e.unit.uid] : []));
            return { ...d, uids, pinned: d.pinned.filter((u) => uids.includes(u)), plan, wildcard: plan.wildcard, stale: false };
          }),
        storeEvaluation: (day, uids, plan) =>
          set((s) => {
            const d = s.plans[day];
            // Ignore answers for a plan that has changed again in the meantime.
            if (!d || d.uids.length !== uids.length || d.uids.some((u) => !uids.includes(u))) return {};
            return { plans: { ...s.plans, [day]: { ...d, plan, stale: false } } };
          }),
        addStop: (day, uid) =>
          editDay(day, (d) => ({ ...d, uids: withOne(d.uids, uid), pinned: withOne(d.pinned, uid), excluded: without(d.excluded, uid), stale: true })),
        removeStop: (day, uid) =>
          editDay(day, (d) => ({
            ...d,
            uids: without(d.uids, uid),
            pinned: without(d.pinned, uid),
            excluded: withOne(d.excluded, uid),
            plan: dropFromTimeline(d.plan, uid),
            stale: true,
          })),
        swapStop: (day, from, to) =>
          editDay(day, (d) => ({
            ...d,
            uids: withOne(without(d.uids, from), to),
            pinned: withOne(without(d.pinned, from), to),
            excluded: withOne(without(d.excluded, to), from),
            stale: true,
          })),
        togglePin: (day, uid) =>
          editDay(day, (d) => ({ ...d, pinned: d.pinned.includes(uid) ? without(d.pinned, uid) : withOne(d.pinned, uid), stale: true })),
        restoreDay: (day, snapshot) =>
          set((s) => {
            const plans = { ...s.plans };
            if (snapshot) plans[day] = { ...snapshot, stale: true };
            else delete plans[day];
            return { plans };
          }),
        markAllStale: () =>
          set((s) => ({
            plans: Object.fromEntries(Object.entries(s.plans).map(([k, d]) => [k, d.uids.length ? { ...d, stale: true } : d])),
          })),
        clearDay: (day) =>
          set((s) => {
            const plans = { ...s.plans };
            delete plans[day];
            return { plans };
          }),
        setCheckedRevision: (rev) => set({ checkedRevision: rev }),
        dismissIntro: () => set({ dismissedIntro: true }),
        setAiConsent: (v) => set({ aiConsent: v }),
        toggleSaved: (item) =>
          set((s) => ({
            saved: s.saved.some((x) => x.id === item.id)
              ? s.saved.filter((x) => x.id !== item.id)
              : [{ ...item, title: item.title.slice(0, 300), savedAt: Date.now() }, ...s.saved].slice(0, 500),
          })),
        restoreSaved: (saved) => set({ saved }),
        setNote: (key, text) =>
          set((s) => {
            const notes = { ...s.notes };
            const clean = text.slice(0, NOTE_MAX);
            if (clean.trim()) notes[key] = clean;
            else delete notes[key];
            return { notes };
          }),
        visit: (item) =>
          set((s) =>
            s.recent[0]?.key === item.key
              ? {}
              : { recent: [{ key: item.key, title: item.title.slice(0, 300) }, ...s.recent.filter((r) => r.key !== item.key)].slice(0, 12) },
          ),
        clearRecent: () => set({ recent: [] }),
        importData: (data) => set(() => ({ ...INITIAL, ...sanitizeImport(data) })),
        deleteEverything: () => {
          set(() => ({ ...INITIAL }));
          try {
            localStorage.removeItem(STORAGE_KEY);
            localStorage.removeItem(META_KEY);
          } catch {
            /* storage unavailable */
          }
        },
      };
    },
    {
      name: STORAGE_KEY,
      version: 2,
      storage: createJSONStorage(deviceStorage),
      partialize: (s): Data => ({
        settings: s.settings,
        seeds: s.seeds,
        avoid: s.avoid,
        topicIds: s.topicIds,
        text: s.text,
        energy: s.energy,
        plans: s.plans,
        checkedRevision: s.checkedRevision,
        dismissedIntro: s.dismissedIntro,
        aiConsent: s.aiConsent,
        saved: s.saved,
        notes: s.notes,
        recent: s.recent,
      }),
      // v1 (the first app) stored the same shape plus a light/dark theme; sanitising drops what is gone.
      migrate: (persisted) => sanitizeImport((persisted ?? {}) as Partial<Data>) as Data,
      merge: (persisted, current) => ({ ...current, ...sanitizeImport((persisted ?? {}) as Partial<Data>) }),
      onRehydrateStorage: () => (_state, error) => {
        if (error) console.error("Attune could not load saved data from this device", error);
      },
    },
  ),
);

// ---- derived data -------------------------------------------------------------------------------

export function interestsOf(s: Pick<Data, "seeds" | "topicIds" | "text" | "avoid">): Interests {
  return {
    item_ids: s.seeds.map((x) => x.id),
    topic_ids: s.topicIds,
    text: s.text.trim() ? s.text.trim() : null,
    avoid_item_ids: s.avoid.map((x) => x.id),
  };
}

/** Interests as the API expects them. Selects stable references, so it never loops re-rendering. */
export function useInterestsPayload(): Interests {
  const seeds = useStore((s) => s.seeds);
  const topicIds = useStore((s) => s.topicIds);
  const text = useStore((s) => s.text);
  const avoid = useStore((s) => s.avoid);
  return useMemo(() => interestsOf({ seeds, topicIds, text, avoid }), [seeds, topicIds, text, avoid]);
}

export function hasInterests(s: Pick<Data, "seeds" | "topicIds" | "text">): boolean {
  return s.seeds.length > 0 || s.topicIds.length > 0 || s.text.trim().length > 0;
}

export function energyIn(e: EnergyPrefs): EnergyIn {
  return { level: e.level, budget: e.level === "custom" ? e.budget : null, crowds: e.crowds, walking: e.walking, social: e.social };
}

export const useInterestCount = () => useStore((s) => s.seeds.length + s.topicIds.length + (s.text.trim() ? 1 : 0));

export type ExportedData = Data & { app: "attune"; exportedAt: string };

export function exportData(s: Data): ExportedData {
  return {
    app: "attune",
    exportedAt: new Date().toISOString(),
    settings: s.settings,
    seeds: s.seeds,
    avoid: s.avoid,
    topicIds: s.topicIds,
    text: s.text,
    energy: s.energy,
    plans: s.plans,
    checkedRevision: s.checkedRevision,
    dismissedIntro: s.dismissedIntro,
    aiConsent: s.aiConsent,
    saved: s.saved,
    notes: s.notes,
    recent: s.recent,
  };
}

// Development only: inspect the store from the browser console (window.__attune.getState()).
if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  (window as unknown as { __attune: typeof useStore }).__attune = useStore;
}
