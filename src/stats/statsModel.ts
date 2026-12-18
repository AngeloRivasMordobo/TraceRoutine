/**
 * Pure statistics (TR-55 … TR-57): month consistency, best month, weekday pattern, 12-week trend.
 * Every number comes from the engine's definition of expected/hit, and every total leaves archived activities out
 * (`countsInTotals`), so Stats and the grid always agree.
 */
import { addDays, aggregate, consistency, countedRange, daysBetween, inWindow, isBefore, isDue, isHit, isRelative, monthRange, NO_LOGS, parseKey, startOfWeek, weekday, type Activity, type Consistency, type DateKey, type Log, type LogLookup, type LogState } from '../engine';
import { shiftMonth } from '../ui/month/gridModel';

export const MIN_DAYS_FOR_PATTERNS = 14;
export const MIN_WEEKS_FOR_TREND = 2;
/**
 * "A week of logs", as Stats' empty state promises (TR-117): no number until the 7th calendar day, the day of the
 * first log Stats uses counted as the first. Calendar days, not days with a log: waiting for 7 of those, an activity
 * done on Monday, Wednesday and Friday saw its numbers in its third week.
 */
export const WEEK_OF_LOGS = 7;

/**
 * The day of the first log Stats uses (TR-117): done, the minimum or a skip, of an activity in the totals, on a day
 * of its dates up to today that its rule reads (a due day; any day of a number of times a week). A log left before a
 * start date moved later, or on a day an edit made an off day, is not one. Null with none.
 */
export function firstLogDay(activities: readonly Activity[], logs: Iterable<Log>, today: DateKey, L: LogLookup): DateKey | null {
  const counted = new Map(activities.filter(countsInTotals).map((a) => [a.id, a]));
  let first: DateKey | null = null;
  for (const l of logs) {
    const a = counted.get(l.activityId);
    if (!a || (first !== null && !isBefore(l.date, first)) || isBefore(today, l.date) || !inWindow(a, l.date)) continue;
    if (a.freq.type === 'perWeek' || isDue(a, l.date, L)) first = l.date;
  }
  return first;
}

/** Whether Stats still keeps its numbers back: no log it uses yet, or its first one less than `WEEK_OF_LOGS` days ago, counting its day. */
export function tooEarly(activities: readonly Activity[], logs: Iterable<Log>, today: DateKey, L: LogLookup): boolean {
  const first = firstLogDay(activities, logs, today, L);
  return first === null || daysBetween(first, today) + 1 < WEEK_OF_LOGS;
}

/**
 * The activities as Stats counts them (TR-115): an archived one's history ends where it stopped, so the days after it
 * are no longer misses. Its end moves back to the later of its last log and the day before it was archived (a log on
 * the archive day itself still counts). One archived before the app kept that day ends at its last log, and one with
 * no log at all has nothing left to count. The others come back as they are. A copy for counting, never saved.
 */
export function withHistoryEnd(activities: readonly Activity[], logs: Iterable<Log>): Activity[] {
  const lastLog = new Map<string, DateKey>();
  for (const l of logs) {
    const seen = lastLog.get(l.activityId);
    if (!seen || isBefore(seen, l.date)) lastLog.set(l.activityId, l.date);
  }
  return activities.map((a) => {
    if (!a.archived) return a;
    const last = lastLog.get(a.id);
    const dayBefore = a.archivedOn ? addDays(a.archivedOn, -1) : undefined;
    const stopped = last && dayBefore ? (isBefore(last, dayBefore) ? dayBefore : last) : (last ?? dayBefore ?? addDays(a.start, -1));
    return a.end && !isBefore(stopped, a.end) ? a : { ...a, end: stopped };
  });
}

/**
 * What a total counts (TR-115, TR-53, TR-55): the activities that are not archived. An archived one keeps its own row
 * in Stats, in the months it was active, but never enters the month's number, on Stats or on Month, the best month,
 * the weekday pattern or the trend. Counting it made Stats read 76 % where Month, which leaves it out, read 67 %.
 */
export const countsInTotals = (a: Activity): boolean => !a.archived;

/** The month's number, on Month and on Stats alike: hits over due days, summed over every activity in the totals. */
export function monthOverall(activities: readonly Activity[], y: number, m: number, today: DateKey, L: LogLookup): Consistency {
  const { first, last } = monthRange(y, m);
  return aggregate(activities.filter(countsInTotals).map((a) => consistency(a, first, last, today, L)));
}

/** What Stats' best month, weekday pattern and trend read: the activity picked, alone, or else every one in the totals. */
export function statsScope(activities: readonly Activity[], selected: string | null): Activity[] {
  return selected ? activities.filter((a) => a.id === selected) : activities.filter(countsInTotals);
}

export interface MonthRow {
  activity: Activity;
  consistency: Consistency;
  /**
   * Days actually logged as done or minimum, which a flexible rule can push past `consistency.hits`. They are the days
   * the number counts: for a number of times a week, the month's whole weeks, days of the month before or after
   * included (TR-157).
   */
  done: number;
  /** Minutes or an amount: the average of the values logged on the days `done` counts (TR-44). Null with none, and for a check. */
  average: number | null;
}

/**
 * Stats' month: a row for every activity in the totals and for an archived one with something due that month, and
 * the month's number, which leaves the archived rows out (`monthOverall`). `logs` are the same logs `L` reads, for
 * the values.
 */
export function monthStats(activities: Activity[], y: number, m: number, today: DateKey, L: LogLookup, logs: Iterable<Log>): { rows: MonthRow[]; overall: Consistency } {
  const { first, last } = monthRange(y, m);
  const values = monthValues(activities, logs, first, last, today);
  const rows = activities
    .map((activity) => ({ activity, consistency: consistency(activity, first, last, today, L), done: doneDays(activity, first, last, today, L), average: averageValue(activity, values.get(activity.id)) }))
    .filter((r) => r.consistency.expected > 0 || countsInTotals(r.activity));
  // Every activity in the totals has its row, so these are monthOverall's numbers, without working them out again.
  return { rows, overall: aggregate(rows.filter((r) => countsInTotals(r.activity)).map((r) => r.consistency)) };
}

type Value = { date: DateKey; value: number };

/**
 * The values logged up to today, by activity, on the days its row counts over [first, last] (`countedRange`, as
 * `doneDays`: for a number of times a week, the month's whole weeks, TR-157): done and minimum logs that carry a
 * number (0 is one).
 */
function monthValues(activities: readonly Activity[], logs: Iterable<Log>, first: DateKey, last: DateKey, today: DateKey): Map<string, Value[]> {
  const ranges = new Map(activities.map((a) => [a.id, countedRange(a, first, last)]));
  const byActivity = new Map<string, Value[]>();
  for (const l of logs) {
    const range = ranges.get(l.activityId);
    if (!range || !isHit(l.state) || typeof l.value !== 'number' || !Number.isFinite(l.value)) continue;
    if (isBefore(l.date, range.from) || isBefore(range.to, l.date) || isBefore(today, l.date)) continue;
    const list = byActivity.get(l.activityId);
    if (list) list.push({ date: l.date, value: l.value });
    else byActivity.set(l.activityId, [{ date: l.date, value: l.value }]);
  }
  return byActivity;
}

/**
 * The month's average of a Minutes or An amount activity (TR-44): its values inside its dates, on the days `done`
 * counts. A log with "No value" and a skip have none. Null when no day has one, and for a check, whatever an edit or
 * a backup left in its logs.
 */
function averageValue(activity: Activity, values: readonly Value[] = []): number | null {
  if (activity.record === 'check') return null;
  const inside = values.filter((v) => inWindow(activity, v.date));
  return inside.length ? inside.reduce((sum, v) => sum + v.value, 0) / inside.length : null;
}

/** Every day `consistency` counts over [first, last] (`countedRange`) up to today that carries a done or minimum log. */
function doneDays(activity: Activity, first: DateKey, last: DateKey, today: DateKey, L: LogLookup): number {
  const counted = countedRange(activity, first, last);
  return counted ? daysWith(activity, counted.from, counted.to, today, L, isHit) : 0;
}

/** The days of [first, last] whose log `counts`, in the window `consistency` counts over: the activity's own dates, never past today. */
function daysWith(activity: Activity, first: DateKey, last: DateKey, today: DateKey, L: LogLookup, counts: (state: LogState | null) => boolean): number {
  const from = isBefore(first, activity.start) ? activity.start : first;
  const to = activity.end && isBefore(activity.end, last) ? activity.end : last;
  let n = 0;
  for (let d = from; !isBefore(to, d) && !isBefore(today, d); d = addDays(d, 1)) if (counts(L(activity.id, d))) n++;
  return n;
}

export interface MonthPoint { y: number; m: number; pct: number; expected: number }

/** The sessions a month needs to be named the best one, as in build 1.0.0 (1), unless it can hold no more than 4. */
export const EXPECTED_FOR_BEST_MONTH = 5;
/**
 * The sessions enough for a month that can hold no more (`monthHolds`, TR-157): 4, the fewest whole weeks a month
 * holds, so a goal of once a week, or once-a-week days on the calendar, met all month always qualifies. With 5, once a
 * week counted in whole weeks could only win in the months with five Thursdays, and a perfect November lost to an
 * October at 80 %. With 4 for every month, a daily activity's first four days, or the current month's, beat a whole
 * month at 97 %.
 */
export const MIN_EXPECTED_FOR_BEST_MONTH = 4;

/**
 * The sessions `scope` could expect over [first, last], a month: each activity with days in it as if it ran all of the
 * month and was done every day it was due. 28 to 31 for a daily activity, 4 or 5 for once a week (the month's whole
 * weeks) or every Sunday. A rule that counts from the last time then falls due as on the calendar, from wherever the
 * last time left it, so it holds the fewest sessions of those: 4 for every 7 days, in any month.
 */
function monthHolds(scope: readonly Activity[], first: DateKey, last: DateKey): number {
  let holds = 0;
  for (const a of scope) {
    const counted = countedRange(a, first, last);
    if (!counted || isBefore(counted.to, a.start) || (a.end && isBefore(a.end, counted.from))) continue;
    // No end, and its start moved to just before the days the month counts by whole periods of its rule (a week for
    // days of the week and for a number of times a week), so each day keeps its place.
    const f = a.freq;
    const period = f.type === 'everyN' ? Math.max(1, f.n ?? 1) : f.type === 'cycle' ? Math.max(1, f.steps?.length ?? 0) : 7;
    const start = addDays(a.start, period * Math.floor(daysBetween(a.start, counted.from) / period));
    // A pause leaves it out too: a month paused for three weeks is measured against the whole month it could be.
    const allMonth: Activity = { ...a, start, end: null, pauses: undefined, freq: { ...f, anchor: 'calendar' } };
    if (!isRelative(a)) {
      holds += consistency(allMonth, first, last, addDays(last, 7), NO_LOGS).expected;
      continue;
    }
    // Wherever the last time left it, its days are these moved back by less than a period, so the month holds what a
    // window of its length starting up to a period later finds due here: the fewest of those count.
    const days = daysBetween(first, last) + 1;
    const due = Array.from({ length: days + period - 1 }, (_, i) => isDue(allMonth, addDays(first, i), NO_LOGS));
    holds += Math.min(...Array.from({ length: period }, (_, i) => due.slice(i, i + days).filter(Boolean).length));
  }
  return holds;
}

/**
 * Best month over the last `monthsBack` months, among those with `EXPECTED_FOR_BEST_MONTH` sessions expected or more,
 * or `MIN_EXPECTED_FOR_BEST_MONTH` for a month that can hold no more: a month an activity starts or ends in partway, or
 * one not over yet, is measured against the whole month it could be, so a daily activity's first four days are not
 * enough.
 */
export function bestMonth(activities: Activity[], today: DateKey, L: LogLookup, monthsBack = 12): MonthPoint | null {
  let best: MonthPoint | null = null;
  for (const month of rankedMonths(activities, today, L, monthsBack)) if (!best || month.pct > best.pct) best = month;
  return best;
}

/**
 * The months of the last `monthsBack` that have enough sessions to be ranked (see `bestMonth`), newest first, today's
 * month included. The best month is the highest of them; the advanced stats also name the lowest (TR-97).
 */
export function rankedMonths(activities: Activity[], today: DateKey, L: LogLookup, monthsBack = 12): MonthPoint[] {
  const { y, m } = parseKey(today);
  const ranked: MonthPoint[] = [];
  for (let i = 0; i < monthsBack; i++) {
    const ym = shiftMonth(y, m, -i);
    const { first, last } = monthRange(ym.y, ym.m);
    const c = aggregate(activities.map((a) => consistency(a, first, last, today, L)));
    if (c.pct === null || c.expected < MIN_EXPECTED_FOR_BEST_MONTH) continue;
    if (c.expected < EXPECTED_FOR_BEST_MONTH && monthHolds(activities, first, last) >= EXPECTED_FOR_BEST_MONTH) continue;
    ranked.push({ y: ym.y, m: ym.m, pct: c.pct, expected: c.expected });
  }
  return ranked;
}

export interface WeekdayPattern {
  /** index 0 = Sunday … 6 = Saturday */
  perDay: { expected: number; hits: number; pct: number | null }[];
  /** The weekday done most often, only when it was done at least once. */
  best: number | null;
  /** The weekday done least often, only when that is less often than `best`. */
  worst: number | null;
  enough: boolean;
  dueDays: number;
}

/**
 * Best/worst weekday over the last `days` days, counting only days that were due (calendar rules and hits/misses per
 * day). A number of times a week has no due weekday: its days are available, not required (docs/glossary.md), so a
 * day it was not done on is no miss, and it is left out (TR-56). Counting them, a goal met every week on Friday,
 * Saturday and Sunday read "You miss most on: Thursday". The day you miss most is a weekday done less often than the
 * best one: with every weekday that ranks at the same share (every day done, say) there is none, where the sort,
 * which keeps ties in weekday order, named Saturday (TR-56). The best day is one done at least once: on a daily
 * activity never done on a weekday that ranks, the cards read "Your best day: Sunday" and "You miss most on: –" (TR-56).
 */
export function weekdayPattern(activities: Activity[], today: DateKey, L: LogLookup, days = 90): WeekdayPattern {
  const perDay = Array.from({ length: 7 }, () => ({ expected: 0, hits: 0, pct: null as number | null }));
  const withDueDays = activities.filter((a) => a.freq.type !== 'perWeek');
  let dueDays = 0;
  for (let i = 1; i <= days; i++) {
    const d = addDays(today, -i);
    for (const a of withDueDays) {
      if (isBefore(d, a.start) || (a.end && isBefore(a.end, d)) || !isDue(a, d, L)) continue;
      const wd = weekday(d);
      perDay[wd].expected++;
      dueDays++;
      if (isHit(L(a.id, d))) perDay[wd].hits++;
    }
  }
  for (const p of perDay) p.pct = p.expected ? Math.round((p.hits / p.expected) * 100) : null;
  const enough = dueDays >= MIN_DAYS_FOR_PATTERNS;
  const ranked = perDay.map((p, i) => ({ i, p })).filter((x) => x.p.expected >= 3 && x.p.pct !== null).sort((x, y) => (y.p.pct ?? 0) - (x.p.pct ?? 0));
  const [top, bottom] = [ranked[0], ranked[ranked.length - 1]];
  const worst = enough && ranked.length > 1 && (bottom.p.pct ?? 0) < (top.p.pct ?? 0) ? bottom.i : null;
  return { perDay, best: enough && top && top.p.hits > 0 ? top.i : null, worst, enough, dueDays };
}

export interface WeekPoint {
  weekStart: DateKey;
  pct: number | null;
  partial: boolean;
  expected: number;
  /** Some activity in scope has a log this week (done, the minimum or a skip), inside its own dates and up to today. */
  logged: boolean;
}

/**
 * Overall consistency per week for the last `weeks` weeks (oldest first); the current week is marked partial.
 * The trend shows once `MIN_WEEKS_FOR_TREND` weeks have a log and a number, as "Two weeks of logs and the trend will
 * appear" says: weeks that only had something due (missed, or before anything was logged) do not make it show (TR-57).
 */
export function weeklyTrend(activities: Activity[], today: DateKey, L: LogLookup, weeks = 12): { points: WeekPoint[]; enough: boolean; first: number | null; last: number | null; bestWeek: DateKey | null } {
  const thisMonday = startOfWeek(today);
  const points: WeekPoint[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const w = addDays(thisMonday, -7 * i);
    const c = aggregate(activities.map((a) => consistency(a, w, addDays(w, 6), today, L)));
    const logged = activities.some((a) => daysWith(a, w, addDays(w, 6), today, L, (state) => state !== null) > 0);
    points.push({ weekStart: w, pct: c.pct, partial: i === 0, expected: c.expected, logged });
  }
  const withData = points.filter((p) => p.pct !== null);
  const enough = withData.filter((p) => p.logged).length >= MIN_WEEKS_FOR_TREND;
  const best = withData.reduce<WeekPoint | null>((acc, p) => (!acc || (p.pct ?? 0) > (acc.pct ?? 0) ? p : acc), null);
  return { points, enough, first: withData[0]?.pct ?? null, last: withData[withData.length - 1]?.pct ?? null, bestWeek: best?.weekStart ?? null };
}

/** The canvas's trend box: a 312 × 72 view box, 0 % at y 66 and 100 % at y 8, the area closed at y 70. */
export const TREND_BOX = { width: 312, height: 72 } as const;

/**
 * The trend's line and the area under it, as SVG points on `TREND_BOX` (TR-57). The weeks run from x 6 to 306, inset
 * so the round caps are never clipped, and the band keeps the honest 0–100 domain. Only weeks with a number are
 * drawn, each at its own week's x: a week with nothing due used to be drawn as 0 %. Null below two such weeks, since
 * one point is no line.
 */
export function trendPolylines(points: readonly { pct: number | null }[]): { line: string; area: string } | null {
  const x = (i: number) => (points.length > 1 ? 6 + i * (300 / (points.length - 1)) : 6).toFixed(1);
  const y = (pct: number) => (66 - (Math.max(0, Math.min(100, pct)) / 100) * 58).toFixed(1);
  const drawn = points.flatMap((p, i) => (p.pct === null ? [] : [{ x: x(i), y: y(p.pct) }]));
  if (drawn.length < 2) return null;
  const line = drawn.map((p) => `${p.x},${p.y}`).join(' ');
  return { line, area: `${drawn[0].x},70 ${line} ${drawn[drawn.length - 1].x},70` };
}

/**
 * The value of the latest done or minimum log before `date` that has one: the log sheet's "Last time" suggestion
 * (TR-44). A 0 is a value; a log without one (done with "No value", a skip) is passed over.
 */
export function lastValue(logs: Iterable<Log>, activityId: string, date: DateKey): number | null {
  let last: Log | null = null;
  for (const l of logs) {
    if (l.activityId !== activityId || !isHit(l.state) || typeof l.value !== 'number' || !Number.isFinite(l.value)) continue;
    if (isBefore(l.date, date) && (!last || isBefore(last.date, l.date))) last = l;
  }
  return last?.value ?? null;
}
