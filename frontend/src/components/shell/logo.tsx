import { useId } from "react";
import { cn } from "@/lib/utils";

/** The Attune mark: a path with three resting points, lit by the aurora. Decorative. */
export function LogoMark({ className, size = 32 }: { className?: string; size?: number }) {
  // Unique ids per instance: a gradient inside a hidden copy (e.g. the desktop rail on a phone)
  // would otherwise be referenced and render nothing.
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={cn("shrink-0", className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="oklch(0.62 0.2 292)" />
          <stop offset="0.55" stopColor="oklch(0.6 0.15 250)" />
          <stop offset="1" stopColor="oklch(0.72 0.14 175)" />
        </linearGradient>
        <radialGradient id={`${id}-shine`} cx="0.3" cy="0.15" r="0.9">
          <stop offset="0" stopColor="white" stopOpacity="0.45" />
          <stop offset="0.6" stopColor="white" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id}-bg)`} />
      <rect width="32" height="32" rx="9" fill={`url(#${id}-shine)`} />
      <path d="M7 22c4 0 4-10 9-10s5 6 9 6" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="7" cy="22" r="2.3" fill="white" />
      <circle cx="16" cy="12" r="2.3" fill="white" />
      <circle cx="25" cy="18" r="2.3" fill="white" />
    </svg>
  );
}
