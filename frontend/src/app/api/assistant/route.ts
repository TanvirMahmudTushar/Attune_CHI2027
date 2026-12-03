/**
 * Ask Attune: answers questions about the CHI programme with OpenAI's gpt-oss-120b on Groq.
 *
 * Privacy: nothing is stored or logged here. The question (and, only if the person allows it,
 * their interests and plan) is sent to Groq to produce the answer; Groq does not retain API
 * inputs by default. The key stays on this server. Answers are grounded with read-only tools
 * over the public programme.
 */
import { connection } from "next/server";
import { friendlyError, GROQ_MODEL, streamRound, type ChatMessage } from "@/lib/assistant/groq";
import { systemPrompt, type SharedContext } from "@/lib/assistant/prompt";
import { AskRequest, type AskEvent } from "@/lib/assistant/protocol";
import { clientIp, rateLimit } from "@/lib/assistant/rate-limit";
import { conferenceFacts, runTool, TOOL_DEFS, toolLabel, ToolError, type ToolRefs } from "@/lib/assistant/tools";

const MAX_ROUNDS = 6;
const MAX_BODY = 64 * 1024;

const apiKey = () => process.env.GROQ_API_KEY?.trim() || "";

export async function GET() {
  await connection(); // read the environment at request time, not at build time
  return Response.json(
    { enabled: !!apiKey(), model: GROQ_MODEL, provider: "Groq" },
    { headers: { "Cache-Control": "no-store" } },
  );
}

function problem(status: number, title: string, detail: string, extra?: HeadersInit) {
  return Response.json({ title, detail, status }, { status, headers: { "Content-Type": "application/problem+json", ...extra } });
}

export async function POST(request: Request) {
  const key = apiKey();
  if (!key) return problem(503, "Not configured", "Ask Attune is not switched on for this server.");

  const wait = rateLimit(clientIp(request.headers));
  if (wait) return problem(429, "Too many questions", "Please wait a minute and try again.", { "Retry-After": String(wait) });

  const raw = await request.text();
  if (raw.length > MAX_BODY) return problem(413, "Too large", "That message is too long.");
  let parsed: AskRequest;
  try {
    parsed = AskRequest.parse(JSON.parse(raw));
  } catch {
    // Never echo what was sent.
    return problem(422, "Invalid request", "The question could not be read.");
  }

  const ctx = parsed.context;
  const shared: SharedContext | null = ctx
    ? { topicIds: ctx.interests.topic_ids, seedTitles: ctx.seedTitles, text: ctx.interests.text, energy: ctx.energy, plans: ctx.plans }
    : null;

  const encoder = new TextEncoder();
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(90_000)]);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: AskEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
        } catch {
          /* client went away */
        }
      };
      const seen = { items: new Set<number>(), units: new Set<string>() };
      const sendRefs = (refs: ToolRefs) => {
        const items = refs.items.filter((it) => !seen.items.has(it.id) && seen.items.add(it.id));
        const units = refs.units.filter((u) => !seen.units.has(u.uid) && seen.units.add(u.uid));
        if (items.length || units.length) send({ type: "refs", items, units });
      };

      try {
        const { meta, topics } = await conferenceFacts(signal);
        const messages: ChatMessage[] = [
          { role: "system", content: systemPrompt(meta, topics, shared) },
          ...parsed.messages.map((m) => ({ role: m.role, content: m.content }) as ChatMessage),
        ];
        let thinkingSent = false;

        for (let round = 0; round < MAX_ROUNDS; round++) {
          const lastRound = round === MAX_ROUNDS - 1;
          const r = await streamRound({
            apiKey: key,
            messages,
            tools: lastRound ? [] : TOOL_DEFS,
            signal,
            onText: (delta) => send({ type: "text", delta }),
            onThinking: () => {
              if (!thinkingSent) {
                thinkingSent = true;
                send({ type: "thinking" });
              }
            },
          });
          if (!r.toolCalls.length) break;

          messages.push({ role: "assistant", content: r.content, tool_calls: r.toolCalls });
          for (const call of r.toolCalls) {
            let args: Record<string, unknown> = {};
            try {
              args = call.function.arguments ? (JSON.parse(call.function.arguments) as Record<string, unknown>) : {};
            } catch {
              /* malformed arguments: the tool reports the problem */
            }
            send({ type: "status", label: toolLabel(call.function.name, args) });
            let result: string;
            try {
              const out = await runTool(call.function.name, args, { interests: ctx?.interests ?? null, signal });
              result = out.result;
              sendRefs(out.refs);
            } catch (err) {
              if ((err as Error).name === "AbortError") throw err;
              result = JSON.stringify({ error: err instanceof ToolError ? err.message : "The programme service is not reachable right now." });
            }
            messages.push({ role: "tool", tool_call_id: call.id, content: result.slice(0, 24_000) });
          }
        }
        send({ type: "done" });
      } catch (err) {
        if ((err as Error).name !== "AbortError") send({ type: "error", message: friendlyError(err) });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
