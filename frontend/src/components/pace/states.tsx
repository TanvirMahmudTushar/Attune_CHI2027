"use client";

import { CircleAlert, RefreshCw, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils";

/** Card-shaped placeholders while content loads. */
export function Loading({ label = "Loading", lines = 3, className }: { label?: string; lines?: number; className?: string }) {
  return (
    <div className={cn("space-y-3", className)} role="status" aria-live="polite">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="glass rounded-2xl p-5" aria-hidden style={{ opacity: 1 - i * 0.18 }}>
          <Skeleton className="h-3 w-24 bg-white/7" />
          <Skeleton className="mt-3 h-4 w-4/5 bg-white/8" />
          <Skeleton className="mt-2 h-3 w-2/5 bg-white/6" />
        </div>
      ))}
    </div>
  );
}

/** Server-rendered placeholder for a whole screen while the browser-only view loads. */
export function PageSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-3 w-28 bg-white/6" />
      <Skeleton className="mt-4 h-10 w-2/3 max-w-md bg-white/8" />
      <Skeleton className="mt-4 h-4 w-full max-w-xl bg-white/5" />
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="glass h-36 rounded-2xl" aria-hidden />
        ))}
      </div>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const offline = error instanceof ApiError && error.offline;
  const notFound = error instanceof ApiError && error.status === 404;
  return (
    <div className="glass flex gap-4 rounded-2xl border-[oklch(0.72_0.19_22/25%)] p-5" role="alert">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[oklch(0.72_0.19_22/14%)] text-[oklch(0.85_0.11_22)]">
        {offline ? <WifiOff aria-hidden className="size-5" /> : <CircleAlert aria-hidden className="size-5" />}
      </span>
      <div className="min-w-0">
        <p className="font-semibold">{offline ? "You are offline" : notFound ? "Not found" : "Something went wrong"}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {offline
            ? "This needs a connection the first time. Your saved plan and settings still work."
            : error instanceof ApiError && error.detail
              ? error.detail
              : "Please try again."}
        </p>
        {onRetry && !notFound && (
          <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
            <RefreshCw aria-hidden /> Try again
          </Button>
        )}
      </div>
    </div>
  );
}

export function Empty({ title, children, icon, className }: { title: string; children?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div className={cn("glass flex flex-col items-center rounded-3xl px-6 py-12 text-center", className)}>
      {icon && <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-white/6 text-muted-foreground [&_svg]:size-6">{icon}</div>}
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="mt-2 max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}
