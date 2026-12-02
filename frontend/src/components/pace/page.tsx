"use client";

import { ArrowLeft } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { hasNavigated } from "@/components/shell/nav";
import { cn } from "@/lib/utils";

/**
 * The top of every screen. Sets the document title and, after client-side navigation, moves focus
 * to the heading so screen-reader and keyboard users land at the start of the new content.
 */
export function PageHeader({
  title,
  heading,
  eyebrow,
  lead,
  actions,
  back,
  className,
  headingHidden,
}: {
  title: string;
  heading?: ReactNode;
  eyebrow?: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
  className?: string;
  headingHidden?: boolean;
}) {
  const h1 = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${title} · Pace`;
  }, [title]);

  useEffect(() => {
    if (!hasNavigated()) return;
    h1.current?.focus({ preventScroll: true });
  }, []);

  return (
    <header className={cn("mb-8", className)}>
      {back && <div className="mb-5">{back}</div>}
      <div className={cn("flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between", headingHidden && "sr-only")}>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} className="min-w-0">
          {eyebrow && <div className="mb-3 text-xs font-medium tracking-[0.18em] text-subtle uppercase">{eyebrow}</div>}
          <h1 ref={h1} tabIndex={-1} className="text-3xl font-semibold tracking-tight text-balance outline-none sm:text-[2.6rem] sm:leading-[1.08]">
            {heading ?? title}
          </h1>
          {lead && <p className="mt-3 max-w-2xl text-[0.98rem] leading-relaxed text-muted-foreground">{lead}</p>}
        </motion.div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}

/** A serif italic accent inside a heading ("Plan CHI at *your pace*"). */
export function Accent({ children }: { children: ReactNode }) {
  return <em className="font-serif font-normal italic tracking-normal text-aurora pr-[0.06em]">{children}</em>;
}

export function Section({
  title,
  id,
  children,
  aside,
  level = 2,
  icon,
  count,
  className,
  description,
}: {
  title: ReactNode;
  id?: string;
  children: ReactNode;
  aside?: ReactNode;
  level?: 2 | 3;
  icon?: ReactNode;
  count?: number;
  className?: string;
  description?: ReactNode;
}) {
  const H = level === 2 ? "h2" : "h3";
  const headingId = id ? `${id}-h` : undefined;
  return (
    <section className={cn("mt-12 first:mt-0", className)} aria-labelledby={headingId}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <H id={headingId} className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            {icon && <span className="grid size-7 place-items-center rounded-lg bg-white/6 text-muted-foreground [&_svg]:size-4">{icon}</span>}
            {title}
            {count !== undefined && (
              <span className="rounded-full bg-white/7 px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground tabular-nums">
                {count.toLocaleString("en-GB")}
              </span>
            )}
          </H>
          {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Goes back within Pace if you came from somewhere in the app; otherwise to a sensible parent. */
export function BackButton({ fallback, label = "Back" }: { fallback: string; label?: string }) {
  const router = useRouter();
  const cls =
    "group inline-flex h-9 items-center gap-2 rounded-full pr-3 pl-1 text-sm text-muted-foreground transition-colors hover:text-foreground";
  const icon = (
    <span className="grid size-7 place-items-center rounded-full bg-white/6 transition-colors group-hover:bg-white/12">
      <ArrowLeft aria-hidden className="size-4" />
    </span>
  );
  if (hasNavigated()) {
    return (
      <button type="button" className={cls} onClick={() => router.back()}>
        {icon}
        {label}
      </button>
    );
  }
  return (
    <Link className={cls} href={fallback}>
      {icon}
      {label}
    </Link>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      className="group inline-flex h-9 items-center gap-2 rounded-full pr-3 pl-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      href={href}
    >
      <span className="grid size-7 place-items-center rounded-full bg-white/6 transition-colors group-hover:bg-white/12">
        <ArrowLeft aria-hidden className="size-4" />
      </span>
      {children}
    </Link>
  );
}
