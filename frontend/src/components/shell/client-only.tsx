"use client";

import { Suspense, use, type ReactNode } from "react";
import { browser } from "react-dom";

function BrowserGate({ children }: { children: ReactNode }) {
  // Everything personal in Attune lives in this browser's storage, so these views render only here.
  // During prerendering this suspends and the fallback becomes the initial HTML.
  use(browser("Attune reads your plan and settings from this device's storage."));
  return <>{children}</>;
}

/** Renders `children` only in the browser; shows `fallback` in server HTML and while loading. */
export function ClientOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <BrowserGate>{children}</BrowserGate>
    </Suspense>
  );
}
