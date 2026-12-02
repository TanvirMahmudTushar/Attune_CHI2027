import type { Theme } from "./store";

/** Browser chrome colour per theme (address bar, task switcher). Keep in step with globals.css. */
export const THEME_COLOR = { dark: "#000000", light: "#f6f6f9" } as const;

export function resolveTheme(theme: Theme): "dark" | "light" {
  if (theme !== "system") return theme;
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/** Puts the resolved theme on <html>: data-theme for CSS, the .dark class for shadcn, the colour scheme for form controls. */
export function applyTheme(theme: Theme) {
  const mode = resolveTheme(theme);
  const el = document.documentElement;
  el.dataset.theme = mode;
  el.classList.toggle("dark", mode === "dark");
  el.style.colorScheme = mode;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", THEME_COLOR[mode]));
}
