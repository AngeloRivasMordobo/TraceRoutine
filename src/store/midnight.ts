/**
 * The day the app shows follows the clock (TR-160). The store's "today" moved only when the app came back to the
 * foreground, so with the app open and on screen past midnight Today, Month and Stats stayed on the day before, and a
 * tap at 00:05 logged it. Now a timer moves the store to the new day just after local midnight while the app is in the
 * foreground, and each return to the foreground moves it to the day it is (midnight, travel), as before. Either is a
 * store change, which plans the reminders again (`watchStoreForReminders`). A day a QA build's seed link pinned stays
 * (TR-76): `refreshToday` keeps it.
 */
import { appStore } from './appStore';

/** How long after midnight the day moves: a timer can fire a little early, and the new day must have begun. */
export const MIDNIGHT_MARGIN_MS = 1000;

/**
 * From `now` to just after the next local midnight, in milliseconds. That midnight is built from the next day's date,
 * never as 24 hours on: a day the clocks change has 23 or 25 hours, and where they change at midnight itself
 * (America/Santiago) a day can start at 01:00, which is what `Date` gives for a 00:00 the clocks skip.
 */
export function msToNextDay(now: Date): number {
  const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return nextDay.getTime() - now.getTime() + MIDNIGHT_MARGIN_MS;
}

/** What the watch needs of React Native's `AppState`, which app/_layout.tsx passes: the store stays free of React Native. */
export interface AppStateEvents {
  addEventListener(type: 'change', listener: (state: string) => void): { remove(): void };
}

/**
 * Keeps the store on the day it is while the app is open: it moves the store to today now and arms a timer for just
 * after the next midnight, which does the same when it fires, as each return to the foreground does. The timer is
 * cleared while the app is not in the foreground, where its timers do not run, and by the function returned, which
 * also stops listening.
 */
export function watchMidnight(appState: AppStateEvents): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const catchUp = () => {
    appStore.refreshToday();
    clear();
    timer = setTimeout(catchUp, msToNextDay(new Date()));
  };
  catchUp();
  const subscription = appState.addEventListener('change', (state) => (state === 'active' ? catchUp() : clear()));
  return () => {
    subscription.remove();
    clear();
  };
}
