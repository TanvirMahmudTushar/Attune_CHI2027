"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError } from "@/lib/api/client";
import { Announcer } from "@/lib/announce";
import { useLessMotion } from "@/lib/hooks";
import { useStore } from "@/lib/store";
import { applyTheme, CONTRAST_QUERY, resolveContrast } from "@/lib/theme";
// Registers the install-prompt listener early; the browser fires it only once.
import "@/lib/device";

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Use what we have when offline; the service worker also keeps the last answers.
        networkMode: "offlineFirst",
        refetchOnWindowFocus: false,
        retry: (count, err) => !(err instanceof ApiError && (err.status === 404 || err.status === 422)) && count < 2,
      },
    },
  });
}

/** Mirrors comfort settings onto <html> so CSS can adapt everything (also set before paint). */
function ApplySettings() {
  const settings = useStore((s) => s.settings);
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.motion = settings.motion;
    el.dataset.calm = String(settings.calm);
    el.dataset.font = settings.font;
    el.style.setProperty("--text-scale", String(settings.textSize / 100));
  }, [settings]);

  const contrast = settings.contrast;
  useEffect(() => {
    const apply = () => (document.documentElement.dataset.contrast = resolveContrast(contrast));
    apply();
    if (contrast !== "system") return;
    const mq = window.matchMedia(CONTRAST_QUERY);
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [contrast]);

  // "Like my device" follows the OS live, e.g. when it switches to light in the morning.
  const theme = settings.theme;
  useEffect(() => {
    applyTheme(theme);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => applyTheme(theme);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);
  return null;
}

function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* offline support is a bonus; the app works without it */
    });
  }, []);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient);
  const lessMotion = useLessMotion();
  return (
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion={lessMotion ? "always" : "user"}>
        <TooltipProvider delayDuration={250}>
          <ApplySettings />
          <ServiceWorker />
          {children}
          <Toaster position="bottom-center" offset={{ bottom: 104 }} mobileOffset={{ bottom: 104 }} />
          <Announcer />
        </TooltipProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
}
