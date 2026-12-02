/**
 * Minimal client for Groq's OpenAI-compatible Chat Completions API, streaming, with tool calls.
 * Kept dependency-free on purpose: small, auditable, and nothing else sees the key.
 */

/** GROQ_BASE_URL is for an OpenAI-compatible gateway or proxy; the default is Groq itself. */
export const GROQ_URL = `${(process.env.GROQ_BASE_URL ?? "https://api.groq.com/openai/v1").replace(/\/$/, "")}/chat/completions`;
export const GROQ_MODEL = process.env.GROQ_MODEL ?? "openai/gpt-oss-120b";

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export class GroqError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface Delta {
  content?: string | null;
  reasoning?: string | null;
  tool_calls?: { index?: number; id?: string; type?: string; function?: { name?: string; arguments?: string } }[];
}

export interface RoundResult {
  content: string;
  toolCalls: ToolCall[];
  finishReason: string | null;
}

/**
 * One model turn. Streams text through `onText` as it arrives and returns the full text plus any
 * tool calls (accumulated from streamed fragments, which may arrive whole or in pieces).
 */
export async function streamRound(opts: {
  apiKey: string;
  messages: ChatMessage[];
  tools: readonly unknown[];
  signal: AbortSignal;
  onText: (delta: string) => void;
  onThinking?: () => void;
}): Promise<RoundResult> {
  const effort = process.env.GROQ_REASONING_EFFORT;
  const res = await fetch(GROQ_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: opts.messages,
      // The final round has no tools, so the model must answer; tool_choice is only valid with tools.
      ...(opts.tools.length ? { tools: opts.tools, tool_choice: "auto", parallel_tool_calls: false } : {}),
      stream: true,
      temperature: 0.5,
      max_completion_tokens: 2048,
      reasoning_effort: effort === "medium" || effort === "high" ? effort : "low",
      include_reasoning: false,
    }),
    signal: opts.signal,
  });

  if (!res.ok || !res.body) {
    let detail = "";
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      detail = body.error?.message ?? "";
    } catch {
      /* not JSON */
    }
    throw new GroqError(res.status, detail || res.statusText || "Model request failed");
  }

  const calls = new Map<number, ToolCall>();
  let content = "";
  let finishReason: string | null = null;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const handle = (line: string) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let chunk: { choices?: { delta?: Delta; finish_reason?: string | null }[]; error?: { message?: string } };
    try {
      chunk = JSON.parse(data);
    } catch {
      return;
    }
    if (chunk.error) throw new GroqError(500, chunk.error.message ?? "Model stream error");
    const choice = chunk.choices?.[0];
    if (!choice) return;
    const d = choice.delta ?? {};
    if (d.reasoning) opts.onThinking?.();
    if (d.content) {
      content += d.content;
      opts.onText(d.content);
    }
    for (const tc of d.tool_calls ?? []) {
      const i = tc.index ?? calls.size;
      const prev = calls.get(i) ?? { id: "", type: "function" as const, function: { name: "", arguments: "" } };
      if (tc.id) prev.id = tc.id;
      if (tc.function?.name) prev.function.name += tc.function.name;
      if (tc.function?.arguments) prev.function.arguments += tc.function.arguments;
      calls.set(i, prev);
    }
    if (choice.finish_reason) finishReason = choice.finish_reason;
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, "");
      buffer = buffer.slice(nl + 1);
      handle(line);
    }
  }
  if (buffer.trim()) handle(buffer.trim());

  const toolCalls = [...calls.values()]
    .filter((c) => c.function.name)
    .map((c, i) => ({ ...c, id: c.id || `call_${Date.now()}_${i}` }));
  return { content, toolCalls, finishReason };
}

/** Plain-language message for a failed model call. Never includes the key or raw upstream text. */
export function friendlyError(err: unknown): string {
  if (err instanceof GroqError) {
    if (err.status === 401 || err.status === 403) return "Ask Pace is not set up correctly on this server (the model key was refused).";
    if (err.status === 429) return "Ask Pace is busy right now. Please wait a minute and try again.";
    if (err.status === 400) return "The model could not handle that request. Try asking in a different way.";
    if (err.status >= 500) return "The model service had a problem. Please try again in a moment.";
  }
  if ((err as Error)?.name === "TimeoutError") return "The answer took too long. Please try again.";
  return "Something went wrong while answering. Please try again.";
}
