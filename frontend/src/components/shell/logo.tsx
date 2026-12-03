import { useId } from "react";
import { Atti } from "@/components/atti/atti";
import { cn } from "@/lib/utils";

/**
 * The Attune mark: Atti's head on a dusk-blue tile, in 3D (the tile and Atti sit on two layers
 * and sway slowly). Atti talks while `talking` is set. Decorative.
 */
export function LogoMark({
  className,
  size = 32,
  still = false,
  talking = false,
}: {
  className?: string;
  size?: number;
  still?: boolean;
  talking?: boolean;
}) {
  // Unique ids per instance: a gradient inside a hidden copy (e.g. the desktop rail on a phone)
  // would otherwise be referenced and render nothing.
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const u = (name: string) => `url(#${id}-${name})`;
  return (
    <span className={cn("attune-mark", still && "attune-mark-still", className)} style={{ width: size, height: size, fontSize: size }} aria-hidden>
      <span className="attune-mark-body">
        <svg viewBox="0 0 64 64" focusable="false" data-layer="tile">
          <defs>
            <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0.4" y2="1">
              <stop offset="0" stopColor="#3d4196" />
              <stop offset="0.55" stopColor="#233470" />
              <stop offset="1" stopColor="#12505a" />
            </linearGradient>
            <radialGradient id={`${id}-aura`} cx="0.5" cy="0.5" r="0.5">
              <stop offset="0" stopColor="#7ff0ff" stopOpacity="0.38" />
              <stop offset="1" stopColor="#7ff0ff" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`${id}-sheen`} cx="0.25" cy="0.05" r="0.8">
              <stop offset="0" stopColor="white" stopOpacity="0.3" />
              <stop offset="0.6" stopColor="white" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="white" stopOpacity="0.5" />
              <stop offset="0.5" stopColor="white" stopOpacity="0.06" />
              <stop offset="1" stopColor="black" stopOpacity="0.4" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="16" fill={u("sky")} data-bleed />
          <rect width="64" height="64" rx="16" fill={u("sheen")} data-bleed />
          <circle cx="32" cy="32" r="28" fill={u("aura")} />
          <rect x="0.6" y="0.6" width="62.8" height="62.8" rx="15.4" fill="none" stroke={u("rim")} strokeWidth="1.2" data-rim />
        </svg>
        <Atti variant="head" size={Math.round(size * 0.92)} still={still} talking={talking} />
      </span>
    </span>
  );
}
