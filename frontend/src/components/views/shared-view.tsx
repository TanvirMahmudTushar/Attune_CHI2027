"use client";

import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { UnitCard } from "@/components/attune/cards";
import { EnergyRing } from "@/components/attune/energy-ring";
import { PageHeader } from "@/components/attune/page";
import { Spotlight } from "@/components/attune/spotlight";
import { ErrorState, Loading } from "@/components/attune/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { useMeta } from "@/lib/api/queries";
import type { Plan } from "@/lib/api/types";
import { announce } from "@/lib/announce";
import { plural } from "@/lib/labels";
import { decodeShare } from "@/lib/share";
import { energyIn, interestsOf, useStore } from "@/lib/store";
import { formatDay } from "@/lib/time";

export function SharedView() {
  const shared = useMemo(() => decodeShare(window.location.hash), []);
  const router = useRouter();
  const { data: meta } = useMeta();
  const mine = useStore((s) => (shared ? s.plans[shared.day] : undefined));

  const validDay = !!shared && !!meta && meta.conference.days.includes(shared.day);
  const preview = useQuery({
    queryKey: ["shared", shared?.day, shared?.uids.join(",")],
    enabled: validDay,
    // Accounted with *your* energy settings: the same plan can be fine for one person and too much for another.
    queryFn: ({ signal }) => {
      const s = useStore.getState();
      return api.post<Plan>(
        "/v1/plan/evaluate",
        { day: shared!.day, uids: shared!.uids, interests: interestsOf(s), energy: energyIn(s.energy), rest_every_minutes: s.energy.restEveryMinutes, pinned_uids: [] },
        signal,
      );
    },
  });

  const save = (mode: "replace" | "merge") => {
    if (!shared) return;
    const before = useStore.getState().plans[shared.day];
    const uids = mode === "merge" && before ? [...new Set([...before.uids, ...shared.uids])] : shared.uids;
    useStore.setState((s) => ({
      plans: { ...s.plans, [shared.day]: { uids, pinned: uids, excluded: [], plan: null, wildcard: null, stale: true, savedAt: Date.now() } },
    }));
    announce(`Saved to your ${formatDay(shared.day, "long")} plan.`);
    router.push(`/plan?day=${shared.day}`);
  };

  if (!shared) {
    return <PageHeader title="Shared plan" lead="This link does not contain a plan Attune can read. Ask the person to share it again." />;
  }

  const sessions = preview.data?.timeline.filter((e) => e.kind === "session" && e.unit) ?? [];

  return (
    <>
      <PageHeader
        title="Shared plan"
        eyebrow="Shared with you"
        heading={`A plan for ${formatDay(shared.day, "long")}`}
        lead="Someone shared these sessions with you. The plan was inside the link; no one else has seen it."
      />
      {meta && !validDay && <p className="text-[color:var(--fg-amber)]">This plan is for a day that is not in the current programme.</p>}
      {preview.isPending && validDay && <Loading label="Loading the shared plan" />}
      {preview.isError && <ErrorState error={preview.error} onRetry={() => void preview.refetch()} />}
      {preview.data && (
        <>
          <Spotlight className="flex items-center gap-5 p-5" aria-label="With your energy settings">
            <EnergyRing used={preview.data.energy_used} budget={preview.data.budget} size={110} label="With your energy settings" />
            <p className="text-muted-foreground">How tiring this plan would be with your own energy settings.</p>
          </Spotlight>
          <ul className="mt-6 grid gap-3">
            {sessions.map((e) => (
              <li key={e.unit!.uid}>
                <UnitCard unit={e.unit!} />
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap items-center gap-2">
            {mine?.uids.length ? (
              <>
                <Button onClick={() => save("merge")}>
                  <Check aria-hidden /> Add these to my plan
                </Button>
                <Button variant="outline" onClick={() => save("replace")}>
                  Replace my plan for this day
                </Button>
                <p className="w-full text-xs text-subtle">You already have {plural(mine.uids.length, "session")} planned for this day.</p>
              </>
            ) : (
              <Button onClick={() => save("replace")}>
                <Check aria-hidden /> Save as my plan
              </Button>
            )}
          </div>
        </>
      )}
    </>
  );
}
