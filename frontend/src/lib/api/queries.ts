"use client";

import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { energyIn, interestsOf, META_KEY, useInterestsPayload, useStore } from "../store";
import { api, ApiError, qs } from "./client";
import type {
  Day, EvaluateRequest, ExplainerJob, ExplainerStatus, Guide, ItemDetail, Meta, Now, Person, Plan, PlanCheck, PlanRequest, PlanStop,
  Recommendation, RecommendResult, SearchResult, Topic, UnitDetail, WildcardResult,
} from "./types";

const HOUR = 60 * 60_000;

// Conference facts (time zone, days) are needed to show a saved plan at all, so the last answer is
// kept on the device: plans render instantly on start-up and still render offline. Not personal data.
function cachedMeta(): { data: Meta; at: number } | undefined {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return undefined;
    const v = JSON.parse(raw) as { data?: Meta; at?: number };
    return v.data?.conference?.timezone && typeof v.at === "number" ? { data: v.data, at: v.at } : undefined;
  } catch {
    return undefined;
  }
}

export const useMeta = () =>
  useQuery({
    queryKey: ["meta"],
    queryFn: async ({ signal }) => {
      const meta = await api.get<Meta>("/v1/meta", signal);
      try {
        localStorage.setItem(META_KEY, JSON.stringify({ data: meta, at: Date.now() }));
      } catch {
        /* storage full or blocked: fine, we just refetch next time */
      }
      return meta;
    },
    initialData: () => cachedMeta()?.data,
    // Keeps the demo-clock offset right: the cached "now" is paired with when it was fetched.
    initialDataUpdatedAt: () => cachedMeta()?.at,
    staleTime: 5 * 60_000,
  });

export const useDays = () =>
  useQuery({ queryKey: ["days"], queryFn: ({ signal }) => api.get<Day[]>("/v1/days", signal), staleTime: HOUR });

export const useGuide = () =>
  useQuery({ queryKey: ["guide"], queryFn: ({ signal }) => api.get<Guide>("/v1/guide", signal), staleTime: HOUR });

export const useTopics = () =>
  useQuery({ queryKey: ["topics"], queryFn: ({ signal }) => api.get<Topic[]>("/v1/topics?examples=0", signal), staleTime: HOUR });

export const useTopic = (id: number) =>
  useQuery({
    queryKey: ["topic", id],
    queryFn: ({ signal }) => api.get<Topic>(`/v1/topics/${id}?limit=200`, signal),
    staleTime: HOUR,
    enabled: Number.isInteger(id) && id >= 0,
  });

export const fetchUnit = (uid: string, signal?: AbortSignal) => api.get<UnitDetail>(`/v1/units/${encodeURIComponent(uid)}`, signal);

export const useUnit = (uid: string) =>
  useQuery({ queryKey: ["unit", uid], queryFn: ({ signal }) => fetchUnit(uid, signal), staleTime: 5 * 60_000, enabled: !!uid });

export const useItem = (id: number) =>
  useQuery({
    queryKey: ["item", id],
    queryFn: ({ signal }) => api.get<ItemDetail>(`/v1/items/${id}`, signal),
    staleTime: 5 * 60_000,
    enabled: Number.isInteger(id),
  });

export const useSimilar = (id: number) =>
  useQuery({
    queryKey: ["similar", id],
    queryFn: ({ signal }) => api.get<Recommendation[]>(`/v1/items/${id}/similar?limit=6`, signal),
    staleTime: HOUR,
    enabled: Number.isInteger(id),
  });

export const useSearch = (q: string, day?: string, format?: string) =>
  useQuery({
    queryKey: ["search", q, day ?? "", format ?? ""],
    queryFn: ({ signal }) => api.get<SearchResult>(`/v1/search${qs({ q, day, format, limit: 30 })}`, signal),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 10 * 60_000,
  });

export const useNow = () =>
  useQuery({
    queryKey: ["now"],
    queryFn: ({ signal }) => api.get<Now>("/v1/now?limit=30", signal),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

/** Recommendations from what you told Attune. Interests travel with this request only. */
export function useRecommendations(limit = 12, day?: string) {
  const interests = useInterestsPayload();
  const key = JSON.stringify(interests);
  const has = interests.item_ids.length + interests.topic_ids.length > 0 || !!interests.text;
  return useQuery({
    queryKey: ["recs", key, limit, day ?? ""],
    queryFn: ({ signal }) =>
      api.post<RecommendResult>("/v1/recommendations", { interests, limit, diversity: 0.35, days: day ? [day] : null }, signal),
    enabled: has,
    staleTime: 10 * 60_000,
    placeholderData: keepPreviousData,
  });
}

export function usePeople(limit = 6) {
  const interests = useInterestsPayload();
  const has = interests.item_ids.length + interests.topic_ids.length > 0 || !!interests.text;
  return useQuery({
    queryKey: ["people", JSON.stringify(interests), limit],
    queryFn: ({ signal }) => api.post<Person[]>("/v1/people", { interests, limit }, signal),
    enabled: has,
    staleTime: 10 * 60_000,
  });
}

export function useWildcard(day: string | undefined, skip: number, exclude: number[]) {
  const interests = useInterestsPayload();
  return useQuery({
    queryKey: ["wildcard", JSON.stringify(interests), day ?? "", skip, exclude.join(",")],
    queryFn: ({ signal }) =>
      api.post<WildcardResult>("/v1/wildcard", { interests, day: day ?? null, skip, exclude_item_ids: exclude }, signal),
    enabled: interests.item_ids.length + interests.topic_ids.length > 0 || !!interests.text,
    staleTime: 10 * 60_000,
  });
}

// ---- planning ------------------------------------------------------------------------------------

export function planRequest(day: string): PlanRequest {
  const s = useStore.getState();
  const d = s.plans[day];
  return {
    day,
    interests: interestsOf(s),
    energy: energyIn(s.energy),
    keep_lunch_free: s.energy.keepLunchFree,
    rest_every_minutes: s.energy.restEveryMinutes,
    pinned_uids: d?.pinned ?? [],
    excluded_uids: d?.excluded ?? [],
    include_wildcard: !s.settings.hideWildcard,
  };
}

export function evaluateRequest(day: string): EvaluateRequest | null {
  const s = useStore.getState();
  const d = s.plans[day];
  if (!d) return null;
  return {
    day,
    uids: d.uids,
    interests: interestsOf(s),
    energy: energyIn(s.energy),
    rest_every_minutes: s.energy.restEveryMinutes,
    pinned_uids: d.pinned,
  };
}

export const useBuildPlan = () =>
  useMutation({
    mutationFn: (day: string) => api.post<Plan>("/v1/plan", planRequest(day)),
    onSuccess: (plan) => useStore.getState().acceptPlan(plan),
  });

/** "How much energy do you have left?" — keeps what has started, re-plans what is still ahead. */
export const useCheckin = () =>
  useMutation({
    mutationFn: ({ day, atMs, energyLeft }: { day: string; atMs: number; energyLeft: number }) =>
      api.post<Plan>("/v1/plan", {
        ...planRequest(day),
        include_wildcard: false,
        checkin: { at_ms: Math.round(atMs), energy_left: energyLeft, kept_uids: useStore.getState().plans[day]?.uids ?? [] },
      }),
    // Keep today's "something different" suggestion: a check-in changes energy, not taste.
    onSuccess: (plan) => useStore.getState().acceptPlan({ ...plan, wildcard: useStore.getState().plans[plan.day]?.wildcard ?? null }),
  });

export async function evaluateDay(day: string): Promise<Plan | null> {
  const body = evaluateRequest(day);
  if (!body) return null;
  const plan = await api.post<Plan>("/v1/plan/evaluate", body);
  useStore.getState().storeEvaluation(day, body.uids, plan);
  return plan;
}

export async function checkPlans(): Promise<PlanCheck | null> {
  const { plans } = useStore.getState();
  const stops: PlanStop[] = [];
  for (const d of Object.values(plans)) {
    for (const e of d.plan?.timeline ?? []) {
      if (e.unit && d.uids.includes(e.unit.uid)) {
        stops.push({ uid: e.unit.uid, start_ms: e.unit.start_ms, end_ms: e.unit.end_ms, room_id: e.unit.room?.id ?? null, title: e.unit.title });
      }
    }
  }
  if (!stops.length) return null;
  return api.post<PlanCheck>("/v1/plan/check", { stops: stops.slice(0, 100) });
}

// ---- assistant -------------------------------------------------------------------------------------

export interface AssistantStatus {
  enabled: boolean;
  model: string;
  provider: string;
}

export const useAssistantStatus = () =>
  useQuery({
    queryKey: ["assistant-status"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/assistant", { signal, cache: "no-store" });
      if (!res.ok) throw new Error("Assistant status unavailable");
      return (await res.json()) as AssistantStatus;
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

// ---- conference clock -----------------------------------------------------------------------------

/**
 * "Now" in conference terms. Follows the server's clock (which can be set to a past CHI for
 * demos), ticking locally between fetches. Re-renders every `everyMs` (30 s by default).
 */
export function useConferenceNow(everyMs = 30_000): number | null {
  const { data, dataUpdatedAt } = useMeta();
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  if (!data) return null;
  const offset = Date.parse(data.now) - dataUpdatedAt;
  return tick + offset;
}

// ---- paper explainer --------------------------------------------------------------------------------

export const useExplainerStatus = () =>
  useQuery({
    queryKey: ["explainer-status"],
    queryFn: ({ signal }) => api.get<ExplainerStatus>("/v1/explainer", signal),
    staleTime: 5 * 60_000,
    retry: 1,
  });

/** Follows a video being made: every 2 s while it is in progress, then not at all. */
export const useExplainerJob = (id: string | null) =>
  useQuery({
    queryKey: ["explainer-job", id],
    queryFn: ({ signal }) => api.get<ExplainerJob>(`/v1/explainer/${encodeURIComponent(id!)}`, signal),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data && (q.state.data.state === "done" || q.state.data.state === "failed") ? false : 2000),
    refetchIntervalInBackground: true,
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 3,
  });
