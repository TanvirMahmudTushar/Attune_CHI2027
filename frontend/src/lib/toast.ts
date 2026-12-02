"use client";

import { toast as sonner } from "sonner";
import { announce } from "./announce";

/**
 * A quiet message, announced to screen readers. With an action (usually Undo) it stays 10 s so
 * there is time to reach it; Undo never depends on being quick (COGA: help users avoid mistakes).
 */
export function toast(message: string, action?: { label: string; onAction: () => void }) {
  announce(action ? `${message} ${action.label} is available.` : message);
  sonner(message, action ? { action: { label: action.label, onClick: action.onAction } } : undefined);
}
