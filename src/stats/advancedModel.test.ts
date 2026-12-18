/**
 * The advanced stats (TR-97): every number from the definitions the rest of the app uses. The activities compared
 * over the last 12 months, the year as Month's own grid for each month, the weekly average of the values logged, and
 * the best and the lowest month, with no archived activity in any of them.
 */
import { describe, expect, it } from 'vitest';
import { addDays, aggregate, consistency, eachDay, monthRange, streak, weekday, type Activity, type Log, type LogLookup, type LogState } from '../engine';
import { buildMonthGrid } from '../ui/month/gridModel';
import { compareActivities, monthExtremes, VALUE_WEEKS, weeklyValues, YEAR_MONTHS, yearHeatmap, yearMonths } from './advancedModel';
import { bestMonth, rankedMonths } from './statsModel';

/** Thursday 27 August 2026. */
const TODAY = '2026-08-27';
const T = (o: number) => addDays(TODAY, o);
const mk = (id: string, start: string, freq: Activity['freq'] = { type: 'daily' }, extra: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'star', color: 'accent', record: 'check', start, end: null, freq, ...extra });
const lookup = (fn: (id: string, date: string) => LogState | null): LogLookup => fn;
/** A done day for `id` wherever `on` says so, up to yesterday. */
const doneWhen = (on: (id: string, date: string) => boolean) => lookup((id, d) => (d < TODAY && on(id, d) ? 'done' : null));

describe('the 12 months the advanced stats cover (TR-97)', () => {
  it('are the month of today and the 11 before it, oldest first, across a new year', () => {
    expect(YEAR_MONTHS).toBe(12);
    const months = yearMonths(TODAY);
    expect(months).toHaveLength(12);
    expect([months[0], months[4], months[11]]).toEqual([{ y: 2025, m: 9 }, { y: 2026, m: 1 }, { y: 2026, m: 8 }]);
    expect(yearMonths('2027-01-01')[11]).toEqual({ y: 2027, m: 1 });
    expect(yearMonths('2027-01-01')[0]).toEqual({ y: 2026, m: 2 });
  });
});

describe('the activities compared (TR-97)', () => {
  const walk = mk('walk', T(-100));
  const read = mk('read', T(-100), { type: 'perWeek', times: 3 });
  const pill = mk('pill', T(-40), { type: 'everyN', n: 2 });
  const fresh = mk('fresh', TODAY); // due for the first time today: nothing to count yet
  const gone = mk('gone', T(-100), { type: 'daily' }, { archived: true, archivedOn: T(-5) });
  // Walk on even days of the month, Read every Monday, Wednesday and Friday, the pill on every day it was due.
  const L = doneWhen((id, d) => (id === 'walk' ? Number(d.slice(8)) % 2 === 0 : id === 'read' ? [1, 3, 5].includes(weekday(d)) : true));
  const from = '2025-09-01';

  it("gives each one the engine's consistency over the 12 months, the highest first and nothing due yet last", () => {
    const rows = compareActivities([walk, read, pill, fresh, gone], TODAY, L);
    expect(rows.map((r) => r.activity.id)).toEqual(['pill', 'read', 'walk', 'fresh']);
    for (const r of rows) expect(r.consistency, r.activity.id).toEqual(consistency(r.activity, from, '2026-08-31', TODAY, L));
    expect(rows.map((r) => r.consistency.pct)).toEqual([100, 98, 49, null]);
    expect(rows.every((r) => r.streak === null)).toBe(true);
  });
  it('keeps the order of the app among activities with the same number', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((id) => mk(id, T(-10)));
    expect(compareActivities([c, a, b], TODAY, doneWhen(() => true)).map((r) => r.activity.id)).toEqual(['c', 'a', 'b']);
  });
  it('leaves an archived activity out, as every total does', () => {
    expect(compareActivities([gone], TODAY, L)).toEqual([]);
  });
  it('counts a number of times a week in whole weeks, each week once: the year is the sum of its months', () => {
    const year = compareActivities([read], TODAY, L)[0].consistency;
    const months = yearMonths(TODAY).map(({ y, m }) => consistency(read, monthRange(y, m).first, monthRange(y, m).last, TODAY, L));
    expect(year).toEqual(aggregate(months));
    expect(year.expected).toBeGreaterThan(30);
  });
  it("adds each one's streak when streaks are on, with the grace days chosen", () => {
    const missedOnce = lookup((id, d) => (d < TODAY && d !== T(-4) ? 'done' : null));
    for (const grace of [0, 1, 2]) {
      for (const row of compareActivities([walk, read], TODAY, missedOnce, grace)) expect(row.streak, `${row.activity.id}, grace ${grace}`).toEqual(streak(row.activity, TODAY, missedOnce, grace));
    }
    expect(compareActivities([walk], TODAY, missedOnce, 0)[0].streak).toEqual({ count: 3, unit: 'days' });
    expect(compareActivities([walk], TODAY, missedOnce, 1)[0].streak).toEqual({ count: 99, unit: 'days' });
  });
});

describe('the year as 12 months of grids (TR-97)', () => {
  const acts = [mk('walk', '2025-11-10'), mk('read', '2026-01-05', { type: 'perWeek', times: 2 }), mk('gone', '2025-09-01', { type: 'daily' }, { archived: true })];
  const L = doneWhen((id, d) => d >= (id === 'walk' ? '2025-11-10' : '2026-01-05') && Number(d.slice(8)) % 3 !== 0);
  it("is Month's own grid for each month, row for row and day for day, without the archived", () => {
    const year = yearHeatmap(acts, TODAY, L);
    expect(year.map(({ y, m }) => ({ y, m }))).toEqual(yearMonths(TODAY));
    for (const { y, m, grid } of year) expect(grid, `${y}-${m}`).toEqual(buildMonthGrid(acts, y, m, TODAY, L));
    expect(year[0].grid.rows.map((r) => r.activity.id)).toEqual(['walk', 'read']);
    // Before an activity starts its days are off days, and the month has no number.
    expect(year[0].grid.overall.pct).toBeNull();
    expect(year[0].grid.rows[0].cells.every((c) => c.state === 'none')).toBe(true);
    expect(year[11].grid.todayIndex).toBe(26);
    expect(year[10].grid.todayIndex).toBe(-1);
  });
  it('builds in well under 200 ms for 7 activities with a year of history', () => {
    const FREQS: Activity['freq'][] = [{ type: 'daily' }, { type: 'everyN', n: 2 }, { type: 'everyN', n: 3, anchor: 'relative' }, { type: 'weekdays', days: [1, 3, 5] }, { type: 'perWeek', times: 3 }, { type: 'cycle', steps: [{ label: 'A' }, { label: 'B' }, { label: 'Rest', rest: true }] }, { type: 'cycle', anchor: 'relative', steps: [{ label: 'A' }, { label: 'B' }, { label: 'Rest', rest: true }] }];
    const seven = FREQS.map((freq, i) => mk(`a${i}`, T(-365), freq));
    const map = new Map<string, LogState>();
    for (const a of seven) for (const d of eachDay(a.start, T(-1))) if ((d.charCodeAt(9) + a.id.charCodeAt(1)) % 5) map.set(`${a.id}|${d}`, d.endsWith('7') ? 'min' : 'done');
    const times: number[] = [];
    for (let run = 0; run < 9; run++) {
      const fresh: LogLookup = (id, d) => map.get(`${id}|${d}`) ?? null; // a new lookup: nothing kept from the run before
      const t0 = performance.now();
      const year = yearHeatmap(seven, TODAY, fresh);
      times.push(performance.now() - t0);
      expect(year.reduce((n, month) => n + month.grid.rows.reduce((cells, r) => cells + r.cells.length, 0), 0)).toBe(7 * 365);
    }
    expect(times.sort((a, b) => a - b)[4]).toBeLessThan(200);
  });
});

describe('the weekly average of the values logged (TR-97)', () => {
  // The running week starts on Monday 24 August; the 12 whole weeks before it run from Monday 1 June to Sunday 23 August.
  const log = (activityId: string, date: string, value: number | null, state: LogState = 'done'): Log => ({ activityId, date, state, value });
  const run = mk('run', '2026-01-01', { type: 'daily' }, { record: 'minutes' });
  const pages = mk('pages', '2026-08-05', { type: 'perWeek', times: 3 }, { record: 'amount', unit: 'pages' }); // a Wednesday

  it('divides what was logged over the last 12 whole weeks by 12, the week still running left out', () => {
    expect(VALUE_WEEKS).toBe(12);
    const logs = [log('run', '2026-06-01', 30), log('run', '2026-07-15', 45, 'min'), log('run', '2026-08-23', 45), log('run', '2026-08-24', 500), log('run', '2026-05-31', 500)];
    expect(weeklyValues([run], logs, TODAY)).toEqual([{ activity: run, perWeek: 10, weeks: 12 }]);
  });
  it('counts only the weeks an activity covers whole: not the week it started in midway, nor one after its end', () => {
    // Started on Wednesday 5 August: its whole weeks are those of the 10th and the 17th.
    const logs = [log('pages', '2026-08-06', 100), log('pages', '2026-08-11', 20), log('pages', '2026-08-20', 10)];
    expect(weeklyValues([pages], logs, TODAY)).toEqual([{ activity: pages, perWeek: 15, weeks: 2 }]);
    const ended = { ...run, end: '2026-06-17' }; // a Wednesday: the weeks of 1 and 8 June are whole
    expect(weeklyValues([ended], [log('run', '2026-06-02', 30), log('run', '2026-06-16', 100)], TODAY)).toEqual([{ activity: ended, perWeek: 15, weeks: 2 }]);
  });
  it('counts a week with nothing logged as 0, and takes 0 as a value', () => {
    expect(weeklyValues([run], [log('run', '2026-08-23', 0)], TODAY)).toEqual([{ activity: run, perWeek: 0, weeks: 12 }]);
  });
  it('has no average with no value in those weeks, for a skip, for a log with no value, and for a check', () => {
    expect(weeklyValues([run], [log('run', '2026-08-20', null), log('run', '2026-08-19', 40, 'skip'), log('run', '2026-08-25', 30)], TODAY)).toEqual([]);
    expect(weeklyValues([mk('walk', '2026-01-01')], [log('walk', '2026-08-20', 30)], TODAY)).toEqual([]);
    expect(weeklyValues([{ ...pages, start: '2026-08-18' }], [log('pages', '2026-08-20', 30)], TODAY)).toEqual([]); // no whole week yet
  });
  it('leaves an archived activity out, and keeps the order of the app', () => {
    const logs = [log('run', '2026-08-20', 12), log('pages', '2026-08-20', 24), log('gone', '2026-08-20', 99)];
    const gone = mk('gone', '2026-01-01', { type: 'daily' }, { record: 'minutes', archived: true });
    expect(weeklyValues([pages, gone, run], logs, TODAY).map((v) => [v.activity.id, v.perWeek])).toEqual([['pages', 12], ['run', 1]]);
  });
});

describe('the best and the lowest month (TR-97)', () => {
  const walk = mk('walk', '2026-04-01');
  // April done whole, May two days in three, June every other day, July whole, and August, still running, one day in four.
  const L = doneWhen((_, d) => {
    const [month, day] = [Number(d.slice(5, 7)), Number(d.slice(8))];
    return month === 4 || month === 7 ? true : month === 5 ? day % 3 !== 0 : month === 6 ? day % 2 === 0 : day % 4 === 0;
  });

  it("names Stats' best month, and the lowest of the months that are over", () => {
    const { best, lowest } = monthExtremes([walk], TODAY, L);
    expect(best).toEqual(bestMonth([walk], TODAY, L));
    expect(best).toMatchObject({ y: 2026, m: 7, pct: 100 });
    expect(lowest).toMatchObject({ y: 2026, m: 6, pct: 50 });
    // August is lower still, but it is not over: its number can still change.
    expect(rankedMonths([walk], TODAY, L).find((p) => p.m === 8)?.pct).toBe(23);
  });
  it('names no lowest month when none is lower than the best: one month ranked, or every month the same', () => {
    const always = doneWhen(() => true);
    expect(monthExtremes([walk], TODAY, always)).toMatchObject({ best: { m: 8, pct: 100 }, lowest: null });
    const june = mk('june', '2026-06-01', { type: 'daily' }, { end: '2026-06-30' });
    expect(monthExtremes([june], TODAY, L)).toMatchObject({ best: { m: 6, pct: 50 }, lowest: null });
    expect(monthExtremes([mk('new', TODAY)], TODAY, L)).toEqual({ best: null, lowest: null });
  });
  it('ranks the months the best month ranks: one with too few sessions is neither', () => {
    // Three days in March, none done: too few sessions to be the lowest, as they are too few to be the best.
    const march = mk('walk', '2026-03-29');
    const ranked = rankedMonths([march], TODAY, L);
    expect(ranked.map((p) => p.m)).toEqual([8, 7, 6, 5, 4]);
    expect(monthExtremes([march], TODAY, L).lowest).toMatchObject({ m: 6 });
    expect(bestMonth([march], TODAY, L)).toEqual(ranked.find((p) => p.m === 7));
  });
});
