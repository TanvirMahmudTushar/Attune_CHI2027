"use client";

import { Bookmark, CalendarDays, ChevronRight, FileText, History, LayoutGrid, List, Orbit, Pencil, Search, Sparkles, Users, X } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ItemCard, UnitCard } from "@/components/attune/cards";
import { InterestToggles } from "@/components/attune/controls";
import { PageHeader, Section } from "@/components/attune/page";
import { Spotlight } from "@/components/attune/spotlight";
import { ErrorState, Loading } from "@/components/attune/states";
import { TopicMap } from "@/components/attune/topic-map";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useGuide, useMeta, usePeople, useRecommendations, useSearch, useTopics } from "@/lib/api/queries";
import { hueStyle, initials, nameHue, topicHue } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import { plural, topicName } from "@/lib/labels";
import { hasInterests, useStore } from "@/lib/store";
import { formatDay } from "@/lib/time";

function ForYou() {
  const recs = useRecommendations(10);
  const seeds = useStore((s) => s.seeds.length);
  const topics = useStore((s) => s.topicIds.length);
  return (
    <Section
      title="Suggested for you"
      id="for-you"
      icon={<Sparkles aria-hidden />}
      description={`Based on ${plural(seeds, "paper")} and ${plural(topics, "topic")} you chose. Varied on purpose, so you also see neighbouring work.`}
      aside={
        <Button asChild variant="ghost" size="sm">
          <Link href="/interests">
            <Pencil aria-hidden /> Edit interests
          </Link>
        </Button>
      }
    >
      {recs.isPending && <Loading label="Finding suggestions" />}
      {recs.isError && <ErrorState error={recs.error} onRetry={() => void recs.refetch()} />}
      {recs.data && (
        <ul className="grid gap-3 md:grid-cols-2">
          {recs.data.recommendations.map((r, i) => (
            <motion.li key={r.item.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <ItemCard item={r.item} why={r.why} className="h-full">
                <InterestToggles id={r.item.id} title={r.item.title} />
              </ItemCard>
            </motion.li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function People() {
  const { data } = usePeople(6);
  if (!data?.length) return null;
  return (
    <Section title="People presenting near your interests" id="people" icon={<Users aria-hidden />} description="From the public programme. A good start for “I liked your talk” conversations.">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((p) => (
          <li key={p.person_id}>
            <Spotlight className="h-full p-4">
              <div className="flex items-center gap-3">
                <span className="hue-chip grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold" style={hueStyle(nameHue(p.name))} aria-hidden>
                  {initials(p.name)}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.name}</p>
                  {p.institution && <p className="truncate text-xs text-muted-foreground">{p.institution}</p>}
                </div>
              </div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {p.items.slice(0, 2).map((it) => (
                  <li key={it.id}>
                    <Link className="line-clamp-2 text-muted-foreground hover:text-foreground hover:underline" href={`/paper/${it.id}`}>
                      {it.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </Spotlight>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Topics() {
  const { data, isPending, error, refetch } = useTopics();
  const followed = useStore((s) => s.topicIds);
  const [view, setView] = useState<"map" | "list">("map");
  return (
    <Section
      title="Browse by topic"
      id="topics"
      icon={<Orbit aria-hidden />}
      count={data?.length}
      description="Discovered from every abstract. Bigger means more papers."
      aside={
        <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as "map" | "list")} aria-label="Topic view" className="rounded-xl bg-white/4 p-1">
          <ToggleGroupItem value="map" className="h-9 rounded-lg px-3 text-xs data-[state=on]:bg-white data-[state=on]:text-black" aria-label="Map">
            <LayoutGrid aria-hidden className="size-4" /> Map
          </ToggleGroupItem>
          <ToggleGroupItem value="list" className="h-9 rounded-lg px-3 text-xs data-[state=on]:bg-white data-[state=on]:text-black" aria-label="List">
            <List aria-hidden className="size-4" /> List
          </ToggleGroupItem>
        </ToggleGroup>
      }
    >
      {isPending && <Loading label="Loading topics" lines={2} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data &&
        (view === "map" ? (
          <TopicMap topics={data} followed={followed} />
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {data.map((t) => (
              <li key={t.id}>
                <Link href={`/explore/topic/${t.id}`} className="glass group flex min-h-14 items-center gap-3 rounded-xl px-4 transition-colors hover:bg-white/6" style={hueStyle(topicHue(t.id))}>
                  <span className="hue-dot size-2.5 shrink-0 rounded-full" aria-hidden />
                  <span className="flex-1 text-sm font-medium">{topicName(t.label)}</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {t.size}
                    <span className="sr-only"> papers</span>
                  </span>
                  <ChevronRight aria-hidden className="size-4 text-subtle transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        ))}
    </Section>
  );
}

export function ExploreView() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [day, setDay] = useState<string>(params.get("day") ?? "any");
  const [format, setFormat] = useState<string>(params.get("type") ?? "any");
  const { data: guide } = useGuide();
  const dq = useDebounced(q.trim(), 300);
  const { data: meta } = useMeta();
  const personal = useStore((s) => hasInterests(s));
  const results = useSearch(dq, day === "any" ? undefined : day, format === "any" ? undefined : format);

  // Keep the search in the address so Back returns to the same results.
  useEffect(() => {
    const sp = new URLSearchParams();
    if (dq) sp.set("q", dq);
    if (day !== "any") sp.set("day", day);
    if (format !== "any") sp.set("type", format);
    const next = sp.toString();
    if (next !== window.location.search.replace(/^\?/, "")) router.replace(`/explore${next ? `?${next}` : ""}`, { scroll: false });
  }, [dq, day, format, router]);

  const searching = dq.length >= 2;

  return (
    <>
      <PageHeader
        title="Explore"
        eyebrow="The whole programme"
        lead="Search every paper, session and author, or let Attune suggest work close to yours."
        actions={<ReadingListLink />}
      />

      <div className="mb-10 flex flex-col gap-3 sm:flex-row">
        <div className="glass flex h-14 flex-1 items-center gap-3 rounded-2xl px-4 focus-within:border-white/25" data-tour="search">
          <Search aria-hidden className="size-5 text-subtle" />
          <label htmlFor="explore-q" className="sr-only">
            Search papers, sessions and people
          </label>
          <input
            id="explore-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search titles, topics or authors"
            className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-subtle focus-visible:outline-none"
          />
          {q && (
            <button type="button" className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:text-foreground" aria-label="Clear search" onClick={() => setQ("")}>
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>
        {meta && (
          <Select value={day} onValueChange={setDay}>
            <SelectTrigger className="glass h-14! w-full rounded-2xl px-4 sm:w-52" aria-label="Day">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="any" className="min-h-10">
                Any day
              </SelectItem>
              {meta.conference.days.map((d) => (
                <SelectItem key={d} value={d} className="min-h-10">
                  {formatDay(d, "long")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {guide && (
          <Select value={format} onValueChange={setFormat}>
            <SelectTrigger className="glass h-14! w-full rounded-2xl px-4 sm:w-52" aria-label="Type of session">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="any" className="min-h-10">
                Any type
              </SelectItem>
              {guide.formats.map((f) => (
                <SelectItem key={f.format} value={f.format} className="min-h-10">
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {searching ? (
        <div aria-busy={results.isFetching}>
          <p className="sr-only" role="status">
            {results.data && !results.isFetching ? `${plural(results.data.items.length + results.data.sessions.length, "result")} for ${dq}.` : ""}
          </p>
          {results.isError && <ErrorState error={results.error} onRetry={() => void results.refetch()} />}
          {results.isPending && <Loading label="Searching" />}
          {results.data && results.data.sessions.length > 0 && (
            <Section title="Sessions" count={results.data.sessions.length} id="sessions">
              <ul className="grid gap-3">
                {results.data.sessions.map((u) => (
                  <li key={u.uid}>
                    <UnitCard unit={u} showDay />
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {results.data && (
            <Section title="Papers and talks" count={results.data.items.length} id="items">
              {results.data.items.length === 0 ? (
                <p className="text-muted-foreground">No matches. Try fewer or different words.</p>
              ) : (
                <ul className="grid gap-3 md:grid-cols-2">
                  {results.data.items.map((it) => (
                    <li key={it.id}>
                      <ItemCard item={it} className="h-full">
                        <InterestToggles id={it.id} title={it.title} showAvoid={false} />
                      </ItemCard>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}
        </div>
      ) : (
        <>
          {personal ? (
            <>
              <ForYou />
              <People />
            </>
          ) : (
            <Spotlight as="section" aria-labelledby="pers-h" className="ring-aurora p-6 sm:p-8">
              <h2 id="pers-h" className="text-xl font-semibold">
                Get suggestions for you
              </h2>
              <p className="mt-2 max-w-xl text-muted-foreground">Choose a few topics or papers and Attune will suggest work close to yours, and some that is a little different.</p>
              <Button asChild className="mt-5">
                <Link href="/interests">
                  <Sparkles aria-hidden /> Choose my interests
                </Link>
              </Button>
            </Spotlight>
          )}
          <RecentlyViewed />
          <Topics />
        </>
      )}
    </>
  );
}

function ReadingListLink() {
  const count = useStore((s) => s.saved.length);
  return (
    <Button asChild variant="outline">
      <Link href="/saved">
        <Bookmark aria-hidden /> Reading list
        {count > 0 && <span className="rounded-full bg-white/8 px-1.5 font-mono text-xs tabular-nums">{count}</span>}
      </Link>
    </Button>
  );
}

/** The last sessions and papers you opened, so you do not have to remember where you saw them. */
function RecentlyViewed() {
  const recent = useStore((s) => s.recent);
  const clearRecent = useStore((s) => s.clearRecent);
  if (!recent.length) return null;
  return (
    <Section
      title="Recently viewed"
      id="recent"
      icon={<History aria-hidden />}
      aside={
        <Button variant="ghost" size="sm" onClick={clearRecent}>
          Clear
        </Button>
      }
    >
      <ul className="grid gap-2 sm:grid-cols-2">
        {recent.map((r) => {
          const paper = r.key.startsWith("i:");
          const Icon = paper ? FileText : CalendarDays;
          return (
            <li key={r.key}>
              <Link
                href={paper ? `/paper/${r.key.slice(2)}` : `/session/${r.key}`}
                className="glass flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-colors hover:bg-white/6"
              >
                <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="line-clamp-2">
                  <span className="sr-only">{paper ? "Paper: " : "Session: "}</span>
                  {r.title}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
