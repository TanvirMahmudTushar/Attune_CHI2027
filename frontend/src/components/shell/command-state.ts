import { useSyncExternalStore } from "react";

/** Open state of the command menu, shared by the search buttons and the keyboard shortcut. */
let open = false;
const listeners = new Set<() => void>();

export function setCommandMenuOpen(next: boolean) {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l());
}

export const openCommandMenu = () => setCommandMenuOpen(true);

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export const useCommandMenuOpen = () =>
  useSyncExternalStore(
    subscribe,
    () => open,
    () => false,
  );
