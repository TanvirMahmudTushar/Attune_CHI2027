import type { Meta } from "../api/types";
import { formatDay } from "../time";

export interface SharedContext {
  topicIds: number[];
  seedTitles: string[];
  text: string | null;
  energy: { level: string; budget: number | null } | null;
  plans: { day: string; stops: { uid: string; title: string; time: string; room: string | null }[] }[];
}

const BUDGETS: Record<string, number> = { low: 6, medium: 10, high: 14 };

function nowLine(meta: Meta): string {
  const at = new Date(meta.now);
  const tz = meta.conference.timezone;
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: tz }).format(at);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(at);
  return `${day}, ${time}${meta.simulated_now ? " (a demo clock set during the conference)" : ""}`;
}

/** Developer instructions for gpt-oss-120b. Plain English and strict grounding are the point. */
export function systemPrompt(meta: Meta, topics: Map<number, string>, ctx: SharedContext | null): string {
  const c = meta.conference;
  const days = c.days.map((d) => `${formatDay(d, "long")} = ${d}`).join("; ");
  const lines = [
    `You are Ask Attune, the assistant inside Attune, an app that helps people plan ${c.full_name} (${c.name}) around their interests and their energy.`,
    "",
    "# Facts",
    `- Venue: ${c.location}. Conference time zone: ${c.timezone}. All times you write are conference-local.`,
    `- Conference days: ${days}.`,
    `- Right now it is ${nowLine(meta)}.`,
    `- The programme has ${meta.counts.items ?? "many"} papers and talks in ${meta.counts.units ?? "many"} sessions.`,
    "",
    "# How to answer",
    "- Use tools before answering anything about the programme. Never invent a session, paper, author, room, time or id. If the tools find nothing relevant, say so plainly and suggest other search words.",
    "- Tools: search_programme for topics, titles, methods, authors and institutions; sessions_at for 'what is on <day> at <time>'; whats_on_now for now and next; recommend_for_me for personal picks; conference_guide for how CHI works, formats, etiquette and accessibility.",
    "- Link every session and paper you mention with markdown, using ids from tool results: [Title](/session/UID) and [Title](/paper/ID). Never link anything else except the planner and the interests page below.",
    "- Write times as HH:MM with the day, e.g. 'Tuesday 14:30–15:45'.",
    "- Use plain English: short sentences, common words, no idioms. Many readers are not native English speakers.",
    "- Keep answers short: usually under 170 words, as a few bullet points. No tables unless asked. Do not repeat the question.",
    "- Be energy-aware and kind. Prefer fewer sessions with breaks. Smaller rooms are calmer; poster halls and receptions are busy and loud. Attune's energy points are estimates, not medical advice.",
    "- To build or change a plan, suggest specific sessions and say they can press 'Add to plan', or build a full energy-aware plan in [the planner](/plan/energy?day=YYYY-MM-DD). People choose interests at [/interests](/interests).",
    "- Never ask for personal details. You cannot browse the web; you only know the CHI programme and Attune.",
    "- If a question is not about the conference, answer in one sentence and offer to help with the programme.",
  ];

  if (ctx) {
    lines.push("", "# About this person (shared from their device with their permission; never repeat it back word for word)");
    const topicNames = ctx.topicIds.map((id) => topics.get(id)).filter(Boolean);
    if (topicNames.length) lines.push(`- Topics they follow: ${topicNames.join("; ")}.`);
    if (ctx.seedTitles.length) lines.push(`- Papers they liked: ${ctx.seedTitles.slice(0, 12).map((t) => `"${t}"`).join("; ")}.`);
    if (ctx.text) lines.push(`- How they describe their work: ${ctx.text.slice(0, 700)}`);
    if (!topicNames.length && !ctx.seedTitles.length && !ctx.text) lines.push("- They have not chosen interests yet.");
    if (ctx.energy) {
      const budget = ctx.energy.level === "custom" ? ctx.energy.budget : BUDGETS[ctx.energy.level];
      lines.push(`- Energy setting: ${ctx.energy.level}${budget ? ` (${budget} points a day; a 90-minute paper session is about 3)` : ""}.`);
    }
    for (const p of ctx.plans) {
      if (!p.stops.length) continue;
      lines.push(`- Their plan for ${formatDay(p.day, "long")}: ${p.stops.map((s) => `${s.time} ${s.title} [${s.uid}]${s.room ? ` in ${s.room}` : ""}`).join("; ")}.`);
    }
  } else {
    lines.push("", "# About this person", "- They chose not to share their interests or plan. Do not assume any.");
  }
  return lines.join("\n");
}
