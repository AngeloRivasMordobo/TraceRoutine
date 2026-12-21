/**
 * The app's one toast (TR-132): a short line at the foot of the screen that says what just happened ("Changes
 * saved") and goes away on its own, as the canvas's `_toast` does. One at a time: a new one replaces the one on
 * screen and starts its time again.
 *
 * Each tab draws it with `ToastHost` (src/ui/components.tsx), so a toast shown as the editor closes appears on the
 * tab under it, and stays when the tab changes. The editor draws it too, for a Create that goes back to another
 * editor, which covers the tabs (TR-37). A screen reader hears it once, here: the hosts carry no live region, or it
 * would be read once per mounted host. Screens call `showToast` rather than keeping a toast of their own, and
 * `tellScreenReader` for words a screen reader would not reach on its own, with nothing drawn (the editor's first
 * error, TR-132, TR-75), rather than calling `AccessibilityInfo`.
 */
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/** How long a toast stays: the canvas's 2.6 s. */
export const TOAST_MS = 2600;
/**
 * How long iOS waits before VoiceOver says a toast. A toast is often shown as its screen closes (the editor's Save,
 * Delete all data's sheet); when the closing ends, about half a second later, VoiceOver reads the screen underneath
 * and cuts off what it was saying, so the toast went unheard. It is said after that, queued behind what VoiceOver is
 * reading. The toast is drawn at once all the same.
 */
export const ANNOUNCE_DELAY_MS = 750;

export interface Toast {
  /** A new toast gets a new id, even with the same words. */
  id: number;
  message: string;
}

let current: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let announcing: ReturnType<typeof setTimeout> | undefined;
let lastId = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/**
 * Has the screen reader say `message` now, with nothing drawn: on iOS queued behind what VoiceOver is reading, so it
 * cuts nothing off. For words on screen where a screen reader is not, such as the error the editor's Create scrolls
 * to while VoiceOver and TalkBack stay on the button (TR-132, TR-75).
 */
export function tellScreenReader(message: string): void {
  try {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
    else AccessibilityInfo.announceForAccessibility(message);
  } catch {
    // No screen reader to tell (the web build, a test): what it would have said is still drawn.
  }
}

/**
 * Has the screen reader say a toast's `message`: on iOS once its screen has finished closing (`ANNOUNCE_DELAY_MS`), at
 * once elsewhere. A toast that replaces one not yet said is the only one said.
 */
function announce(message: string): void {
  clearTimeout(announcing);
  announcing = undefined;
  const say = () => tellScreenReader(message);
  if (Platform.OS === 'ios') announcing = setTimeout(say, ANNOUNCE_DELAY_MS);
  else say();
}

/** Shows `message` for `ms`, in place of any toast on screen, and has the screen reader say it. */
export function showToast(message: string, ms = TOAST_MS): void {
  clearTimeout(timer);
  current = { id: ++lastId, message };
  emit();
  announce(message);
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
