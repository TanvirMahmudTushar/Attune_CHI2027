"use client";

import { Accessibility, Bug, Code2, ExternalLink, Scale, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader, Section } from "@/components/attune/page";
import { Spotlight } from "@/components/attune/spotlight";
import { useMeta } from "@/lib/api/queries";
import { SITE } from "@/lib/site";

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-foreground">
      {children}
      <ExternalLink aria-hidden className="size-3.5" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Points({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((x, i) => (
        <li key={i} className="flex gap-2.5 text-sm leading-relaxed">
          <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-[color:var(--fg-violet)]" />
          <span className="text-muted-foreground">{x}</span>
        </li>
      ))}
    </ul>
  );
}

const CONTENTS = [
  ["accessibility", "Accessibility statement"],
  ["privacy", "Privacy"],
  ["how", "How Attune works"],
  ["credits", "Credits and licences"],
  ["contact", "Feedback and security"],
] as const;

const FEATURES = [
  "Text size up to 150%, a hyperlegible font, More contrast, Reduce motion (also follows your device), light and dark appearance, and Calm mode.",
  "Everything works with a keyboard. One clear focus ring, a skip link, and focus moves to the page heading after each navigation.",
  "Touch targets are at least 44 by 44 pixels. Nothing needs dragging, a precise gesture or quick timing.",
  "Colour is never the only signal: formats, crowd levels and energy always have words and icons too. The energy ring is a real meter with its numbers written out.",
  "Status messages are announced politely to screen readers, once. There are no pop-ups, autoplay or flashing.",
  "Every removal can be undone. Attune asks to confirm only before deleting everything.",
  "Plain, literal language at about a 7th-grade level. Conference words like “LBW” and “SRC” are explained where they appear.",
  "Times are always in conference time, with a note when your device is in another time zone.",
  "It works offline once loaded, and needs no account, no password and no download.",
];

const LIMITS = [
  "Walking effort is estimated from floors, because the programme data has no distances. Rooms on the same floor may still be far apart.",
  "Floor maps come from the organisers as images without text descriptions. Room names and floors are always given in text.",
  "The topic map is visual. The list view next to it gives the same information.",
  "Energy points are estimates that you control, not medical advice.",
  "Ask Attune uses a language model and can make mistakes. Every session it names links to the real programme entry.",
  "Automated checks cover each screen. Testing with screen-reader users and disabled attendees is ongoing, and we will publish what we learn.",
];

export function AboutView() {
  const { data: meta } = useMeta();
  return (
    <>
      <PageHeader
        title="About Attune"
        eyebrow="Open, accessible, private"
        lead="Attune plans CHI around your interests and your energy. This page explains how it is made accessible, what happens to your data, and who made the parts it is built from."
      />

      <nav aria-label="On this page" className="glass mb-10 rounded-2xl p-4">
        <ul className="flex flex-wrap gap-2">
          {CONTENTS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="inline-flex h-11 items-center rounded-xl bg-white/4 px-3.5 text-sm hover:bg-white/8">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Section title="Accessibility statement" id="accessibility" icon={<Accessibility aria-hidden />}>
        <Spotlight className="space-y-6 p-5 sm:p-6">
          <p className="text-sm leading-relaxed">
            Attune aims to meet the <strong>Web Content Accessibility Guidelines (WCAG) 2.2 at level AA</strong>, with some AAA goals: body text contrast of at least 7:1, large touch targets and a strong focus indicator. It follows the W3C guidance on cognitive accessibility (COGA).
          </p>
          <div>
            <h3 className="mb-3 font-semibold">What Attune does</h3>
            <Points items={FEATURES} />
          </div>
          <div>
            <h3 className="mb-3 font-semibold">How we check</h3>
            <Points
              items={[
                "Automated axe checks for WCAG 2.2 A and AA run on every screen, on phone and desktop sizes, and in More contrast, Calm and large-text modes.",
                "Keyboard-only use, 320-pixel-wide screens, 200% zoom, reduced motion and Windows High Contrast are checked by hand.",
              ]}
            />
          </div>
          <div>
            <h3 className="mb-3 font-semibold">Known limitations</h3>
            <Points items={LIMITS} />
          </div>
          <p className="text-sm text-muted-foreground">
            Found a barrier? Please <Out href={SITE.accessibilityIssue}>tell us about it</Out>. Barriers are treated as bugs with high priority. For the conference itself, see the{" "}
            {meta?.conference.accessibility_url ? <Out href={meta.conference.accessibility_url}>official CHI accessibility FAQ</Out> : "official CHI accessibility FAQ"}. Statement updated 3 December 2026.
          </p>
        </Spotlight>
      </Section>

      <Section title="Privacy" id="privacy" icon={<ShieldCheck aria-hidden />}>
        <Spotlight className="space-y-4 p-5 sm:p-6">
          <Points
            items={[
              "No accounts, no cookies, no analytics, no tracking and no third-party scripts or fonts.",
              "Your interests, plans, reading list, notes and settings are stored only in this browser.",
              "To build a plan or suggestions, Attune sends your interests and energy settings with that one request. The server answers and forgets them. It keeps no logs of requests and no IP addresses.",
              "Notes are never sent anywhere.",
              "Shared plans travel in the link itself, after the # sign, which browsers never send to a server.",
              "Ask Attune is optional. Only after you agree does it send your question to Groq (model gpt-oss-120b), and your interests and plan only if you allow it. Attune keeps no copy.",
            ]}
          />
          <p className="text-sm">
            <Link href="/settings/data" className="underline underline-offset-4">
              See, export or delete your data
            </Link>
          </p>
        </Spotlight>
      </Section>

      <Section title="How Attune works" id="how" icon={<Sparkles aria-hidden />}>
        <Spotlight className="p-5 sm:p-6">
          <Points
            items={[
              "The programme comes from the official CHI feed, checked for changes once a minute. Changes to your plan appear in a quiet banner.",
              "Papers are compared by meaning with a small embedding model (Snowflake Arctic Embed XS), so suggestions work without your data leaving the request.",
              "Topics are found automatically from all abstracts, because the feed has no keywords.",
              "Your plan is chosen by an exact optimiser: the most interesting day that fits your energy budget, counting crowds, walking, back-to-back sessions and breaks.",
              "Suggestions are mixed for variety, and one talk a day comes from outside your usual topics.",
            ]}
          />
        </Spotlight>
      </Section>

      <Section title="Credits and licences" id="credits" icon={<Scale aria-hidden />}>
        <Spotlight className="space-y-4 p-5 sm:p-6 text-sm">
          <p>
            Attune is open source under the <Out href={SITE.licence}>MIT licence</Out>.{" "}
            {meta?.attribution ?? "Programme data © ACM CHI, licensed under CC BY-NC-SA 4.0."} Data derived from it (topics and vectors) is shared under the same <Out href={SITE.dataLicence}>CC BY-NC-SA 4.0</Out> licence.
          </p>
          <dl className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <dt className="font-medium">App</dt>
            <dd className="text-muted-foreground">Next.js, React, Radix UI and shadcn/ui, Tailwind CSS, Motion, TanStack Query, Zustand, Zod, cmdk, Sonner, Vaul, Lucide icons, lz-string, qrcode, d3-hierarchy, react-markdown</dd>
            <dt className="font-medium">Server</dt>
            <dd className="text-muted-foreground">FastAPI, Pydantic, Uvicorn, NumPy, scikit-learn, httpx, orjson, FastEmbed with ONNX Runtime</dd>
            <dt className="font-medium">Models</dt>
            <dd className="text-muted-foreground">Snowflake Arctic Embed XS (embeddings, on the server); OpenAI gpt-oss-120b on Groq (Ask Attune, optional)</dd>
            <dt className="font-medium">Fonts</dt>
            <dd className="text-muted-foreground">Geist, Instrument Serif, Atkinson Hyperlegible Next (all self-hosted)</dd>
          </dl>
          {meta && (
            <p className="text-xs text-subtle">
              Programme: {meta.conference.name}, revision {meta.revision ?? "unknown"}. API version {meta.version}.
            </p>
          )}
        </Spotlight>
      </Section>

      <Section title="Feedback and security" id="contact" icon={<Bug aria-hidden />}>
        <Spotlight className="flex flex-wrap gap-x-6 gap-y-3 p-5 text-sm sm:p-6">
          <Out href={SITE.repo}>
            <Code2 aria-hidden className="size-4" /> Source code
          </Out>
          <Out href={SITE.issues}>Report a problem</Out>
          <Out href={SITE.security}>Report a security issue privately</Out>
        </Spotlight>
      </Section>
    </>
  );
}
