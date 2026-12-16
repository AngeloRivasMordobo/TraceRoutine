/**
 * Frequency rules: is an activity due on a given day, what comes next,
 * and how the future looks if you keep up.
 *
 * Every function takes the logs as a `LogLookup` and never reads a clock:
 * "today" is always passed in explicitly.
 */
import { addDays, daysBetween, isBefore, isSameOrBefore, startOfWeek, weekday } from './dates';
import { isPaused } from './pauses';
import { isHit, type Activity, type CycleStep, type DateKey, type LogLookup } from './types';

/**
 * What the rules that count from the last time work out from the history, one number per day from the
 * activity's start, kept per lookup and activity. The month grid and Stats ask about every day, and walking
 * the history again for each question made one month of a year-old activity read tens of thousands of days
 * (TR-78). Here each day is read once, the first time a later day is asked about. Both keys are held by
 * identity and weakly: a lookup is a snapshot and an activity is never changed in place (see `LogLookup`),
 * so new logs or an edit bring new keys, and the numbers worked out for the old ones go with them.
 */
type History = WeakMap<LogLookup, WeakMap<Activity, number[]>>;

/** The list kept for `a` under `L`; a new one holds only `first`, the number for the start day. */
function history(kept: History, L: LogLookup, a: Activity, first: number): number[] {
  let byActivity = kept.get(L);
  if (!byActivity) kept.set(L, (byActivity = new WeakMap()));
  let days = byActivity.get(a);
  if (!days) byActivity.set(a, (days = [first]));
  return days;
}

/** For each day: how many days after the start the last done/minimum day before it was, or -1 for none. */
const lastHits: History = new WeakMap();
/** For each day: how many steps of a cycle that waits until you do it were used up before it. */
const usedSteps: History = new WeakMap();

/** True when `date` is between the activity's start and (optional) end. */
export function inWindow(a: Activity, date: DateKey): boolean {
  if (isBefore(date, a.start)) return false;
  if (a.end && isBefore(a.end, date)) return false;
  return true;
}

/** Last day before `date` with a done/minimum log, or null. */
export function lastDoneBefore(a: Activity, date: DateKey, L: LogLookup): DateKey | null {
  const target = daysBetween(a.start, date);
  // Nothing before the start. Not `<= 0`: a date half typed in the editor has no day number (NaN).
  if (!(target > 0)) return null;
  const last = history(lastHits, L, a, -1);
  for (let i = last.length - 1; i < target; i++) last.push(isHit(L(a.id, addDays(a.start, i))) ? i : last[i]);
  return last[target] < 0 ? null : addDays(a.start, last[target]);
}

/** Done/minimum logs in the same Monday–Sunday week, strictly before `date`. */
export function doneInWeekBefore(a: Activity, date: DateKey, L: LogLookup): number {
  let c = 0;
  for (let x = startOfWeek(date); isBefore(x, date); x = addDays(x, 1)) {
    if (isHit(L(a.id, x))) c++;
  }
  return c;
}

/** Done/minimum logs in the week of `date`, including `date` itself. */
export function doneThisWeek(a: Activity, date: DateKey, L: LogLookup): number {
  return doneInWeekBefore(a, addDays(date, 1), L);
}

/**
 * Step of a rotating cycle on `date`.
 * - calendar: every day advances one step, done or not.
 * - relative ("waits until you do it"): the pointer advances only when a log
 *   exists (done, minimum or skipped); a rest step is consumed as the day passes.
 */
export function cycleStep(a: Activity, date: DateKey, L: LogLookup): CycleStep | null {
  const steps = a.freq.steps ?? [];
  const n = steps.length;
  if (!n || isBefore(date, a.start)) return null;
  if (a.freq.anchor !== 'relative') return steps[daysBetween(a.start, date) % n];
  const target = daysBetween(a.start, date);
  if (!(target > 0)) return steps[0];
  const used = history(usedSteps, L, a, 0);
  for (let i = used.length - 1; i < target; i++) {
    const p = used[i];
    // Day 0 is read under the start exactly as written: while a date is half typed in the editor
    // ("2026-8-3"), a lookup filled in from the start (`simulatePerfect`) holds that day under it.
    used.push(p + (steps[p % n].rest || L(a.id, i ? addDays(a.start, i) : a.start) ? 1 : 0));
  }
  return steps[used[target] % n];
}

/**
 * Is the activity due on `date`? Never on a paused day (TR-167): a rule that follows the calendar goes on counting its
 * days under the pause, and one that counts from the last time is due from the day after it if its time has come.
 * (Archived activities are filtered by the UI, not here.)
 */
export function isDue(a: Activity, date: DateKey, L: LogLookup): boolean {
  if (!inWindow(a, date) || isPaused(a, date)) return false;
  const f = a.freq;
  switch (f.type) {
    case 'daily':
      return true;
    case 'weekdays':
      return (f.days ?? []).includes(weekday(date));
    case 'everyN': {
      const n = Math.max(1, f.n ?? 1);
      if (f.anchor === 'relative') {
        const last = lastDoneBefore(a, date, L);
        return last ? daysBetween(last, date) >= n : true;
      }
      return daysBetween(a.start, date) % n === 0;
    }
    case 'perWeek':
      return doneInWeekBefore(a, date, L) < Math.max(1, f.times ?? 1);
    case 'cycle': {
      const st = cycleStep(a, date, L);
      return !!st && !st.rest;
    }
    default:
      return false;
  }
}

/** First day after `from` that is due, searching up to `limit` days. */
export function nextDue(a: Activity, from: DateKey, L: LogLookup, limit = 120): DateKey | null {
  for (let i = 1; i <= limit; i++) {
    const d = addDays(from, i);
    if (isDue(a, d, L)) return d;
  }
  return null;
}

export function isRelative(a: Activity): boolean {
  return (a.freq.type === 'everyN' || a.freq.type === 'cycle') && a.freq.anchor === 'relative';
}

/**
 * Real logs up to today plus simulated completion from today on.
 * Lets the grid show a plan for relative rules instead of "due every day".
 */
export function projectedLookup(a: Activity, today: DateKey, until: DateKey, L: LogLookup): LogLookup {
  const sim = new Map<DateKey, 'done'>();
  const PL: LogLookup = (id, k) => L(id, k) ?? (id === a.id ? (sim.get(k) ?? null) : null);
  for (let d = today; isSameOrBefore(d, until); d = addDays(d, 1)) {
    if (!L(a.id, d) && isDue(a, d, PL)) sim.set(d, 'done');
  }
  return PL;
}

/**
 * Perfect completion from the start date ("this is how the month looks"). The editor preview no longer uses it: it
 * reads the activity's logs through `projectedLookup`, as Month does (TR-35).
 */
export function simulatePerfect(a: Activity, until: DateKey): LogLookup {
  const sim = new Map<DateKey, 'done'>();
  const PL: LogLookup = (id, k) => (id === a.id ? (sim.get(k) ?? null) : null);
  for (let d = a.start; isSameOrBefore(d, until); d = addDays(d, 1)) {
    if (isDue(a, d, PL)) sim.set(d, 'done');
  }
  return PL;
}

/** For relative rules: since when has the activity been pending? Null if not pending or pending only today. */
export function pendingSince(a: Activity, today: DateKey, L: LogLookup): DateKey | null {
  if (!isRelative(a) || !isDue(a, today, L) || L(a.id, today)) return null;
  let d = today;
  for (;;) {
    const p = addDays(d, -1);
    if (!inWindow(a, p) || !isDue(a, p, L) || L(a.id, p)) break;
    d = p;
  }
  return d === today ? null : d;
}

/** Activities due today, excluding archived ones. */
export function dueToday(activities: Activity[], today: DateKey, L: LogLookup): Activity[] {
  return activities.filter((a) => !a.archived && isDue(a, today, L));
}
