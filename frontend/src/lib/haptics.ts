import { useStore } from "./store";

/**
 * A short, light tap to confirm an action on phones that support it. Never in Calm mode or with
 * reduced motion, and never as the only feedback: every action also shows and announces a message.
 */
export function tap(pattern: number | number[] = 12) {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  const { calm, motion } = useStore.getState().settings;
  if (calm || motion === "reduce" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* blocked by the browser (e.g. no user gesture yet) */
  }
}
