import { describe, expect, it } from 'vitest';
import { addDays, NO_LOGS, type Activity, type Log, type LogLookup, type LogState } from '../engine';
import { bestMonth, lastValue, loggedDays, MIN_LOGGED_DAYS, monthStats, trendPolylines, weekdayPattern, weeklyTrend, withHistoryEnd } from './statsModel';

const TODAY = '2026-08-27';
const T = (o: number) => addDays(TODAY, o);
const daily = (id: string, start: number): Activity => ({ id, name: id, icon: 'star', color: 'accent', record: 'check', start: T(start), end: null, freq: { type: 'daily' } });
const logs = (fn: (id: string, date: string) => LogState | null): LogLookup => fn;

describe('stats model', () => {
  it('month stats match the engine and skip archived activities without data', () => {
    const a = daily('a', -10);
    const L = logs((_, d) => (d < TODAY ? 'done' : null));
    const s = monthStats([a, { ...daily('old', -100), archived: true, end: T(-60) }], 2026, 8, TODAY, L);
    expect(s.rows.map((r) => r.activity.id)).toEqual(['a']);
    expect(s.overall).toEqual({ hits: 10, expected: 10, pct: 100 });
  });
  it('counts the days actually logged, which a flexible rule can push past its capped hits', () => {
    const flex: Activity = { ...daily('flex', -20), freq: { type: 'perWeek', times: 1 } };
    // Done every day: a 1×/week rule caps hits, the raw count does not. The count starts at
    // the activity's own start (Aug 7), not at the first of the month.
    const L = logs((_, d) => (d <= TODAY ? 'done' : null));
    const s = monthStats([flex], 2026, 8, TODAY, L);
    expect(s.rows[0].done).toBe(21);
    expect(s.rows[0].done).toBeGreaterThan(s.rows[0].consistency.hits);
    // Logged on the 10th and the 20th, but the activity only starts on the 17th.
    const partial = monthStats([daily('a', -10)], 2026, 8, TODAY, logs((_, d) => (d < TODAY && d.endsWith('0') ? 'min' : null)));
    expect(partial.rows[0].done).toBe(1);
  });
  it('finds the best month among months with enough expected days', () => {
    const a = daily('a', -70);
    const L = logs((_, d) => (d >= '2026-07-01' && d <= '2026-07-31' ? 'done' : d < TODAY && d.endsWith('1') ? 'done' : null));
    const best = bestMonth([a], TODAY, L);
    expect(best).toMatchObject({ y: 2026, m: 7, pct: 100 });
  });
  it('weekday pattern counts only due days and needs 14 of them', () => {
    const a: Activity = { ...daily('a', -60), freq: { type: 'weekdays', days: [6, 0] } }; // weekends only
    const L = logs((_, d) => (new Date(d).getUTCDay() === 6 ? 'done' : null)); // Saturdays done, Sundays missed
    const p = weekdayPattern([a], TODAY, L, 60);
    expect(p.enough).toBe(true);
    expect(p.perDay[1].expected).toBe(0); // Monday never counts
    expect(p.best).toBe(6);
    expect(p.worst).toBe(0);
    const few = weekdayPattern([daily('b', -5)], TODAY, L, 60);
    expect(few.enough).toBe(false);
    expect(few.best).toBeNull();
  });
  it('weekly trend has 12 points, marks the current week partial and reports first/last/best', () => {
    const a = daily('a', -90);
    const L = logs((_, d) => (d < '2026-08-01' ? (d.endsWith('3') ? null : 'done') : d < TODAY ? 'done' : null));
    const t = weeklyTrend([a], TODAY, L);
    expect(t.points).toHaveLength(12);
    expect(t.points[11].partial).toBe(true);
    expect(t.points[11].weekStart).toBe('2026-08-24');
    expect(t.enough).toBe(true);
    expect(t.last).toBe(100);
    expect(t.first).not.toBeNull();
    expect(t.bestWeek).not.toBeNull();
  });
});

describe('the 12-week trend (TR-57)', () => {
  // TODAY is a Thursday: its week starts on Monday 2026-08-24, the one before on 2026-08-17.
  const a = daily('a', -20); // due every day since Friday 2026-08-07: four weeks with something due
  it('shows after two weeks with a log, not after two weeks with something due', () => {
    expect(weeklyTrend([a], TODAY, NO_LOGS).enough).toBe(false);
    const thisWeekOnly = weeklyTrend([a], TODAY, logs((_, d) => (d >= '2026-08-24' && d <= TODAY ? 'done' : null)));
    expect(thisWeekOnly.points.filter((p) => p.logged).map((p) => p.weekStart)).toEqual(['2026-08-24']);
    expect(thisWeekOnly.enough).toBe(false);
    // A skip is a log too.
    expect(weeklyTrend([a], TODAY, logs((_, d) => (d === '2026-08-18' || d === '2026-08-25' ? 'skip' : null))).enough).toBe(true);
  });
  it('does not count a log outside the activity\'s dates, or a week with a log and nothing due', () => {
    const late = daily('late', -2); // its start moved after days it had logged
    expect(weeklyTrend([late], TODAY, logs((_, d) => (d < TODAY ? 'done' : null))).points.filter((p) => p.logged)).toHaveLength(1);
    const perWeek: Activity = { ...daily('flex', -20), freq: { type: 'perWeek', times: 2 } };
    // Skipped once in last week and once this week: this week has nothing due yet, so no number.
    const skips = weeklyTrend([perWeek], TODAY, logs((_, d) => (d === '2026-08-18' || d === '2026-08-25' ? 'skip' : null)));
    expect(skips.points.at(-1)).toMatchObject({ logged: true, pct: null });
    expect(skips.enough).toBe(false);
  });

  const week = (pct: number | null) => ({ pct });
  const xs = (line: string) => line.split(' ').map((p) => Number(p.split(',')[0]));
  it('runs 12 full weeks from x 6 to 306, 0 % at y 66 and 100 % at y 8, over an area closed at y 70', () => {
    const shape = trendPolylines(Array.from({ length: 12 }, (_, i) => week(i === 11 ? 100 : 0)));
    expect(shape?.line.split(' ')).toHaveLength(12);
    expect(shape?.line.startsWith('6.0,66.0 ')).toBe(true);
    expect(shape?.line.endsWith(' 306.0,8.0')).toBe(true);
    expect(shape?.area).toBe(`6.0,70 ${shape?.line} 306.0,70`);
  });
  it('leaves out the weeks with no number, each week keeping its own x', () => {
    // Two weeks before the start, a week with nothing due in the middle, and this week with nothing due yet.
    const shape = trendPolylines([null, null, 80, 90, null, 70, 60, 50, 60, 70, 80, null].map(week));
    expect(xs(shape?.line ?? '')).toEqual([2, 3, 5, 6, 7, 8, 9, 10].map((i) => Number((6 + (i * 300) / 11).toFixed(1))));
    // The area starts and ends under the first and last drawn weeks, not at the edges of the box.
    expect(shape?.area.startsWith(`${(6 + 600 / 11).toFixed(1)},70 `)).toBe(true);
    expect(shape?.area.endsWith(` ${(6 + 3000 / 11).toFixed(1)},70`)).toBe(true);
    expect(shape?.line).not.toContain(',66.0'); // no week drawn as 0 %
  });
  it('draws nothing below two weeks with a number', () => {
    expect(trendPolylines([])).toBeNull();
    expect(trendPolylines(Array.from({ length: 12 }, () => week(null)))).toBeNull();
    expect(trendPolylines([...Array.from({ length: 11 }, () => week(null)), week(100)])).toBeNull();
    expect(trendPolylines([week(0), week(0)])?.line).toBe('6.0,66.0 306.0,66.0'); // two weeks at 0 % are a line
  });
});

describe("an archived activity's history ends where it stopped (TR-115)", () => {
  // Every day from October 1, done on the 1st to the 5th, archived on the 16th.
  const run: Activity = { ...daily('run', 0), start: '2026-10-01', archived: true, archivedOn: '2026-10-16' };
  const history: Log[] = ['01', '02', '03', '04', '05'].map((d) => ({ activityId: 'run', date: `2026-10-${d}`, state: 'done' }));
  const L = logs((id, d) => (id === 'run' && history.some((l) => l.date === d) ? 'done' : null));
  const october = (activities: Activity[], today = '2026-10-21') => monthStats(activities, 2026, 10, today, L).rows[0]?.consistency;

  it('reads 5 of 15 in October once archived on the 16th, and is not listed in November', () => {
    const counted = withHistoryEnd([run], history);
    expect(counted[0].end).toBe('2026-10-15');
    expect(october(counted)).toEqual({ hits: 5, expected: 15, pct: 33 });
    expect(monthStats(counted, 2026, 11, '2026-11-10', L).rows).toEqual([]);
    // Without its archive day, every day after it was a miss.
    expect(october([run])).toEqual({ hits: 5, expected: 20, pct: 25 });
    expect(monthStats([run], 2026, 11, '2026-11-10', L).rows).toHaveLength(1);
  });
  it('keeps a log on the archive day itself', () => {
    expect(withHistoryEnd([run], [...history, { activityId: 'run', date: '2026-10-16', state: 'min' }])[0].end).toBe('2026-10-16');
  });
  it('ends one archived before the app kept the day at its last log, and one with no log before its start', () => {
    const legacy: Activity = { ...run, archivedOn: undefined };
    expect(withHistoryEnd([legacy], history)[0].end).toBe('2026-10-05');
    expect(october(withHistoryEnd([legacy], history))).toEqual({ hits: 5, expected: 5, pct: 100 });
    expect(withHistoryEnd([legacy], [])[0].end).toBe('2026-09-30');
    expect(monthStats(withHistoryEnd([legacy], []), 2026, 10, '2026-10-21', NO_LOGS).rows).toEqual([]);
  });
  it('keeps an end that comes first, and the activities that are not archived, as they are', () => {
    const ended: Activity = { ...run, end: '2026-10-10' };
    expect(withHistoryEnd([ended], history)[0]).toBe(ended);
    const active: Activity = { ...run, archived: false, archivedOn: null };
    expect(withHistoryEnd([active], history)[0]).toBe(active);
  });
});

describe('a week of logs before Stats shows a number (TR-117)', () => {
  const log = (activityId: string, date: string, state: LogState = 'done'): Log => ({ activityId, date, state });
  const days = (n: number) => Array.from({ length: n }, (_, i) => log('run', T(-i)));

  it('asks for 7 days, the week its empty state promises', () => {
    expect(MIN_LOGGED_DAYS).toBe(7);
  });
  it('counts days, not logs: two activities logged on the same day are one day', () => {
    expect(loggedDays([log('run', T(-1)), log('read', T(-1)), log('run', T(0))])).toBe(2);
    expect(loggedDays([])).toBe(0);
  });
  it('counts a day logged as the minimum or skipped', () => {
    expect(loggedDays([log('run', T(-2), 'min'), log('run', T(-1), 'skip')])).toBe(2);
  });
  it('is still too early after 6 days, and not after the 7th', () => {
    expect(loggedDays(days(6))).toBeLessThan(MIN_LOGGED_DAYS);
    expect(loggedDays(days(7))).toBeGreaterThanOrEqual(MIN_LOGGED_DAYS);
  });
});

describe('the last value, suggested in the log sheet (TR-44)', () => {
  const log = (date: string, state: LogState, value?: number | null, activityId = 'run'): Log => ({ activityId, date, state, value });
  const history = [
    log(T(-5), 'done', 5),
    log(T(-3), 'min', 0),
    log(T(-2), 'done', null), // done with "No value"
    log(T(-1), 'skip', 9),
    log(T(-1), 'done', 99, 'swim'),
    log(T(0), 'done', 7),
  ];
  it('is the latest done or minimum value before the day, and 0 is a value', () => {
    expect(lastValue(history, 'run', TODAY)).toBe(0);
    expect(lastValue(history, 'run', T(-3))).toBe(5);
    expect(lastValue(history, 'run', T(1))).toBe(7);
  });
  it('passes over logs without a value, skips and other activities, in any order', () => {
    expect(lastValue([...history].reverse(), 'run', TODAY)).toBe(0);
    expect(lastValue([log(T(-2), 'done'), log(T(-1), 'skip', 3)], 'run', TODAY)).toBeNull();
    expect(lastValue(history, 'swim', TODAY)).toBe(99);
    expect(lastValue(history, 'run', T(-5))).toBeNull();
    expect(lastValue([], 'run', TODAY)).toBeNull();
  });
});
