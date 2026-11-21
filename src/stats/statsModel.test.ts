import { describe, expect, it } from 'vitest';
import { addDays, type Activity, type Log, type LogLookup, type LogState } from '../engine';
import { bestMonth, lastValue, loggedDays, MIN_LOGGED_DAYS, monthStats, weekdayPattern, weeklyTrend } from './statsModel';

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
