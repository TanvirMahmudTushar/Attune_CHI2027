import {
  Award, BookOpen, Briefcase, CircleDot, Clapperboard, Coffee, FileText, GraduationCap, Hammer, Handshake, HeartHandshake,
  Megaphone, MessagesSquare, Mic, MonitorPlay, PartyPopper, Presentation, Sparkles, Trophy, Users, Zap, type LucideIcon,
} from "lucide-react";
import type { CSSProperties } from "react";
import type { Format } from "./api/types";

/**
 * One hue per session format, so a glance tells a poster from a keynote. Colour is never the only
 * cue: the format name and icon always sit next to it.
 */
export const FORMAT_HUE: Record<Format, number> = {
  keynote: 350,
  papers: 195,
  journal: 210,
  case_study: 182,
  altchi: 318,
  invited_talk: 24,
  late_breaking: 70,
  posters: 88,
  demos: 292,
  video: 252,
  workshop: 232,
  course: 214,
  panel: 36,
  sig: 152,
  meetup: 152,
  mentoring: 120,
  competition: 58,
  awards: 80,
  event: 270,
  break: 100,
  other: 240,
};

export const FORMAT_ICON: Record<Format, LucideIcon> = {
  keynote: Megaphone,
  papers: FileText,
  journal: BookOpen,
  case_study: Briefcase,
  altchi: Sparkles,
  invited_talk: Mic,
  late_breaking: Zap,
  posters: Presentation,
  demos: MonitorPlay,
  video: Clapperboard,
  workshop: Hammer,
  course: GraduationCap,
  panel: Users,
  sig: MessagesSquare,
  meetup: Handshake,
  mentoring: HeartHandshake,
  competition: Trophy,
  awards: Award,
  event: PartyPopper,
  break: Coffee,
  other: CircleDot,
};

/** Inline style that sets `--h` for elements styled with the hue utilities in globals.css. */
export const hueStyle = (h: number, extra?: CSSProperties): CSSProperties => ({ ...(extra ?? {}), ["--h" as string]: String(Math.round(h)) });

/** Topics have no inherent colour: spread them round the wheel by the golden angle. */
export const topicHue = (id: number) => Math.round((id * 137.508 + 170) % 360);

export function nameHue(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + (c.codePointAt(0) ?? 0)) >>> 0;
  return h % 360;
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const first = [...words[0]!][0] ?? "";
  const last = words.length > 1 ? ([...words[words.length - 1]!][0] ?? "") : "";
  return (first + last).toUpperCase();
}
