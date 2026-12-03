"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

/** A screen failed to draw. Say so plainly, keep the person's data safe, offer a way on. */
export default function ScreenError({ error, retry }: { error: unknown; retry: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    console.error("Attune could not show this screen", error);
    heading.current?.focus();
  }, [error]);

  return (
    <div role="alert" className="glass mx-auto mt-10 max-w-lg rounded-3xl px-6 py-14 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white/6">
        <TriangleAlert aria-hidden className="size-6 text-amber" />
      </span>
      <h1 ref={heading} tabIndex={-1} className="mt-5 text-2xl font-semibold tracking-tight outline-none">
        Attune could not show this screen
      </h1>
      <p className="mt-2 text-muted-foreground">Something went wrong on our side. Your plan, notes and settings are safe on this device.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button onClick={() => retry()}>
          <RefreshCw aria-hidden /> Try again
        </Button>
        <Button asChild variant="outline">
          <Link href="/">Go to Now</Link>
        </Button>
      </div>
    </div>
  );
}
