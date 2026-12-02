"use client";

import { Command as CommandIcon, Search, Settings, WifiOff } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { EnergyRing } from "@/components/pace/energy-ring";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useConferenceNow, useMeta } from "@/lib/api/queries";
import { useOnline } from "@/lib/hooks";
import { useStore } from "@/lib/store";
import { dayOf, formatDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { ClientOnly } from "./client-only";
import { LogoMark } from "./logo";
import { markNavigated, NAV } from "./nav";
import { openCommandMenu } from "./command-state";

/** Notes when the person moves between screens, so new pages can take keyboard focus. */
export function RouteWatcher() {
  return (
    <Suspense fallback={null}>
      <RouteWatcherInner />
    </Suspense>
  );
}
function RouteWatcherInner() {
  const path = usePathname();
  const first = useRef(path);
  useEffect(() => {
    if (path !== first.current) markNavigated();
  }, [path]);
  return null;
}

function PlanCountDot() {
  const days = useStore((s) => Object.values(s.plans).filter((d) => d.uids.length > 0).length);
  if (!days) return null;
  return (
    <span className="ml-auto rounded-full bg-white/8 px-1.5 py-0.5 font-mono text-[0.68rem] text-muted-foreground tabular-nums">
      {days}
      <span className="sr-only"> {days === 1 ? "day planned" : "days planned"}</span>
    </span>
  );
}

function SideLinks() {
  const path = usePathname();
  return (
    <ul className="space-y-1">
      {NAV.map((item) => {
        const current = item.match(path);
        const Icon = item.icon;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "relative flex h-11 items-center gap-3 rounded-xl px-3 text-[0.92rem] font-medium transition-colors",
                current ? "text-foreground" : "text-muted-foreground hover:bg-white/4 hover:text-foreground",
              )}
            >
              {current && (
                <motion.span
                  layoutId="side-active"
                  className="absolute inset-0 rounded-xl border border-white/10 bg-white/7 shadow-[inset_0_1px_0_oklch(1_0_0/8%)]"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                  aria-hidden
                />
              )}
              <Icon aria-hidden className={cn("relative size-[18px]", current && item.href === "/ask" && "text-violet")} strokeWidth={current ? 2.3 : 2} />
              <span className="relative">{item.label}</span>
              {item.href === "/plan" && (
                <span className="relative ml-auto">
                  <ClientOnly>
                    <PlanCountDot />
                  </ClientOnly>
                </span>
              )}
              {item.href === "/ask" && (
                <span className="relative ml-auto rounded-md bg-[oklch(0.72_0.19_292/15%)] px-1.5 py-0.5 text-[0.62rem] font-semibold tracking-wider text-[oklch(0.88_0.09_292)]">
                  AI
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function SideLinksFallback() {
  return (
    <ul className="space-y-1">
      {NAV.map((item) => {
        const Icon = item.icon;
        return (
          <li key={item.href}>
            <Link href={item.href} className="flex h-11 items-center gap-3 rounded-xl px-3 text-[0.92rem] font-medium text-muted-foreground">
              <Icon aria-hidden className="size-[18px]" />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function StatusPill({ className }: { className?: string }) {
  const online = useOnline();
  const { data: meta } = useMeta();
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {meta?.simulated_now && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0} className="inline-flex h-6 items-center gap-1.5 rounded-full border border-[oklch(0.84_0.15_75/30%)] bg-[oklch(0.84_0.15_75/10%)] px-2 text-[0.7rem] font-medium text-[oklch(0.9_0.11_80)]">
              Demo clock
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-60">The clock is set to a moment during {meta.conference.name}, so “now” has something to show.</TooltipContent>
        </Tooltip>
      )}
      <span
        className={cn(
          "inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-[0.7rem] font-medium",
          online ? "border-[oklch(0.86_0.15_165/25%)] bg-[oklch(0.86_0.15_165/8%)] text-[oklch(0.9_0.1_165)]" : "border-white/15 bg-white/5 text-muted-foreground",
        )}
      >
        {online ? (
          <span className="relative flex size-1.5" aria-hidden>
            <span className="absolute inline-flex size-full animate-pulse-soft rounded-full bg-mint" />
            <span className="relative inline-flex size-1.5 rounded-full bg-mint" />
          </span>
        ) : (
          <WifiOff aria-hidden className="size-3" />
        )}
        {online ? "Live" : "Offline · plan still works"}
      </span>
    </div>
  );
}

function TodayEnergy() {
  const { data: meta } = useMeta();
  const nowMs = useConferenceNow();
  const tz = meta?.conference.timezone ?? "UTC";
  const today = nowMs !== null && meta ? dayOf(nowMs, tz) : undefined;
  const day = today && meta?.conference.days.includes(today) ? today : undefined;
  const firstPlanned = useStore((s) => meta?.conference.days.find((d) => (s.plans[d]?.uids.length ?? 0) > 0));
  const shownDay = day ?? firstPlanned;
  const plan = useStore((s) => (shownDay ? s.plans[shownDay]?.plan : undefined));
  if (!shownDay || !plan) return null;
  return (
    <Link href={`/plan?day=${shownDay}`} className="glass group flex items-center gap-3 rounded-2xl p-3 transition-colors hover:bg-white/6">
      <EnergyRing used={plan.energy_used} budget={plan.budget} size={52} compact label={`Energy for ${formatDay(shownDay, "long")}`} />
      <div className="min-w-0 text-sm">
        <p className="font-medium">{day ? "Today" : formatDay(shownDay)}</p>
        <p className="text-xs text-muted-foreground">
          {plan.summary.sessions} {plan.summary.sessions === 1 ? "session" : "sessions"} planned
        </p>
      </div>
    </Link>
  );
}

function SearchButton({ compact }: { compact?: boolean }) {
  if (compact) {
    return (
      <button
        type="button"
        onClick={openCommandMenu}
        className="grid size-11 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-white/6 hover:text-foreground"
        aria-label="Search and commands"
      >
        <Search aria-hidden className="size-5" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={openCommandMenu}
      className="glass flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm text-muted-foreground transition-colors hover:bg-white/6 hover:text-foreground"
    >
      <Search aria-hidden className="size-4" />
      <span>Search or ask…</span>
      <KbdHint />
    </button>
  );
}

function KbdHint() {
  return (
    <span className="ml-auto flex items-center gap-0.5" aria-hidden>
      <Kbd className="bg-white/8 text-muted-foreground">
        <CommandIcon className="size-3" />
      </Kbd>
      <Kbd className="bg-white/8 text-muted-foreground">K</Kbd>
    </span>
  );
}

/** Desktop: a fixed glass rail with the five destinations, search, today's energy and status. */
function ConferenceLabel() {
  const { data: meta } = useMeta();
  if (!meta) return null;
  return (
    <p className="mb-2 text-xs leading-relaxed text-muted-foreground">
      <span className="font-medium text-foreground">{meta.conference.name}</span>
      <br />
      {meta.conference.location}
    </p>
  );
}

export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[17.5rem] p-3 lg:block" aria-label="Pace">
      <div className="glass flex h-full flex-col rounded-3xl p-4">
        <Link href="/" className="flex items-center gap-3 rounded-xl px-1 py-1">
          <LogoMark size={36} />
          <span className="leading-tight">
            <span className="block text-[1.05rem] font-semibold tracking-tight">Pace</span>
            <span className="block text-xs text-subtle">CHI at your pace</span>
            <span className="sr-only">, home</span>
          </span>
        </Link>

        <div className="mt-6">
          <SearchButton />
        </div>

        <nav aria-label="Main" className="mt-5">
          <Suspense fallback={<SideLinksFallback />}>
            <SideLinks />
          </Suspense>
        </nav>

        <div className="mt-auto space-y-3 pt-6">
          <ClientOnly>
            <TodayEnergy />
          </ClientOnly>
          <div className="rounded-2xl border border-white/6 p-3">
            <ClientOnly>
              <ConferenceLabel />
            </ClientOnly>
            <div className="flex items-center justify-between gap-2">
              <ClientOnly>
                <StatusPill />
              </ClientOnly>
              <Link
                href="/settings"
                className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-white/6 hover:text-foreground"
                aria-label="Settings"
              >
                <Settings aria-hidden className="size-[18px]" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}

/** Phone: brand, status, search and settings across the top. */
export function MobileTopBar() {
  return (
    <header className="sticky top-0 z-40 lg:hidden">
      <div className="flex h-16 items-center gap-2 border-b border-white/6 bg-black/60 px-4 backdrop-blur-xl">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg" aria-label="Pace, home">
          <LogoMark size={30} />
          <span className="font-semibold tracking-tight" aria-hidden>
            Pace
          </span>
        </Link>
        <ClientOnly>
          <StatusPill className="ml-1" />
        </ClientOnly>
        <div className="ml-auto flex items-center">
          <SearchButton compact />
          <Link
            href="/settings"
            className="grid size-11 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-white/6 hover:text-foreground"
            aria-label="Settings"
          >
            <Settings aria-hidden className="size-5" />
          </Link>
        </div>
      </div>
    </header>
  );
}

function DockLinks() {
  const path = usePathname();
  return (
    <ul className="grid grid-cols-5">
      {NAV.map((item) => {
        const current = item.match(path);
        const Icon = item.icon;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "relative flex h-14 flex-col items-center justify-center gap-1 rounded-2xl text-[0.68rem] font-medium transition-colors",
                current ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {current && (
                <motion.span
                  layoutId="dock-active"
                  className="absolute inset-1 rounded-xl bg-white/9"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                  aria-hidden
                />
              )}
              <Icon aria-hidden className={cn("relative size-5", current && item.href === "/ask" && "text-violet")} strokeWidth={current ? 2.3 : 2} />
              <span className="relative">{item.label === "Ask Pace" ? "Ask" : item.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Phone: a floating dock with the same five destinations, always in the same place. */
export function MobileDock() {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
      <div className="glass-strong mx-auto max-w-md rounded-3xl p-1">
        <Suspense fallback={<div className="h-14" />}>
          <DockLinks />
        </Suspense>
      </div>
    </nav>
  );
}

