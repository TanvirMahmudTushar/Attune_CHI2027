import { z } from "zod";
import type { Item, Unit } from "../api/types";

/** What the browser sends. Everything is capped: input is untrusted. */
export const AskRequest = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) }))
    .min(1)
    .max(24)
    .refine((m) => m[m.length - 1]?.role === "user", "The last message must be from the person."),
  context: z
    .object({
      interests: z.object({
        item_ids: z.array(z.number().int()).max(50),
        topic_ids: z.array(z.number().int()).max(20),
        text: z.string().max(5000).nullable(),
        avoid_item_ids: z.array(z.number().int()).max(100),
      }),
      seedTitles: z.array(z.string().max(300)).max(50),
      energy: z.object({ level: z.enum(["low", "medium", "high", "custom"]), budget: z.number().min(1).max(30).nullable() }).nullable(),
      plans: z
        .array(
          z.object({
            day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            stops: z.array(z.object({ uid: z.string().max(32), title: z.string().max(300), time: z.string().max(40), room: z.string().max(200).nullable() })).max(40),
          }),
        )
        .max(10),
    })
    .nullable(),
});

export type AskRequest = z.infer<typeof AskRequest>;

/** One line of the NDJSON answer stream. */
export type AskEvent =
  | { type: "status"; label: string }
  | { type: "thinking" }
  | { type: "refs"; items: Item[]; units: Unit[] }
  | { type: "text"; delta: string }
  | { type: "error"; message: string }
  | { type: "done" };
