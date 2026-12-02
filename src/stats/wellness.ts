/**
 * Mood and sleep beside what was completed (TR-95), for Stats' "Mood and sleep" card: "On days you sleep 7 h or more
 * you complete 84%; with less, 61%." Pure, as the rest of the stats. It says what happened on two groups of days and
 * nothing about why: no advice, no cause, nothing medical.
 *
 * "Complete" is the engine's consistency, taken one day at a time: of what was due that day, what was done, the
 * minimum counting as done and a skip not, an off day adding nothing, today counting only for what is already logged.
 * As every total, it leaves archived activities out (`countsInTotals`). As the weekday pattern, it leaves a number of
 * times a week out: no day of it is due, so no day of it is a miss (TR-56).
 */
import { addDays, aggregate, consistency, isBefore, type Activity, type DateKey, type LogLookup } from '../engine';
import type { DailyNote } from '../wellness/dailyNotes';
import { countsInTotals } from './statsModel';

/** The days with a value (hours of sleep, or a mood) the card needs before it says anything. */
export const DAYS_FOR_WELLNESS = 21;
/**
 * The days each of the two groups needs, each with something due: a week's worth. With fewer, one bad Monday is the
 * group, and the two numbers say nothing.
 */
export const DAYS_PER_GROUP = 7;
/** "7 h or more" against "with less". */
export const SLEEP_ENOUGH = 7;
/** The two higher faces against the two lower ones; the middle one is in neither group. */
export const HIGH_MOODS: readonly number[] = [4, 5];
export const LOW_MOODS: readonly number[] = [1, 2];
/** How far back the card looks, as the weekday pattern does: what happened lately, not a year ago. */
export const WELLNESS_WINDOW = 90;

/** One group of days: how many had something due, and of what was due on them, what was done. */
export interface DayGroup { days: number; hits: number; expected: number; pct: number }
/** The two groups, and the days with a value they were taken from (the middle face's and those with nothing due included). */
export interface Comparison { days: number; higher: DayGroup; lower: DayGroup }

/** Which group a day belongs to: `undefined` for a day with no value, null for one with a value in neither group. */
type Side = 'higher' | 'lower' | null | undefined;

function compare(activities: readonly Activity[], notes: Iterable<DailyNote>, today: DateKey, L: LogLookup, sideOf: (note: DailyNote) => Side, windowDays: number): Comparison | null {
  const from = addDays(today, -(windowDays - 1));
  const scope = activities.filter((a) => countsInTotals(a) && a.freq.type !== 'perWeek');
  const groups = { higher: { days: 0, hits: 0, expected: 0 }, lower: { days: 0, hits: 0, expected: 0 } };
  let days = 0;
  for (const note of notes) {
    if (isBefore(note.date, from) || isBefore(today, note.date)) continue;
    const side = sideOf(note);
    if (side === undefined) continue;
    days++;
    if (side === null) continue;
    // The engine's own count for that one day: what was due on it and what was done.
    const day = aggregate(scope.map((a) => consistency(a, note.date, note.date, today, L)));
    if (!day.expected) continue;
    const group = groups[side];
    group.days++;
    group.hits += day.hits;
    group.expected += day.expected;
  }
  if (days < DAYS_FOR_WELLNESS || groups.higher.days < DAYS_PER_GROUP || groups.lower.days < DAYS_PER_GROUP) return null;
  const withPct = (g: { days: number; hits: number; expected: number }): DayGroup => ({ ...g, pct: Math.round((g.hits / g.expected) * 100) });
  return { days, higher: withPct(groups.higher), lower: withPct(groups.lower) };
}

/**
 * What was completed on the days with `SLEEP_ENOUGH` hours of sleep or more, and on the days with less, over the last
 * `windowDays` days. Null until `DAYS_FOR_WELLNESS` days have their hours and each group has `DAYS_PER_GROUP` days
 * with something due.
 */
export function sleepComparison(activities: readonly Activity[], notes: Iterable<DailyNote>, today: DateKey, L: LogLookup, windowDays = WELLNESS_WINDOW): Comparison | null {
  return compare(activities, notes, today, L, (n) => (n.sleepHours === null ? undefined : n.sleepHours >= SLEEP_ENOUGH ? 'higher' : 'lower'), windowDays);
}

/**
 * The same for the mood: the days logged with one of the two higher faces against those with one of the two lower
 * ones. A day with the middle face counts towards the `DAYS_FOR_WELLNESS` and is in neither group.
 */
export function moodComparison(activities: readonly Activity[], notes: Iterable<DailyNote>, today: DateKey, L: LogLookup, windowDays = WELLNESS_WINDOW): Comparison | null {
  return compare(activities, notes, today, L, (n) => (n.mood === null ? undefined : HIGH_MOODS.includes(n.mood) ? 'higher' : LOW_MOODS.includes(n.mood) ? 'lower' : null), windowDays);
}
