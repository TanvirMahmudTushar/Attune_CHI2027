"use client";

import { useSyncExternalStore } from "react";

/**
 * One polite live region for the whole app. Screen readers hear status changes ("Plan updated")
 * without focus moving. Messages are cleared and re-set so repeats are announced again.
 */
let message = "";
const listeners = new Set<() => void>();

export function announce(text: string) {
  message = "";
  listeners.forEach((l) => l());
  window.setTimeout(() => {
    message = text;
    listeners.forEach((l) => l());
  }, 120);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function Announcer() {
  const text = useSyncExternalStore(
    subscribe,
    () => message,
    () => "",
  );
  return (
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {text}
    </div>
  );
}
