/**
 * The advanced stats (TR-97), pure: the activities compared, the year as 12 months of miniature grids, the weekly
 * average of the values logged, and the best and the lowest month. They cover the last 12 months, the month of today
 * included, and every number comes from the definitions the rest of the app uses: `consistency` over scheduled days
 * (whole weeks for a number of times a week), Month's own grid for each month (`buildMonthGrid`), the months
 * `bestMonth` ranks, and no archived activity in any of it (`countsInTotals`). The screen keeps them back until Stats
 * shows its own numbers (`tooEarly`). Streaks, when they are on, come from the engine (`streak`).
 */
import { addDays, consistency, isBefore, isHit, isSameOrBefore, monthRange, parseKey, startOfWeek, streak, type Activity, type Consistency, type DateKey, type Log, type LogLookup, type Streak } from '../engine';
import { buildMonthGrid, shiftMonth, type MonthGrid } from '../ui/month/gridModel';
import { countsInTotals, rankedMonths, type MonthPoint } from './statsModel';

/** How many months the advanced stats cover, the month of today being the last. */
export const YEAR_MONTHS = 12;

/** The months the advanced stats cover, oldest first. */
export function yearMonths(today: DateKey): { y: number; m: number }[] {
  const { y, m } = parseKey(today);
  return Array.from({ length: YEAR_MONTHS }, (_, i) => shiftMonth(y, m, i - (YEAR_MONTHS - 1)));
}

export interface ComparedActivity {
  activity: Activity;
  /** Over the 12 months, up to today. */
  consistency: Consistency;
  /** Its streak, when streaks are on. */
  streak: Streak | null;
}

/**
 * The activities in the totals side by side: each one's consistency over the 12 months, the highest first and those
 * with nothing due yet last, in the app's order among equals. `grace` is the number of grace days when streaks are
 * on, null when they are off.
 */
export function compareActivities(activities: readonly Activity[], today: DateKey, L: LogLookup, grace: number | null = null): ComparedActivity[] {
  const months = yearMonths(today);
  const from = monthRange(months[0].y, months[0].m).first;
  const to = monthRange(months[YEAR_MONTHS - 1].y, months[YEAR_MONTHS - 1].m).last;
  return activities
    .filter(countsInTotals)
    .map((activity) => ({ activity, consistency: consistency(activity, from, to, today, L), streak: grace === null ? null : streak(activity, today, L, grace) }))
    .sort((a, b) => (b.consistency.pct ?? -1) - (a.consistency.pct ?? -1));
}

/** One month of the year: Month's own grid for it. */
export interface YearMonth {
  y: number;
  m: number;
  grid: MonthGrid;
}

/** The year as 12 months of grids, oldest first: what Month shows for each, row for row and day for day. */
export function yearHeatmap(activities: Activity[], today: DateKey, L: LogLookup): YearMonth[] {
  return yearMonths(today).map(({ y, m }) => ({ y, m, grid: buildMonthGrid(activities, y, m, today, L) }));
}

/** How many whole weeks the weekly average of values looks back over. */
export const VALUE_WEEKS = 12;

export interface WeeklyValue {
  activity: Activity;
  /** The values logged over `weeks` whole weeks, per week. */
  perWeek: number;
  weeks: number;
}

/**
 * The weekly average of a Minutes or An amount activity (TR-97): what its done and minimum days logged over its last
 * whole Monday-to-Sunday weeks, `VALUE_WEEKS` at most, divided by how many weeks those are. A week counts when it
 * lies whole inside the activity's dates and is over: the week it started in midway and the week still running are
 * left out, and a week with nothing logged counts as 0. An activity with no such week, or with no value in them, has
 * no average. Only activities in the totals, in the app's order.
 */
export function weeklyValues(activities: readonly Activity[], logs: Iterable<Log>, today: DateKey): WeeklyValue[] {
  const thisMonday = startOfWeek(today);
  const ranges = new Map<string, { from: DateKey; to: DateKey; weeks: number }>();
  for (const a of activities) {
    if (!countsInTotals(a) || a.record === 'check') continue;
    let weeks = 0;
    let from: DateKey | null = null;
    let to: DateKey | null = null;
    for (let i = 1; i <= VALUE_WEEKS; i++) {
      const monday = addDays(thisMonday, -7 * i);
      const sunday = addDays(monday, 6);
      if (isBefore(monday, a.start) || (a.end && isBefore(a.end, sunday))) continue;
      weeks++;
      from = monday;
      to = to ?? sunday;
    }
    if (from && to) ranges.set(a.id, { from, to, weeks });
  }
  const sums = new Map<string, number>();
  for (const l of logs) {
    const range = ranges.get(l.activityId);
    if (!range || !isHit(l.state) || typeof l.value !== 'number' || !Number.isFinite(l.value)) continue;
    if (!isSameOrBefore(range.from, l.date) || !isSameOrBefore(l.date, range.to)) continue;
    sums.set(l.activityId, (sums.get(l.activityId) ?? 0) + l.value);
  }
  return activities.flatMap((activity) => {
    const range = ranges.get(activity.id);
    const sum = sums.get(activity.id);
    return range && sum !== undefined ? [{ activity, perWeek: sum / range.weeks, weeks: range.weeks }] : [];
  });
}

export interface MonthExtremes {
  /** Stats' best month. */
  best: MonthPoint | null;
  /** The lowest of the months that are over, only when it is lower than the best. */
  lowest: MonthPoint | null;
}

/**
 * The best and the lowest month of the 12 (TR-97), among the months `bestMonth` ranks: those with enough sessions.
 * The best is Stats' own. The lowest is never the month still running, whose number can still change, and there is
 * none when no month is lower than the best: one month ranked, or every month the same.
 */
export function monthExtremes(activities: Activity[], today: DateKey, L: LogLookup): MonthExtremes {
  const ranked = rankedMonths(activities, today, L, YEAR_MONTHS);
  const now = parseKey(today);
  let best: MonthPoint | null = null;
  let lowest: MonthPoint | null = null;
  for (const month of ranked) {
    if (!best || month.pct > best.pct) best = month;
    if ((month.y !== now.y || month.m !== now.m) && (!lowest || month.pct < lowest.pct)) lowest = month;
  }
  return { best, lowest: best && lowest && lowest.pct < best.pct ? lowest : null };
}
