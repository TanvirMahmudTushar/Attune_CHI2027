"use client";

import { Award, CalendarDays, CalendarPlus, Check, Clapperboard, ExternalLink, Map, MapPin, PlayCircle, Plus, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CrowdBadge, FormatChip, StatusBadge } from "@/components/attune/badges";
import { ItemCard, RoomLine } from "@/components/attune/cards";
import { FormatHelp, InterestToggles, PlanToggle } from "@/components/attune/controls";
import { NoteEditor, SaveToggle } from "@/components/attune/personal";
import { ReadAloud } from "@/components/attune/read-aloud";
import { ShareLink } from "@/components/attune/share-link";
import { downloadCalendar } from "@/components/views/plan/share-dialog";
import { BackButton, BackLink, PageHeader, Section } from "@/components/attune/page";
import { Spotlight } from "@/components/attune/spotlight";
import { ErrorState, Loading } from "@/components/attune/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useItem, useSimilar, useTopic, useUnit } from "@/lib/api/queries";
import { FORMAT_HUE, hueStyle, initials, nameHue, topicHue } from "@/lib/format";
import { useTimeFormat } from "@/lib/hooks";
import { announce } from "@/lib/announce";
import { CROWD, DROP_IN, plural, topicName } from "@/lib/labels";
import { noteKey, useStore } from "@/lib/store";

// ---- topic ------------------------------------------------------------------------------------------

const PAGE = 20;

export function TopicView() {
  const { id } = useParams<{ id: string }>();
  const topicId = Number(id);
  const { data, isPending, error, refetch } = useTopic(topicId);
  const following = useStore((s) => s.topicIds.includes(topicId));
  const toggleTopic = useStore((s) => s.toggleTopic);
  const [shown, setShown] = useState(PAGE);
  const name = data ? topicName(data.label) : "Topic";

  return (
    <>
      <PageHeader
        title={name}
        eyebrow={
          <span className="inline-flex items-center gap-2" style={hueStyle(topicHue(topicId))}>
            <span className="hue-dot size-2 rounded-full" aria-hidden /> Topic
          </span>
        }
        lead={data ? `${data.size} papers and talks. Key words: ${data.terms.slice(0, 8).join(", ")}.` : undefined}
        back={<BackLink href="/explore">Explore</BackLink>}
        actions={
          data && (
            <Button
              variant={following ? "secondary" : "default"}
              onClick={() => {
                toggleTopic(topicId);
                announce(following ? "Topic removed from your interests." : "Topic added to your interests.");
              }}
            >
              {following ? <Check aria-hidden className="text-mint" /> : <Plus aria-hidden />}
              {following ? "In your interests" : "Add to my interests"}
            </Button>
          )
        }
      />
      {isPending && <Loading label="Loading topic" />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && (
        <>
          <ul className="grid gap-3 md:grid-cols-2">
            {data.examples.slice(0, shown).map((it) => (
              <li key={it.id}>
                <ItemCard item={it} as="h2" className="h-full">
                  <InterestToggles id={it.id} title={it.title} />
                </ItemCard>
              </li>
            ))}
          </ul>
          {shown < data.examples.length && (
            <Button variant="outline" className="mt-4 w-full" onClick={() => setShown(shown + PAGE)}>
              Show {Math.min(PAGE, data.examples.length - shown)} more
            </Button>
          )}
        </>
      )}
    </>
  );
}

// ---- session ----------------------------------------------------------------------------------------

export function SessionView() {
  const { uid } = useParams<{ uid: string }>();
  const { data: u, isPending, error, refetch } = useUnit(decodeURIComponent(uid));
  const t = useTimeFormat();
  const visit = useStore((s) => s.visit);
  useEffect(() => {
    if (u) visit({ key: u.uid, title: u.title });
  }, [u, visit]);

  return (
    <>
      <PageHeader
        title={u?.title ?? "Session"}
        eyebrow={u ? <FormatChip format={u.format} label={u.format_label} className="normal-case tracking-normal" /> : "Session"}
        back={<BackButton fallback="/explore" />}
      />
      {isPending && <Loading label="Loading session" />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {u && (
        <>
          <Spotlight className="relative overflow-hidden p-5 sm:p-6" style={hueStyle(FORMAT_HUE[u.format])}>
            <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-[radial-gradient(circle,oklch(0.72_0.15_var(--h)/25%),transparent_65%)] blur-2xl" aria-hidden />
            <dl className="relative grid gap-4 sm:grid-cols-3">
              <div className="flex gap-3">
                <dt>
                  <span className="grid size-10 place-items-center rounded-xl bg-white/6">
                    <CalendarDays aria-hidden className="size-5 text-sky" />
                  </span>
                  <span className="sr-only">When</span>
                </dt>
                <dd className="text-sm">
                  <span className="block font-medium">{t.day(u.day, "long")}</span>
                  <span className="font-mono text-muted-foreground tabular-nums">{t.range(u.start_ms, u.end_ms)}</span>
                </dd>
              </div>
              <div className="flex gap-3">
                <dt>
                  <span className="grid size-10 place-items-center rounded-xl bg-white/6">
                    <MapPin aria-hidden className="size-5 text-mint" />
                  </span>
                  <span className="sr-only">Where</span>
                </dt>
                <dd className="text-sm">
                  <span className="block font-medium">
                    <RoomLine unit={u} />
                  </span>
                  {u.room?.floor?.map_url && (
                    <a className="inline-flex items-center gap-1 text-muted-foreground underline underline-offset-4 hover:text-foreground" href={u.room.floor.map_url} target="_blank" rel="noreferrer noopener">
                      <Map aria-hidden className="size-3.5" /> Floor map<span className="sr-only"> (opens an image in a new tab)</span>
                    </a>
                  )}
                </dd>
              </div>
              {u.status !== "cancelled" && (
                <div className="flex gap-3">
                  <dt>
                    <span className="grid size-10 place-items-center rounded-xl bg-white/6">
                      <Users aria-hidden className="size-5 text-violet" />
                    </span>
                    <span className="sr-only">Crowd</span>
                  </dt>
                  <dd className="text-sm">
                    <span className="block font-medium">{CROWD[u.crowd].label}</span>
                    <span className="text-muted-foreground">
                      {CROWD[u.crowd].long}
                      {u.room?.capacity ? ` Room for about ${u.room.capacity.toLocaleString("en-GB")}.` : ""}
                    </span>
                  </dd>
                </div>
              )}
            </dl>
            <div className="relative mt-5 flex flex-wrap items-center gap-2">
              <StatusBadge status={u.status} note={u.status_note} />
              {u.status !== "cancelled" && <CrowdBadge crowd={u.crowd} />}
              {DROP_IN.has(u.format) && <Badge variant="glass">You can come and go</Badge>}
              {u.invitation_only && <Badge variant="glass">Invitation only</Badge>}
              {u.is_remote && <Badge variant="glass">Online</Badge>}
              <FormatHelp format={u.format} label={u.format_label} />
            </div>
            {u.status_note && <p className="relative mt-3 text-sm text-[color:var(--fg-amber)]">{u.status_note}</p>}
            <div className="relative mt-5 flex flex-wrap gap-2">
              <PlanToggle unit={u} day={u.day} size="default" />
              <Button asChild variant="outline">
                <Link href={`/ask?q=${encodeURIComponent(`Tell me about the session "${u.title}" and whether it suits me.`)}`}>
                  <Sparkles aria-hidden /> Ask about this
                </Link>
              </Button>
              {u.status !== "cancelled" && (
                <Button variant="outline" onClick={() => void downloadCalendar([u.uid], "chi-session.ics")}>
                  <CalendarPlus aria-hidden /> Add to calendar
                </Button>
              )}
              <ShareLink title={u.title} path={`/session/${u.uid}`} size="default" />
            </div>
          </Spotlight>

          <div className="mt-4">
            <NoteEditor noteKey={noteKey.unit(u.uid)} about={u.title} />
          </div>

          {u.description && (
            <Section title="About this session" id="about">
              <p className="prose-attune">{u.description}</p>
            </Section>
          )}

          {u.chairs.length > 0 && <p className="mt-6 text-sm text-muted-foreground">Chaired by {u.chairs.join(", ")}.</p>}

          {u.items.length > 0 && (
            <Section title={plural(u.items.length, "talk")} id="talks" description={DROP_IN.has(u.format) && u.items.length > 1 ? "You can arrive or leave between talks." : undefined}>
              <ol className="grid gap-3">
                {u.items.map((it) => (
                  <li key={it.id}>
                    <ItemCard item={{ ...it, sessions: [] }}>
                      <InterestToggles id={it.id} title={it.title} showAvoid={false} />
                    </ItemCard>
                  </li>
                ))}
              </ol>
            </Section>
          )}
        </>
      )}
    </>
  );
}

// ---- paper ------------------------------------------------------------------------------------------

const AUTHORS_SHOWN = 8;

export function PaperView() {
  const { id } = useParams<{ id: string }>();
  const itemId = Number(id);
  const { data: it, isPending, error, refetch } = useItem(itemId);
  const similar = useSimilar(itemId);
  const [allAuthors, setAllAuthors] = useState(false);
  const visit = useStore((s) => s.visit);
  useEffect(() => {
    if (it) visit({ key: noteKey.item(it.id), title: it.title });
  }, [it, visit]);
  const authors = it ? (allAuthors ? it.authors : it.authors.slice(0, AUTHORS_SHOWN)) : [];

  return (
    <>
      <PageHeader
        title={it?.title ?? "Paper"}
        eyebrow={it ? <FormatChip format={it.format} label={it.format_label} className="normal-case tracking-normal" /> : "Paper"}
        back={<BackButton fallback="/explore" />}
      />
      {isPending && <Loading label="Loading" />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {it && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {it.award && (
              <Badge variant="warn" className="h-7">
                <Award aria-hidden /> {it.award}
              </Badge>
            )}
            <FormatHelp format={it.format} label={it.format_label} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <SaveToggle item={{ id: it.id, title: it.title, doi: it.doi_url }} />
            <InterestToggles id={it.id} title={it.title} />
            <ShareLink title={it.title} path={`/paper/${it.id}`} />
            {it.doi_url && (
              <Button asChild variant="outline" size="sm">
                <a href={it.doi_url} target="_blank" rel="noreferrer noopener">
                  <ExternalLink aria-hidden /> Read the paper<span className="sr-only"> (opens the ACM Digital Library in a new tab)</span>
                </a>
              </Button>
            )}
            {it.video_url && (
              <Button asChild variant="outline" size="sm">
                <a href={it.video_url} target="_blank" rel="noreferrer noopener">
                  <PlayCircle aria-hidden /> Watch the video<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </Button>
            )}
            <Button asChild variant="outline" size="sm">
              <Link href="/explain">
                <Clapperboard aria-hidden /> Have the PDF? Explain it as a video
              </Link>
            </Button>
          </div>

          <div className="mt-4">
            <NoteEditor noteKey={noteKey.item(it.id)} about={it.title} />
          </div>

          <Section title="When and where" id="where">
            {it.sessions.length === 0 ? (
              <p className="text-muted-foreground">Not scheduled in a session.</p>
            ) : (
              <ul className="grid gap-3">
                {it.sessions.map((s) => (
                  <li key={s.uid}>
                    <Spotlight className="flex flex-wrap items-center gap-4 p-4">
                      <div className="min-w-0 flex-1">
                        <Link className="font-medium hover:underline" href={`/session/${s.uid}`}>
                          {s.title}
                        </Link>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {s.time_label}
                          {s.room ? ` · ${s.room}` : ""}
                        </p>
                        <div className="mt-2">
                          <StatusBadge status={s.status} />
                        </div>
                      </div>
                      <PlanToggle unit={s} day={s.day} />
                    </Spotlight>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {it.abstract && (
            <Section title="Abstract" id="abstract">
              <p className="prose-attune">{it.abstract}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <ReadAloud text={`${it.title}. ${it.abstract}`} what="abstract" />
                {it.topic && (
                  <Link href={`/explore/topic/${it.topic.id}`} className="hue-chip inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium" style={hueStyle(topicHue(it.topic.id))}>
                    Topic: {topicName(it.topic.label)}
                  </Link>
                )}
                {it.keyphrases.map((k) => (
                  <span key={k} className="inline-flex h-8 items-center rounded-full border border-white/10 px-3 text-xs text-muted-foreground">
                    {k}
                  </span>
                ))}
              </div>
            </Section>
          )}

          <Section title="Authors" id="authors" count={it.authors.length}>
            <ul className="grid gap-2 sm:grid-cols-2">
              {authors.map((a) => (
                <li key={a.person_id} className="flex items-center gap-3 rounded-xl bg-white/3 p-3">
                  <span className="hue-chip grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold" style={hueStyle(nameHue(a.name))} aria-hidden>
                    {initials(a.name)}
                  </span>
                  <span className="min-w-0 text-sm">
                    <span className="block truncate font-medium">{a.name}</span>
                    {a.institution && <span className="block truncate text-xs text-muted-foreground">{a.institution}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {it.authors.length > AUTHORS_SHOWN && (
              <Button variant="ghost" size="sm" className="mt-3" onClick={() => setAllAuthors(!allAuthors)}>
                {allAuthors ? "Show fewer authors" : `Show all ${it.authors.length} authors`}
              </Button>
            )}
          </Section>

          <Section title="More like this" id="similar" icon={<Sparkles aria-hidden />}>
            {similar.isPending && <Loading label="Finding similar work" lines={2} />}
            {similar.data && (
              <ul className="grid gap-3 md:grid-cols-2">
                {similar.data.map((r) => (
                  <li key={r.item.id}>
                    <ItemCard item={r.item} why={r.why} className="h-full">
                      <InterestToggles id={r.item.id} title={r.item.title} showAvoid={false} />
                    </ItemCard>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </>
  );
}
