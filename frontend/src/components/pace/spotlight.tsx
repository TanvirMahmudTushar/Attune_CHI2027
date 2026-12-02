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
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el || e.pointerType === "touch") return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
    el.style.setProperty("--spot", "1");
  };
  const onLeave = () => ref.current?.style.setProperty("--spot", "0");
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
