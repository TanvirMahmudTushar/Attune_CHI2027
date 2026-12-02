"use client";

import { useQueryClient } from "@tanstack/react-query";
import { BellDot, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiUrl } from "@/lib/api/client";
import { checkPlans, useMeta } from "@/lib/api/queries";
import type { Change } from "@/lib/api/types";
import { useOnline } from "@/lib/hooks";
import { useStore } from "@/lib/store";

/**
 * Follows the official programme live (Server-Sent Events, with a slow revision check as backup).
 * When it changes, Pace asks whether anything *in your plan* changed — sending only session ids
 * and times — and shows a quiet banner. No push notifications, no badges that cannot be cleared.
 */
export function LiveUpdates() {
  const online = useOnline();
  const qc = useQueryClient();
  const { data: meta } = useMeta();
  const calm = useStore((s) => s.settings.calm);
  const [changes, setChanges] = useState<Change[]>([]);

  const check = useCallback(async () => {
    try {
      const res = await checkPlans();
      if (res) {
        useStore.getState().setCheckedRevision(res.revision);
        if (res.changes.length) {
          setChanges(res.changes);
          useStore.getState().markAllStale();
        }
      }
    } catch {
      /* offline: try again on the next revision or reconnect */
    }
  }, []);

  // On start, on reconnect and whenever the revision moves: catch up on what changed.
  useEffect(() => {
    if (!online || !meta) return;
    // check() awaits the network before it sets any state, so this does not render in a cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (meta.revision !== useStore.getState().checkedRevision) void check();
  }, [online, meta, check]);

  useEffect(() => {
    if (!online) return;
    // Backup for networks or proxies that buffer event streams: re-read the revision every 2 min.
    const poll = window.setInterval(() => void qc.invalidateQueries({ queryKey: ["meta"] }), 120_000);
    let es: EventSource | undefined;
    if (typeof EventSource !== "undefined") {
      es = new EventSource(apiUrl("/v1/updates/stream"));
      es.addEventListener("revision", () => {
        void qc.invalidateQueries();
        void check();
      });
    }
    return () => {
      window.clearInterval(poll);
      es?.close();
    };
  }, [online, qc, check]);

  return (
    <AnimatePresence>
      {changes.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          className="glass mb-6 flex gap-3 rounded-2xl border-[oklch(0.84_0.15_75/30%)] p-4"
          role="status"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[oklch(0.84_0.15_75/14%)] text-amber">
            <BellDot aria-hidden className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{changes.length === 1 ? "1 change to your plan" : `${changes.length} changes to your plan`}</p>
            {calm ? (
              <p className="mt-1 text-sm text-muted-foreground">{changes[0]!.message}</p>
            ) : (
              <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
                {changes.slice(0, 4).map((c) => (
                  <li key={`${c.uid}-${c.kind}`}>{c.message}</li>
                ))}
              </ul>
            )}
            <Link href="/plan" onClick={() => setChanges([])} className="mt-3 inline-flex h-9 items-center rounded-lg bg-white px-3 text-sm font-medium text-black">
              Show my plan
            </Link>
          </div>
          <button
            type="button"
            className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-white/6 hover:text-foreground"
            aria-label="Dismiss changes"
            onClick={() => setChanges([])}
          >
            <X aria-hidden className="size-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
