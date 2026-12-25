/**
 * Optional streaks (TR-97): how many scheduled times in a row an activity was done, up to today. Off by default and
 * shown only in the advanced stats, in plain words ("12 in a row"): consistency over scheduled days stays the app's
 * measure, and nothing here ever warns about a streak. Pure, like the rest of the engine.
 *
 * A streak counts scheduled days only, each done or minimum day one:
 * - the minimum counts as done;
 * - an off day never breaks it, nor does a day logged on an off day count (an edit can leave one);
 * - a paused day never breaks it, as an off day (TR-167);
 * - today, still pending, never breaks it;
 * - a skip does not break it either, and does not count: a skip is a decision;
 * - a scheduled day left empty is a miss. `grace` is how many misses in a row a streak survives (0, 1 or 2): with 1,
 *   one missed day changes nothing and two in a row end it. A missed day never counts.
 *
 * A number of times a week has no scheduled day, so its streak counts weeks: a Monday-to-Sunday week counts once its
 * goal is met (fewer sessions for a week the activity only partly covers, and one fewer for each skip), the week
 * still running never breaks it, and the sessions a past week fell short by are the misses `grace` is counted in.
 */
import { addDays, daysBetween, isBefore, isSameOrBefore, startOfWeek } from './dates';
import { pausedDays } from './pauses';
import { isDue } from './rules';
import { isHit, type Activity, type DateKey, type LogLookup } from './types';

/** The grace days Settings offers, and the one a streak starts with. */
export const GRACE_DAYS = [0, 1, 2] as const;
export type GraceDays = (typeof GRACE_DAYS)[number];
export const DEFAULT_GRACE_DAYS: GraceDays = 1;

/** Whether a stored or typed value is a number of grace days the app offers. */
export const isGraceDays = (value: unknown): value is GraceDays => (GRACE_DAYS as readonly unknown[]).includes(value);

/** A streak: how many in a row, and of what. 0 when the last scheduled times were missed, or nothing was done yet. */
export interface Streak {
  count: number;
  unit: 'days' | 'weeks';
}

export function streak(a: Activity, today: DateKey, L: LogLookup, grace: number = DEFAULT_GRACE_DAYS): Streak {
  // An activity that has ended keeps the streak it ended with.
  const last = a.end && isBefore(a.end, today) ? a.end : today;
  if (a.freq.type === 'perWeek') return { count: weeks(a, last, today, L, grace), unit: 'weeks' };
  let count = 0;
  let missed = 0;
  for (let d = last; isSameOrBefore(a.start, d); d = addDays(d, -1)) {
    if (!isDue(a, d, L)) continue;
    const state = L(a.id, d);
    if (isHit(state)) {
      count++;
      missed = 0;
    } else if (state !== 'skip' && d !== today && ++missed > grace) break;
  }
  return { count, unit: 'days' };
}

/** The weeks in a row a number of times a week met its goal, back from the week of `last`. */
function weeks(a: Activity, last: DateKey, today: DateKey, L: LogLookup, grace: number): number {
  const times = Math.max(1, a.freq.times ?? 1);
  let count = 0;
  let missed = 0;
  for (let monday = startOfWeek(last); isSameOrBefore(a.start, addDays(monday, 6)); monday = addDays(monday, -7)) {
    const sunday = addDays(monday, 6);
    // The week's days inside the activity's own dates, read up to today.
    const first = isBefore(monday, a.start) ? a.start : monday;
    const end = a.end && isBefore(a.end, sunday) ? a.end : sunday;
    let done = 0;
    let skipped = 0;
    for (let d = first; isSameOrBefore(d, end) && isSameOrBefore(d, today); d = addDays(d, 1)) {
      const state = L(a.id, d);
      if (isHit(state)) done++;
      else if (state === 'skip') skipped++;
    }
    const goal = Math.max(0, Math.min(times, daysBetween(first, end) + 1 - pausedDays(a, first, end)) - skipped);
    if (done >= goal) {
      // A week skipped whole asks for nothing and counts for nothing.
      if (done > 0) {
        count++;
        missed = 0;
      }
    } else if (!isSameOrBefore(today, sunday)) {
      missed += goal - done;
      if (missed > grace) break;
    }
  }
  return count;
}
