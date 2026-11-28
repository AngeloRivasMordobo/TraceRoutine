/**
 * Pure statistics (TR-55 … TR-57): month consistency, best month, weekday pattern, 12-week trend.
 * Every number comes from the engine's definition of expected/hit, and every total leaves archived activities out
 * (`countsInTotals`), so Stats and the grid always agree.
 */
import { addDays, aggregate, consistency, countedRange, isBefore, isDue, isHit, monthRange, parseKey, startOfWeek, weekday, type Activity, type Consistency, type DateKey, type Log, type LogLookup, type LogState } from '../engine';
import { shiftMonth } from '../ui/month/gridModel';

export const MIN_DAYS_FOR_PATTERNS = 14;
export const MIN_WEEKS_FOR_TREND = 2;
/** Days with a log before Stats shows a number, as its empty state promises: "A week of logs" (TR-117). */
export const MIN_LOGGED_DAYS = 7;

/** How many different days carry a log: done, the minimum or a skip, of any activity. Two logs on one day are one day. */
export function loggedDays(logs: Iterable<Log>): number {
  const days = new Set<DateKey>();
  for (const l of logs) days.add(l.date);
  return days.size;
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
}

/**
 * Stats' month: a row for every activity in the totals and for an archived one with something due that month, and
 * the month's number, which leaves the archived rows out (`monthOverall`).
 */
export function monthStats(activities: Activity[], y: number, m: number, today: DateKey, L: LogLookup): { rows: MonthRow[]; overall: Consistency } {
  const { first, last } = monthRange(y, m);
  const rows = activities
    .map((activity) => ({ activity, consistency: consistency(activity, first, last, today, L), done: doneDays(activity, first, last, today, L) }))
    .filter((r) => r.consistency.expected > 0 || countsInTotals(r.activity));
  // Every activity in the totals has its row, so these are monthOverall's numbers, without working them out again.
  return { rows, overall: aggregate(rows.filter((r) => countsInTotals(r.activity)).map((r) => r.consistency)) };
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

/** Best month over the last `monthsBack` months (only months with something expected). */
export function bestMonth(activities: Activity[], today: DateKey, L: LogLookup, monthsBack = 12): MonthPoint | null {
  const { y, m } = parseKey(today);
  let best: MonthPoint | null = null;
  for (let i = 0; i < monthsBack; i++) {
    const ym = shiftMonth(y, m, -i);
    const { first, last } = monthRange(ym.y, ym.m);
    const c = aggregate(activities.map((a) => consistency(a, first, last, today, L)));
    if (c.pct === null || c.expected < 5) continue;
    if (!best || c.pct > best.pct) best = { y: ym.y, m: ym.m, pct: c.pct, expected: c.expected };
  }
  return best;
}

export interface WeekdayPattern {
  /** index 0 = Sunday … 6 = Saturday */
  perDay: { expected: number; hits: number; pct: number | null }[];
  best: number | null;
  worst: number | null;
  enough: boolean;
  dueDays: number;
}

/** Best/worst weekday over the last `days` days, counting only days that were due (calendar rules and hits/misses per day). */
export function weekdayPattern(activities: Activity[], today: DateKey, L: LogLookup, days = 90): WeekdayPattern {
  const perDay = Array.from({ length: 7 }, () => ({ expected: 0, hits: 0, pct: null as number | null }));
  let dueDays = 0;
  for (let i = 1; i <= days; i++) {
    const d = addDays(today, -i);
    for (const a of activities) {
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
  return { perDay, best: enough && ranked.length ? ranked[0].i : null, worst: enough && ranked.length > 1 ? ranked[ranked.length - 1].i : null, enough, dueDays };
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
