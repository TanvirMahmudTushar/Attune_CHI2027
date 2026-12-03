"use client";

import { useRef, type ComponentPropsWithoutRef, type PointerEvent } from "react";
import { cn } from "@/lib/utils";

type Props = ComponentPropsWithoutRef<"div"> & { as?: "div" | "article" | "section" };

/**
 * A glass surface with a light that follows the pointer (and a lit edge). Pure decoration: it
 * never carries information, and Calm mode switches it off.
 */
export function Spotlight({ className, children, as = "div", ...props }: Props) {
  const ref = useRef<HTMLElement | null>(null);
  const frame = useRef(0);
  const point = useRef({ x: 0, y: 0 });
  // At most one style update per frame: pointer events can fire several times a frame.
  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === "touch") return;
    point.current = { x: e.clientX, y: e.clientY };
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${point.current.x - r.left}px`);
      el.style.setProperty("--my", `${point.current.y - r.top}px`);
      el.style.setProperty("--spot", "1");
    });
  };
  const onLeave = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    ref.current?.style.setProperty("--spot", "0");
  };
  const Tag = as as "div";
  return (
    <Tag
      ref={(el: HTMLDivElement | null) => {
        ref.current = el;
      }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className={cn("glass spotlight rounded-2xl", className)}
      {...props}
    >
      {children}
    </Tag>
  );
}
