import { beforeEach, describe, expect, it } from "vitest";
import type { Plan } from "@/lib/api/types";
import { DEFAULT_SETTINGS, interestsOf, sanitizeImport, useStore } from "@/lib/store";

const DAY = "2026-04-14";

function fakePlan(uids: string[]): Plan {
  return {
    day: DAY,
    day_label: "Tuesday 14 April",
    budget: 10,
    energy_used: 6,
    energy_left: 4,
    summary: { sessions: uids.length, floor_changes: 0, scheduled_minutes: 180, free_minutes: 60 },
    timeline: uids.map((uid, i) => ({
      kind: "session" as const,
      start: "",
      end: "",
      start_ms: i,
      end_ms: i + 1,
      minutes: 90,
      unit: { uid, title: uid } as Plan["timeline"][number]["unit"],
      why: null,
      pinned: false,
      energy: null,
      walk: null,
      walk_label: null,
      warnings: [],
      alternatives: [],
      label: null,
    })),
    wildcard: null,
    warnings: [],
    unplaced: [],
    personalised: true,
    revision: 1,
  };
}

beforeEach(() => {
  localStorage.clear();
  useStore.getState().deleteEverything();
});

describe("plan editing", () => {
  it("accepts a built plan and keeps removals out of future rebuilds", () => {
    const s = useStore.getState();
    s.acceptPlan(fakePlan(["s:1", "s:2", "s:3"]));
    s.removeStop(DAY, "s:2");
    const d = useStore.getState().plans[DAY]!;
    expect(d.uids).toEqual(["s:1", "s:3"]);
    expect(d.excluded).toEqual(["s:2"]);
    expect(d.plan!.timeline.map((e) => e.unit!.uid)).toEqual(["s:1", "s:3"]); // instant, before the server answers
    expect(d.stale).toBe(true);
  });

  it("undo restores the exact previous day", () => {
    const s = useStore.getState();
    s.acceptPlan(fakePlan(["s:1", "s:2"]));
    const before = useStore.getState().plans[DAY];
    s.removeStop(DAY, "s:1");
    s.restoreDay(DAY, before);
    expect(useStore.getState().plans[DAY]!.uids).toEqual(["s:1", "s:2"]);
  });

  it("swapping pins the new choice and excludes the old one", () => {
    const s = useStore.getState();
    s.acceptPlan(fakePlan(["s:1"]));
    s.swapStop(DAY, "s:1", "s:9");
    const d = useStore.getState().plans[DAY]!;
    expect(d.uids).toEqual(["s:9"]);
    expect(d.pinned).toEqual(["s:9"]);
    expect(d.excluded).toEqual(["s:1"]);
  });

  it("ignores a server answer for a plan that has changed since", () => {
    const s = useStore.getState();
    s.acceptPlan(fakePlan(["s:1", "s:2"]));
    s.addStop(DAY, "s:3");
    s.storeEvaluation(DAY, ["s:1", "s:2"], fakePlan(["s:1", "s:2"]));
    expect(useStore.getState().plans[DAY]!.stale).toBe(true);
    s.storeEvaluation(DAY, ["s:3", "s:1", "s:2"], fakePlan(["s:1", "s:2", "s:3"]));
    expect(useStore.getState().plans[DAY]!.stale).toBe(false);
  });
});

describe("interests", () => {
  it("liking and avoiding are mutually exclusive", () => {
    const s = useStore.getState();
    s.toggleSeed({ id: 1, title: "A" });
    s.toggleAvoid({ id: 1, title: "A" });
    const st = useStore.getState();
    expect(st.seeds).toEqual([]);
    expect(st.avoid).toEqual([{ id: 1, title: "A" }]);
    expect(interestsOf(st)).toEqual({ item_ids: [], topic_ids: [], text: null, avoid_item_ids: [1] });
  });
});

describe("import is treated as untrusted", () => {
  it("keeps well-formed fields only", () => {
    const out = sanitizeImport({
      settings: { theme: "neon", font: "comic", textSize: 999, calm: "yes", clock: "12h" },
      seeds: [{ id: 1, title: "ok" }, { id: "2", title: "bad" }, { title: "no id" }],
      topicIds: [1, "2", 3.5, 4],
      plans: { "not-a-date": { uids: ["s:1"] }, [DAY]: { uids: ["s:1", "DROP TABLE", "e:2"], plan: { day: "other" } } },
      energy: { level: "extreme", budget: 1000, restEveryMinutes: 7 },
    } as Record<string, unknown>);
    expect(out.settings).toEqual({ ...DEFAULT_SETTINGS, clock: "12h" });
    expect(out.seeds).toEqual([{ id: 1, title: "ok" }]);
    expect(out.topicIds).toEqual([1, 4]);
    expect(Object.keys(out.plans!)).toEqual([DAY]);
    expect(out.plans![DAY]!.uids).toEqual(["s:1", "e:2"]);
    expect(out.plans![DAY]!.plan).toBeNull(); // plan for a different day is dropped
    expect(out.energy!.level).toBe("medium");
    expect(out.energy!.budget).toBeNull();
    expect(out.energy!.restEveryMinutes).toBe(150);
  });

  it("delete everything really empties storage", () => {
    const s = useStore.getState();
    s.toggleTopic(3);
    s.acceptPlan(fakePlan(["s:1"]));
    s.deleteEverything();
    const st = useStore.getState();
    expect(st.topicIds).toEqual([]);
    expect(st.plans).toEqual({});
  });
  it("reading list toggles, keeps newest first and survives undo", () => {
    const s = useStore.getState();
    s.toggleSaved({ id: 1, title: "First", doi: null });
    s.toggleSaved({ id: 2, title: "Second", doi: "https://doi.org/10.1145/2" });
    expect(useStore.getState().saved.map((x) => x.id)).toEqual([2, 1]);
    const before = useStore.getState().saved;
    s.toggleSaved({ id: 2, title: "Second", doi: null });
    expect(useStore.getState().saved.map((x) => x.id)).toEqual([1]);
    s.restoreSaved(before);
    expect(useStore.getState().saved.map((x) => x.id)).toEqual([2, 1]);
  });

  it("notes are trimmed to a cap and deleted when emptied", () => {
    const s = useStore.getState();
    s.setNote("i:5", "x".repeat(5000));
    expect(useStore.getState().notes["i:5"]).toHaveLength(2000);
    s.setNote("i:5", "   ");
    expect(useStore.getState().notes).not.toHaveProperty("i:5");
  });

  it("imported reading list and notes are validated", () => {
    const out = sanitizeImport({
      saved: [
        { id: 1, title: "ok", doi: "https://doi.org/10.1145/1", savedAt: 5 },
        { id: 1, title: "duplicate", doi: null },
        { id: 2, title: "bad link", doi: "javascript:alert(1)" },
        { id: "3", title: "bad id" },
      ],
      notes: { "i:1": "fine", "s:9": "session", "../x": "bad key", "i:2": "  ", "e:4": 42 },
    } as never);
    expect(out.saved).toEqual([
      { id: 1, title: "ok", doi: "https://doi.org/10.1145/1", savedAt: 5 },
      { id: 2, title: "bad link", doi: null, savedAt: 0 },
    ]);
    expect(out.notes).toEqual({ "i:1": "fine", "s:9": "session" });
  });
  it("resetting comfort keeps the AI sharing choice", () => {
    const s = useStore.getState();
    s.setSetting("theme", "light");
    s.setSetting("calm", true);
    s.setSetting("aiShareContext", false);
    s.resetComfort();
    expect(useStore.getState().settings).toEqual({ ...DEFAULT_SETTINGS, aiShareContext: false });
  });
  it("recently viewed keeps the newest first, without repeats, up to 12", () => {
    const s = useStore.getState();
    for (let i = 1; i <= 14; i++) s.visit({ key: `i:${i}`, title: `Paper ${i}` });
    s.visit({ key: "i:5", title: "Paper 5" });
    const recent = useStore.getState().recent;
    expect(recent).toHaveLength(12);
    expect(recent[0]).toEqual({ key: "i:5", title: "Paper 5" });
    expect(new Set(recent.map((r) => r.key)).size).toBe(12);
    expect(sanitizeImport({ recent: [{ key: "x", title: "bad" }, { key: "s:2", title: "ok" }] } as never).recent).toEqual([{ key: "s:2", title: "ok" }]);
    s.clearRecent();
    expect(useStore.getState().recent).toEqual([]);
  });
});
