/**
 * Consistency over scheduled days (Pillar 4), cell states and edit rules.
 */
import { addDays, daysBetween, isBefore, isSameOrBefore, startOfWeek } from './dates';
import { isPaused, pausedDays } from './pauses';
import { inWindow, isDue, isRelative } from './rules';
import {
  isHit,
  type Activity,
  type CellState,
  type Consistency,
  type DateKey,
  type LogLookup,
  type LogState,
} from './types';

/**
 * hits / expected inside [from, to], never counting beyond today.
 * - Calendar-anchored rules: every due day is expected; done and minimum are hits.
 * - Relative rules: a run of consecutive pending days is a single opportunity.
 * - Flexible (perWeek): whole Monday-to-Sunday weeks, each in the range that holds its Thursday (`countedRange`); per
 *   week, min(hits, times) / times, out of fewer when the activity only had fewer days that week; the current week,
 *   its Sunday included, does not penalize yet.
 * - Today pending never counts as expected.
 * - A paused day (TR-167) is not due, so it counts neither for nor against, whatever it holds. It does not end a run of
 *   pending days either: paused halfway, the run is still one opportunity. A week expects no more sessions than its days
 *   that were not paused.
 */
export function consistency(
  a: Activity,
  from: DateKey,
  to: DateKey,
  today: DateKey,
  L: LogLookup,
): Consistency {
  if (a.freq.type === 'perWeek') return weeklyConsistency(a, from, to, today, L);
  const start = isBefore(from, a.start) ? a.start : from;
  let last = isBefore(today, to) ? today : to;
  if (a.end && isBefore(a.end, last)) last = a.end;
  if (isBefore(last, start)) return { hits: 0, expected: 0, pct: null };

  let hits = 0;
  let expected = 0;
  const relative = isRelative(a);
  let inRun = false;
  for (let d = start; isSameOrBefore(d, last); d = addDays(d, 1)) {
    if (isPaused(a, d)) continue;
    if (!isDue(a, d, L)) {
      inRun = false;
      continue;
    }
    const st = L(a.id, d);
    const hit = isHit(st);
    const pendingToday = d === today && !st;
    if (relative) {
      if (!inRun) {
        inRun = true;
        if (!pendingToday) expected++;
      }
      if (hit) {
        hits++;
        inRun = false;
      } else if (st === 'skip') {
        inRun = false;
      }
    } else {
      if (!pendingToday) expected++;
      if (hit) hits++;
    }
  }
  return { hits, expected, pct: expected ? Math.round((hits / expected) * 100) : null };
}

/**
 * The days `consistency` counts for `a` over [from, to] (TR-157). A number of times a week counts the whole
 * Monday-to-Sunday weeks whose Thursday falls in [from, to], as ISO 8601 weeks belong to a year: every week belongs to
 * exactly one month, the one that holds most of its days, and counts whole there, days of the month before or after
 * included. October 2026 starts on a Thursday, so it counts from Monday 28 September to Sunday 1 November. Whole weeks,
 * as the 12-week trend asks for, are their own range. Every other rule counts [from, to] as it is. Null when there is
 * nothing to count (for a number of times a week, no Thursday). The activity's own dates and today narrow it further.
 */
export function countedRange(a: Activity, from: DateKey, to: DateKey): { from: DateKey; to: DateKey } | null {
  const weeks = a.freq.type === 'perWeek';
  // The Monday of the first week with its Thursday on or after `from`, and the Sunday of the last one with it on or before `to`.
  const first = weeks ? startOfWeek(addDays(from, 3)) : from;
  const last = weeks ? addDays(startOfWeek(addDays(to, -3)), 6) : to;
  return isBefore(last, first) ? null : { from: first, to: last };
}

/**
 * A number of times a week (TR-157): each week of `countedRange` counts whole. Its done and minimum days inside the
 * activity's own dates and not after today are the hits, up to `times`, even those before `from` or after `to`. A
 * week the activity covers whole expects `times`; one it only partly covers (it starts on a Saturday, or ends on a
 * Tuesday) expects no more sessions than the days it had. A week never counts against you until its Sunday is over:
 * up to that Sunday, today, it expects what it holds so far, whatever the day holds, and it counts whole from the
 * Monday after. Build 1.0.0 (1) counted it whole on its Sunday, with the day still open, so a week whose goal was not
 * met yet counted against you before it was over. It also cut the weeks at the 1st of the month, so its first week
 * lost the sessions it had before the 1st and the one that ran into the next month counted against neither.
 * Paused days (TR-167) leave the week with fewer, as a week the activity only partly covers, and a week paused whole
 * counts for nothing; a session done on a paused day still meets the goal the rest of the week asks for.
 */
function weeklyConsistency(a: Activity, from: DateKey, to: DateKey, today: DateKey, L: LogLookup): Consistency {
  const range = countedRange(a, from, to);
  if (!range) return { hits: 0, expected: 0, pct: null };
  const times = Math.max(1, a.freq.times ?? 1);
  let hits = 0;
  let expected = 0;
  for (let monday = range.from; isBefore(monday, range.to); monday = addDays(monday, 7)) {
    const sunday = addDays(monday, 6);
    // The week's days inside the activity's own dates.
    const first = isBefore(monday, a.start) ? a.start : monday;
    const last = a.end && isBefore(a.end, sunday) ? a.end : sunday;
    if (isBefore(last, first)) continue;
    const days = daysBetween(first, last) + 1 - pausedDays(a, first, last);
    const goal = days < 7 ? Math.min(times, days) : times;
    if (goal <= 0) continue;
    let done = 0;
    for (let d = first; isSameOrBefore(d, last) && isSameOrBefore(d, today); d = addDays(d, 1)) if (isHit(L(a.id, d))) done++;
    const counted = Math.min(done, goal);
    hits += counted;
    expected += isSameOrBefore(today, sunday) ? counted : goal;
  }
  return { hits, expected, pct: expected ? Math.round((hits / expected) * 100) : null };
}

/** Sum several results (e.g. the whole month across activities). */
export function aggregate(list: Consistency[]): Consistency {
  const hits = list.reduce((s, c) => s + c.hits, 0);
  const expected = list.reduce((s, c) => s + c.expected, 0);
  return { hits, expected, pct: expected ? Math.round((hits / expected) * 100) : null };
}

/** Visual state of one grid cell for a day up to today (use `futureState` for later days). */
export function cellState(a: Activity, date: DateKey, today: DateKey, L: LogLookup): CellState {
  const st = L(a.id, date);
  if (st) return st;
  if (!inWindow(a, date)) return 'none';
  if (isPaused(a, date)) return 'paused';
  if (!isDue(a, date, L)) return 'none';
  const future = isBefore(today, date);
  if (a.freq.type === 'perWeek') return future ? 'flex-future' : 'flex';
  if (future) return 'future';
  if (date === today) return 'pending';
  return 'missed';
}

/** Cell state for a future day, using a projected lookup (see `projectedLookup`). */
export function futureState(a: Activity, date: DateKey, PL: LogLookup): CellState {
  if (inWindow(a, date) && isPaused(a, date)) return 'paused';
  if (!inWindow(a, date) || !isDue(a, date, PL)) return 'none';
  return a.freq.type === 'perWeek' ? 'flex-future' : 'future';
}

/** The future is never editable; flexible days and already-logged days always are. A paused day with no log is not (TR-167). */
export function isEditable(a: Activity, date: DateKey, today: DateKey, L: LogLookup): boolean {
  if (isBefore(today, date) || !inWindow(a, date)) return false;
  return (a.freq.type === 'perWeek' && !isPaused(a, date)) || isDue(a, date, L) || !!L(a.id, date);
}

/** Tap order on a cell: empty → done → minimum → skipped → empty. */
export function nextLogState(current: LogState | null): LogState | null {
  switch (current) {
    case null:
      return 'done';
    case 'done':
      return 'min';
    case 'min':
      return 'skip';
    case 'skip':
      return null;
  }
}
