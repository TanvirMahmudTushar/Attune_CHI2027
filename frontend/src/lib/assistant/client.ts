"use client";

import { create } from "zustand";
import type { Item, Unit } from "../api/types";
import { useStore } from "../store";
import type { AskEvent, AskRequest } from "./protocol";

export interface Turn {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Tool activity shown while the answer is being prepared. */
  steps: string[];
  items: Item[];
  units: Unit[];
  status: "streaming" | "done" | "error" | "stopped";
  error?: string;
}

interface AskState {
  turns: Turn[];
  busy: boolean;
  controller: AbortController | null;
  ask: (question: string) => Promise<void>;
  stop: () => void;
  clear: () => void;
}

const uid = () => Math.random().toString(36).slice(2, 10);

/** What Ask Attune may know about the person: only when they allow it, and only what helps. */
function sharedContext(): AskRequest["context"] {
  const s = useStore.getState();
  if (!s.settings.aiShareContext) return null;
  const plans = Object.entries(s.plans)
    .filter(([, d]) => d.uids.length > 0)
    .slice(0, 10)
    .map(([day, d]) => ({
      day,
      stops: (d.plan?.timeline ?? [])
        .filter((e) => e.unit && d.uids.includes(e.unit.uid))
        .slice(0, 40)
        .map((e) => ({
          uid: e.unit!.uid,
          title: e.unit!.title.slice(0, 300),
          time: e.unit!.time_label.slice(0, 40),
          room: e.unit!.room?.name.slice(0, 200) ?? null,
        })),
    }));
  return {
    interests: {
      item_ids: s.seeds.map((x) => x.id),
      topic_ids: s.topicIds,
      text: s.text.trim() ? s.text.trim().slice(0, 5000) : null,
      avoid_item_ids: s.avoid.map((x) => x.id),
    },
    seedTitles: s.seeds.map((x) => x.title.slice(0, 300)),
    energy: { level: s.energy.level, budget: s.energy.level === "custom" ? s.energy.budget : null },
    plans,
  };
}

/** The conversation lives in memory only: it is gone when the tab closes. */
export const useAsk = create<AskState>()((set, get) => {
  const patch = (id: string, fn: (t: Turn) => Turn) => set((s) => ({ turns: s.turns.map((t) => (t.id === id ? fn(t) : t)) }));

  return {
    turns: [],
    busy: false,
    controller: null,
    stop: () => {
      get().controller?.abort();
    },
    clear: () => {
      get().controller?.abort();
      set({ turns: [], busy: false, controller: null });
    },
    ask: async (question) => {
      const q = question.trim().slice(0, 4000);
      if (!q || get().busy) return;
      const history = get()
        .turns.filter((t) => t.content.trim() && t.status !== "error")
        .slice(-12)
        .map((t) => ({ role: t.role, content: t.content.slice(0, 4000) }));
      const user: Turn = { id: uid(), role: "user", content: q, steps: [], items: [], units: [], status: "done" };
      const answer: Turn = { id: uid(), role: "assistant", content: "", steps: [], items: [], units: [], status: "streaming" };
      const controller = new AbortController();
      set((s) => ({ turns: [...s.turns, user, answer], busy: true, controller }));

      const body: AskRequest = { messages: [...history, { role: "user", content: q }], context: sharedContext() };
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          let detail = "Ask Attune could not answer right now.";
          try {
            detail = ((await res.json()) as { detail?: string }).detail ?? detail;
          } catch {
            /* not JSON */
          }
          patch(answer.id, (t) => ({ ...t, status: "error", error: detail }));
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        const apply = (e: AskEvent) => {
          switch (e.type) {
            case "text":
              patch(answer.id, (t) => ({ ...t, content: t.content + e.delta }));
              break;
            case "status":
              patch(answer.id, (t) => ({ ...t, steps: [...t.steps, e.label] }));
              break;
            case "thinking":
              patch(answer.id, (t) => (t.steps.length ? t : { ...t, steps: ["Thinking"] }));
              break;
            case "refs":
              patch(answer.id, (t) => ({ ...t, items: [...t.items, ...e.items], units: [...t.units, ...e.units] }));
              break;
            case "error":
              patch(answer.id, (t) => ({ ...t, status: "error", error: e.message }));
              break;
            case "done":
              patch(answer.id, (t) => ({ ...t, status: t.status === "streaming" ? "done" : t.status }));
              break;
          }
        };
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (!line) continue;
            try {
              apply(JSON.parse(line) as AskEvent);
            } catch {
              /* ignore a malformed line */
            }
          }
        }
        patch(answer.id, (t) => ({ ...t, status: t.status === "streaming" ? "done" : t.status }));
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          patch(answer.id, (t) => ({ ...t, status: "stopped" }));
        } else {
          patch(answer.id, (t) => ({ ...t, status: "error", error: "You seem to be offline. Ask Attune needs a connection." }));
        }
      } finally {
        set({ busy: false, controller: null });
      }
    },
  };
});

/** Sessions and papers the answer links to, in the order they are mentioned. */
export function linkedRefs(turn: Turn): { units: Unit[]; items: Item[] } {
  const units: Unit[] = [];
  const items: Item[] = [];
  const re = /\]\(\/(session|paper)\/([^)\s]+)\)/g;
  const seen = new Set<string>();
  for (const m of turn.content.matchAll(re)) {
    const key = `${m[1]}:${m[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (m[1] === "session") {
      const u = turn.units.find((x) => x.uid === decodeURIComponent(m[2]!));
      if (u) units.push(u);
    } else {
      const it = turn.items.find((x) => String(x.id) === m[2]);
      if (it) items.push(it);
    }
  }
  return { units, items };
}
