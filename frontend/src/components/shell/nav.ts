import { BookOpen, CalendarCheck, Compass, Radio, Sparkles, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  match: (path: string) => boolean;
}

/** Five fixed destinations that never move or change (predictable layout for everyone). */
export const NAV: NavItem[] = [
  { href: "/", label: "Now", icon: Radio, match: (p) => p === "/" },
  { href: "/plan", label: "My plan", icon: CalendarCheck, match: (p) => p.startsWith("/plan") || p.startsWith("/shared") },
  {
    href: "/explore",
    label: "Explore",
    icon: Compass,
    match: (p) =>
      p.startsWith("/explore") || p.startsWith("/explain") || p.startsWith("/session") || p.startsWith("/paper") || p.startsWith("/interests") || p.startsWith("/saved"),
  },
  { href: "/ask", label: "Ask Attune", icon: Sparkles, match: (p) => p.startsWith("/ask") },
  { href: "/guide", label: "Guide", icon: BookOpen, match: (p) => p.startsWith("/guide") },
];

// True once the person has moved between screens inside Attune (not on the first page load).
let navigated = false;
export const hasNavigated = () => navigated;
export const markNavigated = () => {
  navigated = true;
};
