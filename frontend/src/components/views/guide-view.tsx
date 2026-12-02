"use client";

import { Accessibility, Armchair, BatteryMedium, BookOpen, Coffee, ExternalLink, Footprints, Headphones, HeartHandshake, MessagesSquare, Sun, Users } from "lucide-react";
import Link from "next/link";
import { FormatChip } from "@/components/pace/badges";
import { PageHeader } from "@/components/pace/page";
import { Spotlight } from "@/components/pace/spotlight";
import { ErrorState, Loading } from "@/components/pace/states";
import { Button } from "@/components/ui/button";
import { useGuide } from "@/lib/api/queries";

const ENERGY_SECTION = {
  id: "energy",
  title: "How Pace estimates energy",
  body: [
    "Each day has a budget of energy points: low is 6, medium is 10 and high is 14. You choose.",
    "A 90-minute paper session costs about 3 points. Posters and demos cost a little more, because you stand and talk. Longer sessions cost more, but not twice as much for twice the time.",
    "Busy rooms add a little, walking to another floor or building adds a little, and back-to-back sessions with no time between them add a little. A break of 45 minutes or more gives a little back.",
    "You can tell Pace that crowds, walking or talking tire you more or less than most people. Every number in a plan explains where it comes from.",
    "These are estimates to help you pace yourself. They are not medical advice, and you know your body best.",
  ],
};

const SECTION_ICON: Record<string, typeof BookOpen> = {
  "what-is-chi": BookOpen,
  "a-day": Sun,
  etiquette: Users,
  "first-time": HeartHandshake,
  rest: Coffee,
  energy: BatteryMedium,
};

export function GuideView() {
  const { data, isPending, error, refetch } = useGuide();
  const sections = data ? [...data.sections, ENERGY_SECTION] : [];

  return (
    <>
      <PageHeader
        title="Guide"
        eyebrow="For first-timers (and everyone)"
        heading={
          <>
            A short guide to <span className="font-serif font-normal italic text-aurora">CHI</span>
          </>
        }
        lead="Plain answers to what first-timers ask. Read it in about 5 minutes."
      />
      {isPending && <Loading label="Loading the guide" lines={4} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && (
        <div className="lg:grid lg:grid-cols-[13rem_1fr] lg:gap-10">
          <nav aria-label="On this page" className="mb-8 lg:sticky lg:top-12 lg:mb-0 lg:self-start">
            <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:gap-0.5 lg:px-0">
              {[...sections.map((s) => ({ id: s.id, title: s.title })), { id: "formats", title: "Session types" }, { id: "access", title: "Accessibility" }].map((s) => (
                <li key={s.id} className="shrink-0">
                  <a href={`#${s.id}`} className="glass inline-flex min-h-10 items-center rounded-full px-3.5 text-sm text-muted-foreground hover:text-foreground lg:flex lg:rounded-lg lg:border-transparent lg:bg-transparent lg:shadow-none lg:backdrop-blur-none lg:hover:bg-white/5">
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="space-y-5">
            {sections.map((s) => {
              const Icon = SECTION_ICON[s.id] ?? BookOpen;
              return (
                <Spotlight as="section" key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} tabIndex={-1} className="p-6 outline-none">
                  <h2 id={`${s.id}-h`} className="flex items-center gap-3 text-xl font-semibold">
                    <span className="grid size-10 place-items-center rounded-xl bg-white/6">
                      <Icon aria-hidden className="size-5 text-violet" />
                    </span>
                    {s.title}
                  </h2>
                  <ul className="mt-4 space-y-2.5">
                    {s.body.map((b) => (
                      <li key={b} className="flex gap-3 text-[0.98rem] leading-relaxed text-muted-foreground">
                        <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-white/30" aria-hidden />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </Spotlight>
              );
            })}

            <section id="formats" aria-labelledby="formats-h" tabIndex={-1} className="pt-6 outline-none">
              <h2 id="formats-h" className="mb-4 text-2xl font-semibold tracking-tight">
                Session types, explained
              </h2>
              <dl className="grid gap-3 md:grid-cols-2">
                {data.formats.map((f) => (
                  <Spotlight key={f.format} className="p-5">
                    <dt>
                      <FormatChip format={f.format} label={f.label} />
                    </dt>
                    <dd className="mt-3 space-y-2 text-sm">
                      <p className="text-foreground/90">{f.what}</p>
                      <p className="text-muted-foreground">
                        <strong className="font-medium text-foreground">Tip:</strong> {f.tip}
                      </p>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-subtle">
                        <span className="inline-flex items-center gap-1">
                          {f.standing ? <Footprints aria-hidden className="size-3.5" /> : <Armchair aria-hidden className="size-3.5" />}
                          {f.standing ? "Standing" : "Seated"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          {f.social ? <MessagesSquare aria-hidden className="size-3.5" /> : <Headphones aria-hidden className="size-3.5" />}
                          {f.social ? "Talking" : "Listening"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <BatteryMedium aria-hidden className="size-3.5" /> about {f.energy_per_90min} points for 90 minutes
                        </span>
                      </p>
                    </dd>
                  </Spotlight>
                ))}
              </dl>
            </section>

            <Spotlight as="section" id="access" aria-labelledby="access-h" tabIndex={-1} className="ring-aurora p-6 outline-none">
              <h2 id="access-h" className="flex items-center gap-3 text-xl font-semibold">
                <span className="grid size-10 place-items-center rounded-xl bg-white/6">
                  <Accessibility aria-hidden className="size-5 text-mint" />
                </span>
                Accessibility at the venue
              </h2>
              <p className="mt-3 text-muted-foreground">The conference publishes information about step-free routes, quiet rooms, captioning and other services. Ask at the registration desk too.</p>
              {data.accessibility_url && (
                <Button asChild className="mt-4">
                  <a href={data.accessibility_url} target="_blank" rel="noreferrer noopener">
                    Official accessibility information <ExternalLink aria-hidden />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </Button>
              )}
            </Spotlight>

            <p className="pt-4 text-sm text-muted-foreground">
              Ready?{" "}
              <Link className="font-medium text-foreground underline underline-offset-4" href="/interests">
                Choose your interests
              </Link>
              ,{" "}
              <Link className="font-medium text-foreground underline underline-offset-4" href="/plan">
                plan a day
              </Link>{" "}
              or{" "}
              <Link className="font-medium text-foreground underline underline-offset-4" href="/ask">
                ask Pace a question
              </Link>
              .
            </p>
          </div>
        </div>
      )}
    </>
  );
}
