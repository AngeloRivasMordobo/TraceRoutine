/**
 * A countdown for an activity logged in minutes (TR-168): "read 20 minutes" without another app. It is the timer of a
 * routine's step (src/routines/routineModel.ts) with the activity and the day it logs, and there is one at a time.
 * It is kept in the database, as clock times, so it is right after the app was closed or the phone asleep.
 *
 * Pure TypeScript: no React, no SQLite and no clock.
 */
import { isHit, isValidKey, type Activity, type DateKey, type Log } from '../engine';
import { isRunning, leftMs, pauseTimer, ranMs, startTimer, timedValue, type Timer } from '../routines/routineModel';

export interface ActivityTimer {
  activityId: string;
  /** The day it logs: the one it was started on, also past midnight. */
  date: DateKey;
  minutes: number;
  timer: Timer;
}

export const MAX_TIMER_MINUTES = 180;
/** What a timer offers with nothing logged yet. */
export const DEFAULT_TIMER_MINUTES = 20;
/** The lengths offered as a tap; a stepper gives the ones between. */
export const TIMER_CHOICES = [5, 10, 15, 20, 30, 45, 60] as const;

const isMinutes = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_TIMER_MINUTES;

/** The minutes a new timer starts at: the last ones logged, whole and within reach, or 20. */
export function proposedMinutes(last: number | null): number {
  return last !== null && last >= 1 ? Math.min(MAX_TIMER_MINUTES, Math.round(last)) : DEFAULT_TIMER_MINUTES;
}

/** A timer of `minutes` for that activity and day, counting from `now`. */
export const newTimer = (activityId: string, date: DateKey, minutes: number, now: number): ActivityTimer => ({ activityId, date, minutes, timer: { ranMs: 0, since: now } });

/** `t` paused if it counts at `now`, or counting again. One that has ended stays ended. */
export function toggled(t: ActivityTimer, now: number): ActivityTimer {
  return { ...t, timer: counts(t, now) ? pauseTimer(t.timer, now, t.minutes) : startTimer(t.timer, now, t.minutes) };
}

export const counts = (t: ActivityTimer, now: number): boolean => isRunning(t.timer, now, t.minutes);
export const timeLeft = (t: ActivityTimer, now: number): number => leftMs(t.timer, now, t.minutes);
export const hasEnded = (t: ActivityTimer, now: number): boolean => timeLeft(t, now) <= 0;
/** When a counting timer ends, as `Date.now()` gives it, or null for one that is paused or over. */
export const endsAt = (t: ActivityTimer, now: number): number | null => (counts(t, now) ? now + timeLeft(t, now) : null);
/** The whole minutes it has run at `now`: 0 until it has run any time, and then at least 1. */
export function minutesRun(t: ActivityTimer, now: number): number {
  return ranMs(t.timer, now, t.minutes) > 0 ? timedValue({ record: 'minutes' }, t.timer, now, t.minutes) ?? 0 : 0;
}

/**
 * The value a day is logged with when its timer is done: the minutes it ran, on top of the ones the day has. Reading 10
 * minutes in the morning and 20 at night is 30, and a day logged done with no number has none to add to.
 */
export function valueWith(log: Log | null, ran: number): number {
  return (log && isHit(log.state) ? log.value ?? 0 : 0) + ran;
}

/**
 * The timer, as long as its activity is there to log: deleted, archived or no longer logged in minutes, there is none.
 * Checked as it is read, so nothing that changes an activity has to know of the timer.
 */
export function liveTimer(t: ActivityTimer | null, activities: readonly Activity[]): ActivityTimer | null {
  const a = t && activities.find((x) => x.id === t.activityId);
  return a && !a.archived && a.record === 'minutes' ? t : null;
}

/** The timer a setting holds, or null for none or for anything the app did not write. */
export function readTimer(text: string | undefined): ActivityTimer | null {
  if (!text) return null;
  try {
    const t = JSON.parse(text) as Partial<ActivityTimer> | null;
    const { ranMs: ran, since } = t?.timer ?? {};
    if (!t || typeof t.activityId !== 'string' || typeof t.date !== 'string' || !isValidKey(t.date) || !isMinutes(t.minutes)) return null;
    if (typeof ran !== 'number' || !(ran >= 0) || !(since === null || typeof since === 'number')) return null;
    return { activityId: t.activityId, date: t.date, minutes: t.minutes, timer: { ranMs: ran, since } };
  } catch {
    return null;
  }
}
