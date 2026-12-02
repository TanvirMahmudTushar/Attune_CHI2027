"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { evaluateDay } from "@/lib/api/queries";
import { useOnline } from "@/lib/hooks";
import { useStore } from "@/lib/store";

/**
 * Keeps each day's energy accounting in step with the plan. Edits are instant and local; the
 * server's numbers follow (debounced). Offline, plans stay "stale" and update when back online.
 */
export function PlanSync() {
  const online = useOnline();
  const plans = useStore((s) => s.plans);
  const inFlight = useRef(new Set<string>());
  // Bumped after a failed attempt (server busy, flaky network) so stale days are tried again.
  const [retry, setRetry] = useState(0);

  // Interests or energy settings changed: every plan's numbers and reasons need refreshing.
  useEffect(() => {
    let timer: number | undefined;
    const unsub = useStore.subscribe((s, prev) => {
      if (s.energy !== prev.energy || s.seeds !== prev.seeds || s.topicIds !== prev.topicIds || s.text !== prev.text || s.avoid !== prev.avoid) {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => useStore.getState().markAllStale(), 1200);
      }
    });
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!online) return;
    const stale = Object.entries(plans).filter(([day, d]) => d.stale && !inFlight.current.has(day));
    if (!stale.length) return;
    const timer = window.setTimeout(() => {
      for (const [day, d] of stale) {
        if (!d.uids.length) {
          useStore.setState((s) => ({ plans: { ...s.plans, [day]: { ...d, plan: null, stale: false } } }));
          continue;
        }
        inFlight.current.add(day);
        evaluateDay(day)
          .catch((err: unknown) => {
            // A day that no longer exists (new edition) or bad data: stop retrying it.
            if (err instanceof ApiError && err.status === 422) {
              useStore.setState((s) => ({ plans: { ...s.plans, [day]: { ...d, stale: false } } }));
            } else {
              window.setTimeout(() => setRetry((n) => n + 1), 15_000);
            }
          })
          .finally(() => inFlight.current.delete(day));
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [plans, online, retry]);

  return null;
}
