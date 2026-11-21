/**
 * The app's one toast (TR-132): a short line at the foot of the screen that says what just happened ("Changes
 * saved") and goes away on its own, as the canvas's `_toast` does. One at a time: a new one replaces the one on
 * screen and starts its time again.
 *
 * Each tab draws it with `ToastHost` (src/ui/components.tsx), so a toast shown as the editor closes appears on the
 * tab under it, and stays when the tab changes. A screen reader hears it once, here: the hosts carry no live
 * region, or it would be read once per mounted tab. Screens call `showToast` rather than keeping a toast of their own.
 */
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

/** How long a toast stays: the canvas's 2.6 s. */
export const TOAST_MS = 2600;

export interface Toast {
  /** A new toast gets a new id, even with the same words. */
  id: number;
  message: string;
}

let current: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let lastId = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Shows `message` for `ms`, in place of any toast on screen, and has the screen reader say it. */
export function showToast(message: string, ms = TOAST_MS): void {
  clearTimeout(timer);
  current = { id: ++lastId, message };
  emit();
  try {
    AccessibilityInfo.announceForAccessibility(message);
  } catch {
    // No screen reader to tell (the web build, a test): the toast is still drawn.
  }
  timer = setTimeout(hideToast, ms);
}

/** Takes the toast off screen now, if there is one. */
export function hideToast(): void {
  clearTimeout(timer);
  timer = undefined;
  if (!current) return;
  current = null;
  emit();
}

/** The words on screen now, or null. */
export const currentToast = (): string | null => current?.message ?? null;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () => current;

/** The toast on screen, for `ToastHost`. */
export function useToast(): Toast | null {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
