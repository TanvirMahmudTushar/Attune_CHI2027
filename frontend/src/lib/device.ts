"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * Keeping data on the device for weeks: Safari may clear site data after 7 days without a visit
 * unless the app is on the Home Screen, and any browser may evict it when space runs low.
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Chromium fires this once, early; keep it for when the person asks to install.
let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // no mini-infobar: installing is offered only where the person looks for it
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return installed || window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Whether the browser offers an install prompt now, and a function to show it. */
export function useInstall() {
  const canInstall = useSyncExternalStore(subscribe, () => deferred !== null, () => false);
  const standalone = useSyncExternalStore(subscribe, isStandalone, () => false);
  const install = async (): Promise<boolean> => {
    if (!deferred) return false;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    emit();
    return outcome === "accepted";
  };
  return { canInstall, standalone, install };
}

export type PersistState = "unsupported" | "persisted" | "best-effort";

/** Whether this site's storage is protected from automatic clearing. */
export function usePersistence() {
  const supported = typeof navigator !== "undefined" && !!navigator.storage?.persisted;
  const [state, setState] = useState<PersistState | null>(supported ? null : "unsupported");
  useEffect(() => {
    let alive = true;
    if (!supported) return;
    void navigator.storage.persisted().then((p) => alive && setState(p ? "persisted" : "best-effort"));
    return () => {
      alive = false;
    };
  }, [supported]);
  const request = async (): Promise<boolean> => {
    if (!navigator.storage?.persist) return false;
    const ok = await navigator.storage.persist();
    setState(ok ? "persisted" : "best-effort");
    return ok;
  };
  return { state, request };
}
