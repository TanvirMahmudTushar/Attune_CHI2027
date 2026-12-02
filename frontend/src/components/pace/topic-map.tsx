"use client";

import { hierarchy, pack } from "d3-hierarchy";
import { motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Topic } from "@/lib/api/types";
import { topicHue } from "@/lib/format";
import { topicName } from "@/lib/labels";

/**
 * Topics as a constellation of glowing bubbles, sized by how many papers each has. Every bubble is
 * a real link with a full text name, and the same topics are always available as a plain list.
 */
export function TopicMap({ topics, followed }: { topics: Topic[]; followed: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const size = 640;
  const nodes = useMemo(() => {
    const root = hierarchy<{ children?: Topic[] } | Topic>({ children: topics }).sum((d) => ("size" in d ? d.size : 0));
    return pack<{ children?: Topic[] } | Topic>().size([size, size]).padding(5)(root).leaves();
  }, [topics]);

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[40rem]">
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 size-full overflow-visible" role="group" aria-label="Topic map">
        <defs>
          {nodes.map((n) => {
            const t = n.data as Topic;
            const h = topicHue(t.id);
            return (
              <radialGradient key={t.id} id={`tg-${t.id}`} cx="35%" cy="30%" r="75%">
                <stop offset="0%" stopColor={`oklch(0.82 0.15 ${h} / 0.55)`} />
                <stop offset="60%" stopColor={`oklch(0.55 0.15 ${h} / 0.22)`} />
                <stop offset="100%" stopColor={`oklch(0.35 0.1 ${h} / 0.12)`} />
              </radialGradient>
            );
          })}
        </defs>
        {nodes.map((n, i) => {
          const t = n.data as Topic;
          const h = topicHue(t.id);
          const on = followed.includes(t.id);
          const lit = hover === t.id;
          return (
            <Link key={t.id} href={`/explore/topic/${t.id}`} aria-label={`${topicName(t.label)}, ${t.size} papers${on ? ", in your interests" : ""}`} onMouseEnter={() => setHover(t.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(t.id)} onBlur={() => setHover(null)} className="outline-none">
              <motion.g initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, delay: i * 0.015, ease: [0.16, 1, 0.3, 1] }} style={{ transformOrigin: `${n.x}px ${n.y}px` }}>
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={n.r}
                  fill={`url(#tg-${t.id})`}
                  stroke={on || lit ? `oklch(0.85 0.14 ${h})` : `oklch(0.8 0.1 ${h} / 0.3)`}
                  strokeWidth={on || lit ? 2 : 1}
                  style={{ filter: lit ? `drop-shadow(0 0 18px oklch(0.75 0.17 ${h} / 0.8))` : on ? `drop-shadow(0 0 10px oklch(0.75 0.17 ${h} / 0.5))` : undefined, transition: "filter 200ms, stroke 200ms" }}
                />
              </motion.g>
            </Link>
          );
        })}
        <g aria-hidden style={{ pointerEvents: "none" }}>
          {nodes.map((n, i) => {
            const t = n.data as Topic;
            const words = topicName(t.label).split(", ");
            const fontSize = Math.max(9, Math.min(15, n.r / 4.2));
            if (n.r <= 24) return null;
            return (
              <motion.text
                key={t.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.6, delay: 0.2 + i * 0.015 }}
                x={n.x}
                y={n.y - ((Math.min(words.length, 2) - 1) * fontSize) / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="white"
                fontSize={fontSize}
                fontWeight={600}
              >
                {words.slice(0, n.r > 46 ? 2 : 1).map((w, k) => (
                  <tspan key={k} x={n.x} dy={k === 0 ? 0 : fontSize * 1.1}>
                    {w.length > n.r / 3.6 ? `${w.slice(0, Math.floor(n.r / 3.6))}…` : w}
                  </tspan>
                ))}
                {n.r > 38 && (
                  <tspan x={n.x} dy={fontSize * 1.25} fontSize={fontSize * 0.8} fontWeight={400} fill="oklch(1 0 0 / 0.65)">
                    {t.size}
                  </tspan>
                )}
              </motion.text>
            );
          })}
        </g>
      </svg>
      {hover !== null && (
        <p className="glass-strong pointer-events-none absolute bottom-2 left-1/2 max-w-[90%] -translate-x-1/2 rounded-full px-4 py-2 text-center text-sm" aria-hidden>
          {topicName(topics.find((t) => t.id === hover)?.label ?? "")}
        </p>
      )}
    </div>
  );
}
