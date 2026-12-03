// Mirrors backend/src/attune/api/schemas.py. Keep the two in step.

export type Format =
  | "keynote" | "papers" | "journal" | "case_study" | "altchi" | "invited_talk" | "late_breaking"
  | "posters" | "demos" | "video" | "workshop" | "course" | "panel" | "sig" | "meetup" | "mentoring"
  | "competition" | "awards" | "event" | "break" | "other";

export type Crowd = "calm" | "moderate" | "busy" | "unknown";
export type Status = "scheduled" | "cancelled" | "relocated" | "rescheduled";
export type Sensitivity = "low" | "normal" | "high";
export type EnergyLevel = "low" | "medium" | "high" | "custom";
export type WalkTier = "same_room" | "same_floor" | "other_floor" | "other_building" | "unknown";

export interface Floor { id: number; name: string; order: number; building: string; map_url: string | null }
export interface Room { id: number; name: string; capacity: number | null; floor: Floor | null }
export interface TopicRef { id: number; label: string }
export interface UnitRef {
  uid: string;
  title: string;
  day: string;
  start_ms: number;
  end_ms: number;
  time_label: string;
  room: string | null;
  status: Status;
}

export interface Unit {
  uid: string;
  kind: "session" | "event";
  title: string;
  format: Format;
  format_label: string;
  type_name: string;
  start: string;
  end: string;
  start_ms: number;
  end_ms: number;
  day: string;
  time_label: string;
  duration_min: number;
  room: Room | null;
  crowd: Crowd;
  status: Status;
  status_note: string | null;
  invitation_only: boolean;
  is_remote: boolean;
  item_count: number;
}

export interface Author { person_id: number; name: string; institution: string | null; country: string | null }

export interface Item {
  id: number;
  title: string;
  format: Format;
  format_label: string;
  type_name: string;
  authors_short: string;
  award: string | null;
  doi_url: string | null;
  video_url: string | null;
  topic: TopicRef | null;
  keyphrases: string[];
  sessions: UnitRef[];
}

export interface ItemDetail extends Item { abstract: string; authors: Author[] }
export interface UnitDetail extends Unit { description: string; chairs: string[]; items: Item[] }

export interface Conference {
  name: string;
  full_name: string;
  year: number;
  timezone: string;
  location: string;
  start: string;
  end: string;
  days: string[];
  accessibility_url: string | null;
  url: string | null;
}

export interface Meta {
  service: string;
  version: string;
  state: string;
  edition: string;
  revision: number | null;
  generated_at: string | null;
  source: string;
  built_at: string;
  conference: Conference;
  counts: Record<string, number>;
  now: string;
  simulated_now: boolean;
  privacy: string[];
  attribution: string;
}

export interface Day { date: string; label: string; sessions: number; items: number }
export interface Topic { id: number; label: string; terms: string[]; size: number; examples: Item[] }
export interface SearchResult { query: string; items: Item[]; sessions: Unit[] }

export interface Interests {
  item_ids: number[];
  topic_ids: number[];
  text: string | null;
  avoid_item_ids: number[];
}

export interface Recommendation { item: Item; score: number; why: string }
export interface RecommendResult { recommendations: Recommendation[]; ignored: string[] }
export interface WildcardResult { item: Item | null; why: string | null }

export interface EnergyIn {
  level: EnergyLevel;
  budget: number | null;
  crowds: Sensitivity;
  walking: Sensitivity;
  social: Sensitivity;
}

export interface PlanRequest {
  day: string;
  interests: Interests;
  energy: EnergyIn;
  keep_lunch_free: boolean;
  rest_every_minutes: number | null;
  pinned_uids: string[];
  excluded_uids: string[];
  include_wildcard: boolean;
  /** Re-plan only the rest of the day from a mid-day check-in. */
  checkin?: CheckinIn;
}

export interface CheckinIn {
  at_ms: number;
  energy_left: number;
  kept_uids: string[];
}

export interface EvaluateRequest {
  day: string;
  uids: string[];
  interests: Interests;
  energy: EnergyIn;
  rest_every_minutes: number | null;
  pinned_uids: string[];
}

export interface EnergyBreakdown { base: number; crowd: number; social: number; transition: number; total: number; after: number }
export interface Alternative { unit: Unit; energy: number; tags: string[] }

export interface TimelineEntry {
  kind: "session" | "rest";
  start: string;
  end: string;
  start_ms: number;
  end_ms: number;
  minutes: number;
  unit: Unit | null;
  why: string | null;
  pinned: boolean;
  energy: EnergyBreakdown | null;
  walk: WalkTier | null;
  walk_label: string | null;
  warnings: string[];
  alternatives: Alternative[];
  label: string | null;
}

export interface Plan {
  day: string;
  day_label: string;
  budget: number;
  energy_used: number;
  energy_left: number;
  summary: { sessions: number; floor_changes: number; scheduled_minutes: number; free_minutes: number };
  timeline: TimelineEntry[];
  wildcard: Recommendation | null;
  warnings: string[];
  unplaced: UnitRef[];
  personalised: boolean;
  revision: number | null;
}

export interface PlanStop { uid: string; start_ms: number; end_ms: number; room_id: number | null; title: string | null }
export interface Change { uid: string; kind: string; title: string; message: string }
export interface PlanCheck { revision: number | null; changes: Change[] }

export interface FormatGuide {
  format: Format;
  label: string;
  what: string;
  tip: string;
  energy_per_90min: number;
  social: boolean;
  standing: boolean;
}
export interface GuideSection { id: string; title: string; body: string[] }
export interface Guide { formats: FormatGuide[]; sections: GuideSection[]; accessibility_url: string | null; attribution: string }

export interface Now { now: string; happening_now: Unit[]; up_next: Unit[]; next_break: TimelineEntry | null }

export interface Person { person_id: number; name: string; institution: string | null; items: Item[]; why: string }

// ---- paper explainer -------------------------------------------------------------------------------

export interface ExplainerStatus {
  enabled: boolean;
  reason: string | null;
  model: string;
  max_mb: number;
  max_pages: number;
  ttl_minutes: number;
  stages: { id: string; label: string }[];
}

export interface ExplainerChapter { index: number; heading: string; start: number; end: number; narration: string }

export interface ExplainerJob {
  id: string;
  state: "queued" | "running" | "done" | "failed";
  stage: string;
  progress: number;
  message: string;
  error: string | null;
  title: string | null;
  duration: number | null;
  chapters: ExplainerChapter[];
  video_url: string | null;
  captions_url: string | null;
  expires_in_s: number | null;
}
