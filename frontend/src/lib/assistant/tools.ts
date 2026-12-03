/**
 * Tools the language model can call. Every one reads the public CHI programme through the Attune
 * API; none of them can change anything, see other people's data or reach the open web.
 * Results are trimmed hard so the model gets facts, not noise.
 */
import type { Guide, Item, ItemDetail, Meta, Now, Person, RecommendResult, SearchResult, Topic, Unit, UnitDetail } from "../api/types";

export const ATTUNE_API_URL = (process.env.ATTUNE_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

export interface ToolContext {
  interests: { item_ids: number[]; topic_ids: number[]; text: string | null; avoid_item_ids: number[] } | null;
  signal: AbortSignal;
}

export interface ToolRefs {
  items: Item[];
  units: Unit[];
}

export interface ToolOutcome {
  /** What the model reads (compact JSON). */
  result: string;
  /** Cards the app can show for things the answer links to. */
  refs: ToolRefs;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const clip = (s: string | null | undefined, n: number) => (s ? (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s) : undefined);

async function attune<T>(path: string, signal: AbortSignal, body?: unknown): Promise<T> {
  const timeout = AbortSignal.timeout(12_000);
  const res = await fetch(`${ATTUNE_API_URL}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.any([signal, timeout]),
    cache: "no-store",
  });
  if (res.status === 404) throw new ToolError("Not found in the programme.");
  if (!res.ok) throw new ToolError(`The programme service answered ${res.status}.`);
  return (await res.json()) as T;
}

export class ToolError extends Error {}

// ---- compact shapes the model sees ------------------------------------------------------------------

const unitBrief = (u: Unit) => ({
  uid: u.uid,
  title: u.title,
  format: u.format_label,
  day: u.day,
  time: u.time_label,
  room: u.is_remote ? "Online" : (u.room?.name ?? "to be confirmed"),
  crowd: u.crowd,
  ...(u.status !== "scheduled" ? { status: u.status, note: u.status_note } : {}),
  ...(u.item_count > 1 ? { talks: u.item_count } : {}),
  ...(u.invitation_only ? { invitation_only: true } : {}),
});

const itemBrief = (it: Item) => {
  const s = it.sessions[0];
  return {
    id: it.id,
    title: it.title,
    format: it.format_label,
    authors: clip(it.authors_short, 140),
    ...(it.award ? { award: it.award } : {}),
    ...(it.topic ? { topic: it.topic.label } : {}),
    ...(s ? { session: { uid: s.uid, title: s.title, day: s.day, time: s.time_label, room: s.room, ...(s.status !== "scheduled" ? { status: s.status } : {}) } } : {}),
  };
};

// ---- definitions (OpenAI-compatible function schema) -----------------------------------------------

export const TOOL_DEFS = [
  {
    type: "function",
    function: {
      name: "search_programme",
      description:
        "Hybrid keyword + semantic search over every paper, talk, poster, demo and session. Use for topics, titles, methods, author names or institutions.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Short search words, e.g. 'haptics blind' or an author's name." },
          day: { type: "string", description: "Optional conference day, YYYY-MM-DD." },
          limit: { type: "integer", minimum: 1, maximum: 12, description: "How many papers to return (default 8)." },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "sessions_at",
      description: "Sessions and events on a day, optionally those running at (or starting within 30 minutes of) a local time.",
      parameters: {
        type: "object",
        properties: {
          day: { type: "string", description: "Conference day, YYYY-MM-DD." },
          time: { type: "string", description: "Optional local time HH:MM (24 h)." },
        },
        required: ["day"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "whats_on_now",
      description: "What is happening right now and in the next slot, in conference time, plus the next break.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "get_session",
      description: "Full details of one session or event: time, room, crowd level, description, chairs and its talks.",
      parameters: {
        type: "object",
        properties: { uid: { type: "string", description: "Session id such as 's:224941' or 'e:5001'." } },
        required: ["uid"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_paper",
      description: "Full details of one paper or contribution: abstract, authors with institutions, topic, when and where it is presented, DOI and video.",
      parameters: {
        type: "object",
        properties: { id: { type: "integer", description: "Paper id from a search result." } },
        required: ["id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "recommend_for_me",
      description: "Personal, diversified recommendations from the interests the person chose in Attune. Each comes with a one-line reason.",
      parameters: {
        type: "object",
        properties: {
          day: { type: "string", description: "Optional conference day, YYYY-MM-DD." },
          limit: { type: "integer", minimum: 1, maximum: 10 },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "people_near_my_interests",
      description: "Authors presenting work close to the person's interests (public programme data only).",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "list_topics",
      description: "The ~33 topics discovered from all abstracts, with how many papers each has.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "get_topic",
      description: "Papers in one topic.",
      parameters: {
        type: "object",
        properties: { id: { type: "integer" }, limit: { type: "integer", minimum: 1, maximum: 12 } },
        required: ["id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "conference_guide",
      description: "Plain-language first-timer guide: what CHI is, a typical day, etiquette, rest, every session format explained (with standing/talking and energy), and the official accessibility page.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
] as const;

export type ToolName = (typeof TOOL_DEFS)[number]["function"]["name"];

/** Human-readable progress line shown while a tool runs. */
export function toolLabel(name: string, args: Record<string, unknown>): string {
  const q = typeof args.query === "string" ? args.query.slice(0, 60) : "";
  switch (name) {
    case "search_programme":
      return `Searching the programme for “${q}”`;
    case "sessions_at":
      return `Checking the schedule${typeof args.day === "string" ? ` for ${args.day}` : ""}${typeof args.time === "string" ? ` at ${args.time}` : ""}`;
    case "whats_on_now":
      return "Looking at what is on now";
    case "get_session":
      return "Reading a session";
    case "get_paper":
      return "Reading a paper";
    case "recommend_for_me":
      return "Matching your interests";
    case "people_near_my_interests":
      return "Finding people near your interests";
    case "list_topics":
    case "get_topic":
      return "Browsing topics";
    case "conference_guide":
      return "Reading the first-timer guide";
    default:
      return "Working";
  }
}

// ---- execution -----------------------------------------------------------------------------------------

const json = (x: unknown) => JSON.stringify(x);
const noRefs = (): ToolRefs => ({ items: [], units: [] });

export async function runTool(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  const day = typeof args.day === "string" && DATE.test(args.day) ? args.day : undefined;
  const limit = (max: number, dflt: number) => (Number.isInteger(args.limit) ? Math.min(max, Math.max(1, args.limit as number)) : dflt);

  switch (name as ToolName) {
    case "search_programme": {
      const q = typeof args.query === "string" ? args.query.trim().slice(0, 200) : "";
      if (!q) return { result: json({ error: "Empty query." }), refs: noRefs() };
      const sp = new URLSearchParams({ q, limit: String(limit(12, 8)) });
      if (day) sp.set("day", day);
      const r = await attune<SearchResult>(`/v1/search?${sp}`, ctx.signal);
      return {
        result: json({ papers: r.items.map(itemBrief), sessions: r.sessions.map(unitBrief) }),
        refs: { items: r.items, units: r.sessions },
      };
    }
    case "sessions_at": {
      if (!day) return { result: json({ error: "day must be YYYY-MM-DD" }), refs: noRefs() };
      const units = await attune<Unit[]>(`/v1/schedule?day=${day}`, ctx.signal);
      let picked = units.filter((u) => u.format !== "break");
      const time = typeof args.time === "string" && /^\d{1,2}:\d{2}$/.test(args.time) ? args.time.padStart(5, "0") : undefined;
      if (time) {
        const [h, m] = time.split(":").map(Number);
        const mins = h! * 60 + m!;
        const local = (iso: string) => {
          const t = iso.slice(11, 16);
          return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
        };
        picked = picked.filter((u) => {
          const s = local(u.start);
          const e = local(u.end);
          return (s <= mins && mins < e) || (s >= mins && s - mins <= 30);
        });
      }
      const shown = picked.slice(0, 18);
      return { result: json({ day, time: time ?? null, total: picked.length, sessions: shown.map(unitBrief) }), refs: { items: [], units: shown } };
    }
    case "whats_on_now": {
      const n = await attune<Now>("/v1/now?limit=12", ctx.signal);
      return {
        result: json({
          now: n.now,
          happening_now: n.happening_now.map(unitBrief),
          up_next: n.up_next.map(unitBrief),
          next_break: n.next_break ? { label: n.next_break.label, start: n.next_break.start, end: n.next_break.end } : null,
        }),
        refs: { items: [], units: [...n.happening_now, ...n.up_next] },
      };
    }
    case "get_session": {
      const uid = typeof args.uid === "string" && /^[se]:\d{1,12}$/.test(args.uid) ? args.uid : null;
      if (!uid) return { result: json({ error: "uid looks like 's:123' or 'e:45'." }), refs: noRefs() };
      const u = await attune<UnitDetail>(`/v1/units/${encodeURIComponent(uid)}`, ctx.signal);
      return {
        result: json({
          ...unitBrief(u),
          floor: u.room?.floor?.name,
          capacity: u.room?.capacity ?? undefined,
          description: clip(u.description, 700),
          chairs: u.chairs.slice(0, 4),
          talks: u.items.slice(0, 14).map((it) => ({ id: it.id, title: it.title, authors: clip(it.authors_short, 90) })),
        }),
        refs: { items: [], units: [u] },
      };
    }
    case "get_paper": {
      const id = Number.isInteger(args.id) ? (args.id as number) : Number(args.id);
      if (!Number.isInteger(id)) return { result: json({ error: "id must be an integer." }), refs: noRefs() };
      const it = await attune<ItemDetail>(`/v1/items/${id}`, ctx.signal);
      return {
        result: json({
          ...itemBrief(it),
          authors: it.authors.slice(0, 10).map((a) => (a.institution ? `${a.name} (${a.institution})` : a.name)),
          more_authors: Math.max(0, it.authors.length - 10) || undefined,
          abstract: clip(it.abstract, 1400),
          key_phrases: it.keyphrases.slice(0, 6),
          sessions: it.sessions.map((s) => ({ uid: s.uid, title: s.title, day: s.day, time: s.time_label, room: s.room, status: s.status })),
          has_doi: !!it.doi_url,
          has_video: !!it.video_url,
        }),
        refs: { items: [it], units: [] },
      };
    }
    case "recommend_for_me": {
      const i = ctx.interests;
      if (!i || i.item_ids.length + i.topic_ids.length === 0) {
        return {
          result: json({ error: "The person has not chosen interests in Attune, or chose not to share them. Suggest they pick a few at /interests." }),
          refs: noRefs(),
        };
      }
      const r = await attune<RecommendResult>("/v1/recommendations", ctx.signal, { interests: i, limit: limit(10, 6), diversity: 0.35, days: day ? [day] : null });
      return {
        result: json(r.recommendations.map((x) => ({ ...itemBrief(x.item), why: x.why }))),
        refs: { items: r.recommendations.map((x) => x.item), units: [] },
      };
    }
    case "people_near_my_interests": {
      const i = ctx.interests;
      if (!i || i.item_ids.length + i.topic_ids.length === 0) {
        return { result: json({ error: "No interests shared." }), refs: noRefs() };
      }
      const people = await attune<Person[]>("/v1/people", ctx.signal, { interests: i, limit: 6 });
      return {
        result: json(people.map((p) => ({ name: p.name, institution: p.institution, why: p.why, papers: p.items.slice(0, 2).map((it) => ({ id: it.id, title: it.title })) }))),
        refs: { items: people.flatMap((p) => p.items.slice(0, 1)), units: [] },
      };
    }
    case "list_topics": {
      const topics = await attune<Topic[]>("/v1/topics?examples=0", ctx.signal);
      return { result: json(topics.map((t) => ({ id: t.id, label: t.label, papers: t.size }))), refs: noRefs() };
    }
    case "get_topic": {
      const id = Number.isInteger(args.id) ? (args.id as number) : -1;
      const t = await attune<Topic>(`/v1/topics/${id}?limit=${limit(12, 8)}`, ctx.signal);
      return { result: json({ id: t.id, label: t.label, terms: t.terms.slice(0, 8), papers: t.examples.map(itemBrief) }), refs: { items: t.examples, units: [] } };
    }
    case "conference_guide": {
      const g = await attune<Guide>("/v1/guide", ctx.signal);
      return {
        result: json({
          sections: g.sections.map((s) => ({ title: s.title, points: s.body })),
          formats: g.formats.map((f) => ({ format: f.label, what: f.what, tip: f.tip, standing: f.standing, talking: f.social, energy_points_per_90_min: f.energy_per_90min })),
          accessibility_page: g.accessibility_url,
          energy_budgets: { low: 6, medium: 10, high: 14 },
        }),
        refs: noRefs(),
      };
    }
    default:
      return { result: json({ error: `Unknown tool ${name}.` }), refs: noRefs() };
  }
}

// ---- conference facts for the system prompt (cached briefly) -----------------------------------------

let metaCache: { at: number; meta: Meta; topics: Map<number, string> } | null = null;

export async function conferenceFacts(signal: AbortSignal): Promise<{ meta: Meta; topics: Map<number, string> }> {
  if (metaCache && Date.now() - metaCache.at < 60_000) return metaCache;
  const [meta, topics] = await Promise.all([attune<Meta>("/v1/meta", signal), attune<Topic[]>("/v1/topics?examples=0", signal).catch(() => [] as Topic[])]);
  metaCache = { at: Date.now(), meta, topics: new Map(topics.map((t) => [t.id, t.label])) };
  return metaCache;
}
