"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { useStore } from "@/lib/store";
import { useCommandMenuOpen } from "./command-state";

let open = false;
const listeners = new Set<() => void>();
export function setShortcutsOpen(next: boolean) {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const useShortcutsOpen = () => useSyncExternalStore(subscribe, () => open, () => false);

/** "g" then a letter jumps to a screen, like many web apps. */
export const GO_KEYS: Record<string, { href: string; label: string }> = {
  n: { href: "/", label: "Now" },
  p: { href: "/plan", label: "My plan" },
  e: { href: "/explore", label: "Explore" },
  a: { href: "/ask", label: "Ask Attune" },
  g: { href: "/guide", label: "Guide" },
  r: { href: "/saved", label: "Reading list" },
  s: { href: "/settings", label: "Settings" },
};

function isTyping(el: EventTarget | null) {
  const t = el as HTMLElement | null;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

/**
 * Keyboard shortcuts and their help ("?"). Single-key shortcuts can be turned off in Settings,
 * because speech input can trigger them by accident (WCAG 2.1.4 Character Key Shortcuts).
 */
export function Shortcuts() {
  const router = useRouter();
  const enabled = useStore((s) => s.settings.keyShortcuts);
  const isOpen = useShortcutsOpen();
  const menuOpen = useCommandMenuOpen();
  const pendingG = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || menuOpen || isTyping(e.target) || e.defaultPrevented) return;
      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (pendingG.current !== null) {
        window.clearTimeout(pendingG.current);
        pendingG.current = null;
        const target = GO_KEYS[e.key.toLowerCase()];
        if (target) {
          e.preventDefault();
          setShortcutsOpen(false);
          router.push(target.href);
        }
        return;
      }
      if (e.key === "g" && !isOpen) {
        // Wait briefly for the second key; a lone "g" does nothing.
        pendingG.current = window.setTimeout(() => (pendingG.current = null), 1500);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, menuOpen, isOpen, router]);

  const rows: [string[], string][] = [
    [["Ctrl", "K"], "Search, jump anywhere or ask (⌘K on Mac)"],
    ...(enabled
      ? ([
          [["/"], "Search"],
          [["?"], "Show these shortcuts"],
          ...Object.entries(GO_KEYS).map(([k, v]) => [["g", k], `Go to ${v.label}`] as [string[], string]),
        ] as [string[], string][])
      : []),
    [["Tab"], "Move to the next control"],
    [["Esc"], "Close a dialog or menu"],
  ];

  return (
    <Dialog open={isOpen} onOpenChange={setShortcutsOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            {enabled
              ? "Single-key shortcuts work when you are not typing in a field. You can turn them off in Settings."
              : "Single-key shortcuts are off. You can turn them on in Settings."}
          </DialogDescription>
        </DialogHeader>
        <table className="w-full text-sm">
          <caption className="sr-only">Keyboard shortcuts</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Keys</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6">
            {rows.map(([keys, what]) => (
              <tr key={what}>
                <td className="py-2 pr-4 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1">
                    {keys.map((k, i) => (
                      <span key={k} className="inline-flex items-center gap-1">
                        {i > 0 && <span className="text-xs text-subtle">{keys[0] === "g" ? "then" : "+"}</span>}
                        <Kbd className="h-6 min-w-6 px-1.5">{k}</Kbd>
                      </span>
                    ))}
                  </span>
                </td>
                <td className="py-2 text-muted-foreground">{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DialogContent>
    </Dialog>
  );
}
