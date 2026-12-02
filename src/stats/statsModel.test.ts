import { describe, expect, it } from 'vitest';
import { addDays, NO_LOGS, weekday, type Activity, type FrequencyRule, type Log, type LogLookup, type LogState } from '../engine';
import { buildMonthGrid } from '../ui/month/gridModel';
import { bestMonth, EXPECTED_FOR_BEST_MONTH, firstLogDay, lastValue, MIN_EXPECTED_FOR_BEST_MONTH, monthOverall, monthStats, statsScope, tooEarly, trendPolylines, WEEK_OF_LOGS, weekdayPattern, weeklyTrend, withHistoryEnd } from './statsModel';

const TODAY = '2026-08-27';
const T = (o: number) => addDays(TODAY, o);
const daily = (id: string, start: number): Activity => ({ id, name: id, icon: 'star', color: 'accent', record: 'check', start: T(start), end: null, freq: { type: 'daily' } });
const logs = (fn: (id: string, date: string) => LogState | null): LogLookup => fn;

describe('stats model', () => {
  it('month stats match the engine and skip archived activities without data', () => {
    const a = daily('a', -10);
    const L = logs((_, d) => (d < TODAY ? 'done' : null));
    const s = monthStats([a, { ...daily('old', -100), archived: true, end: T(-60) }], 2026, 8, TODAY, L, []);
    expect(s.rows.map((r) => r.activity.id)).toEqual(['a']);
    expect(s.overall).toEqual({ hits: 10, expected: 10, pct: 100 });
  });
  it('counts the days actually logged, which a flexible rule can push past its capped hits', () => {
    const flex: Activity = { ...daily('flex', -20), freq: { type: 'perWeek', times: 1 } };
    // Done every day: a 1×/week rule caps hits, the raw count does not. The count starts at
    // the activity's own start (Aug 7), not at the first of the month.
    const L = logs((_, d) => (d <= TODAY ? 'done' : null));
    const s = monthStats([flex], 2026, 8, TODAY, L, []);
    expect(s.rows[0].done).toBe(21);
    expect(s.rows[0].done).toBeGreaterThan(s.rows[0].consistency.hits);
    // Logged on the 10th and the 20th, but the activity only starts on the 17th.
    const partial = monthStats([daily('a', -10)], 2026, 8, TODAY, logs((_, d) => (d < TODAY && d.endsWith('0') ? 'min' : null)), []);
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

describe('the weekday pattern leaves a number of times a week out (TR-56)', () => {
  // Swim three times a week from Monday 3 August 2026, done every Friday, Saturday and Sunday, seen on Monday 30
  // November: every week met. Its other days are available, not required, yet each one counted as missed, so Stats
  // said "You miss most on: Thursday" beside November's 100 %.
  const swim: Activity = { ...daily('swim', 0), start: '2026-08-03', freq: { type: 'perWeek', times: 3 } };
  const weekends = logs((id, d) => (id === 'swim' && [5, 6, 0].includes(weekday(d)) ? 'done' : null));
  it('gives it no due weekday: no best day and no day you miss most', () => {
    expect(monthOverall([swim], 2026, 11, '2026-11-30', weekends).pct).toBe(100);
    const p = weekdayPattern([swim], '2026-11-30', weekends);
    expect(p.perDay.map((d) => d.expected)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(p).toMatchObject({ dueDays: 0, enough: false, best: null, worst: null });
  });
  it("leaves another activity's pattern as it was", () => {
    // Walk, every day since the same Monday, never done on a Tuesday.
    const walk: Activity = { ...daily('walk', 0), start: '2026-08-03' };
    const L = logs((id, d) => (id === 'walk' ? (weekday(d) === 2 ? null : 'done') : weekends(id, d)));
    const alone = weekdayPattern([walk], '2026-11-30', L);
    expect(alone).toMatchObject({ enough: true, worst: 2 });
    expect(weekdayPattern([walk, swim], '2026-11-30', L)).toEqual(alone);
  });
});

describe('the day you miss most is one done less often than the best day (TR-56)', () => {
  // A daily activity since Monday 3 August 2026, seen on Monday 30 November.
  const walk: Activity = { ...daily('walk', 0), start: '2026-08-03' };
  it('names none when every day was done, where it named Saturday, the last of the week', () => {
    const all = weekdayPattern([walk], '2026-11-30', logs(() => 'done'));
    expect(all.perDay.map((d) => d.pct)).toEqual([100, 100, 100, 100, 100, 100, 100]);
    expect(all).toMatchObject({ enough: true, best: 0, worst: null });
  });
  it('names none when every weekday was done as often, below 100 % too', () => {
    // Twelve weeks from Monday 7 September, the first one not done: 11 of 12 on every weekday.
    const since7: Activity = { ...walk, start: '2026-09-07' };
    const tied = weekdayPattern([since7], '2026-11-30', logs((_, d) => (d <= '2026-09-13' ? null : 'done')));
    expect(tied.perDay.map((d) => [d.hits, d.expected])).toEqual(Array.from({ length: 7 }, () => [11, 12]));
    expect(tied).toMatchObject({ enough: true, best: 0, worst: null });
  });
  it('still names the weekday done least often', () => {
    expect(weekdayPattern([walk], '2026-11-30', logs((_, d) => (d === '2026-11-18' ? null : 'done')))).toMatchObject({ best: 0, worst: 3 });
  });
  it('names no best day that was never done', () => {
    // From Sunday 15 November, done every day but Sundays: Sunday is the one weekday due 3 times and was never done,
    // yet the card read "Your best day: Sunday" beside November's 80 % and "You miss most on: –".
    const since15: Activity = { ...walk, start: '2026-11-15' };
    const noSundays = logs((_, d) => (d < '2026-11-30' && weekday(d) !== 0 ? 'done' : null));
    expect(monthOverall([since15], 2026, 11, '2026-11-30', noSundays).pct).toBe(80);
    const p = weekdayPattern([since15], '2026-11-30', noSundays);
    expect(p.perDay.map((d) => [d.hits, d.expected])).toEqual([[0, 3], [2, 2], [2, 2], [2, 2], [2, 2], [2, 2], [2, 2]]);
    expect(p).toMatchObject({ enough: true, best: null, worst: null });
    // Never done since Monday 9 November, skipped on its first day: every weekday 0 of 3, and the card read Sunday too.
    const since9: Activity = { ...walk, start: '2026-11-09' };
    const never = weekdayPattern([since9], '2026-11-30', logs((_, d) => (d === '2026-11-09' ? 'skip' : null)));
    expect(never.perDay.map((d) => [d.hits, d.expected])).toEqual(Array.from({ length: 7 }, () => [0, 3]));
    expect(never).toMatchObject({ enough: true, best: null, worst: null });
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

describe('a number of times a week in Stats and Month: whole weeks, each in the month of its Thursday (TR-157)', () => {
  // Read three times a week from Monday 28 September 2026, Monday to Wednesday, up to Wednesday 2 December. October
  // starts on a Thursday, so its weeks run from Monday 28 September to Sunday 1 November.
  const DEC_2 = '2026-12-02';
  const read: Activity = { ...daily('read', 0), start: '2026-09-28', freq: { type: 'perWeek', times: 3 } };
  const monToWed = logs((_, d) => ([1, 2, 3].includes(weekday(d)) && d <= DEC_2 ? 'done' : null));

  it('reads 100 % in every month for a goal met every week, the same in Stats as in Month', () => {
    // Build 1.0.0 (1) read 80 % for October and 81 % for November, in both.
    for (const m of [10, 11, 12]) {
      const stats = monthStats([read], 2026, m, DEC_2, monToWed, []);
      const month = buildMonthGrid([read], 2026, m, DEC_2, monToWed);
      expect(stats.overall.pct, `2026-${m}`).toBe(100);
      expect(month.rows[0].consistency, `2026-${m}`).toEqual(stats.rows[0].consistency);
      expect(month.overall, `2026-${m}`).toEqual(stats.overall);
    }
  });
  it("counts as the month's sessions the days done in its weeks, days of the month before or after included", () => {
    // October: 15 sessions, 3 of them in September. Its number counts them, so "N sessions" does too.
    expect(monthStats([read], 2026, 10, DEC_2, monToWed, []).rows[0]).toMatchObject({ done: 15, consistency: { hits: 15, expected: 15 } });
    // November leaves Monday 30 November to December, whose week it starts; that week is still running.
    expect(monthStats([read], 2026, 11, DEC_2, monToWed, []).rows[0]).toMatchObject({ done: 12, consistency: { hits: 12, expected: 12 } });
    expect(monthStats([read], 2026, 12, DEC_2, monToWed, []).rows[0]).toMatchObject({ done: 3, consistency: { hits: 3, expected: 3 } });
  });
  it('never counts the running week against you on its Sunday, in Stats, in Month or in the trend', () => {
    // Monday, Wednesday and Friday every week, then only Monday 23 and Wednesday 25 November. Seen on Sunday 29
    // November with nothing logged that day yet, November read 92 % (11 of 12) and the trend's week 67 %, where
    // Saturday read 100 % in both. The week counts whole from Monday 30.
    const L = logs((_, d) => ((d <= '2026-11-22' && [1, 3, 5].includes(weekday(d))) || d === '2026-11-23' || d === '2026-11-25' ? 'done' : null));
    for (const today of ['2026-11-28', '2026-11-29']) {
      expect(monthStats([read], 2026, 11, today, L, []).overall, today).toEqual({ hits: 11, expected: 11, pct: 100 });
      expect(buildMonthGrid([read], 2026, 11, today, L).overall, today).toEqual({ hits: 11, expected: 11, pct: 100 });
      expect(weeklyTrend([read], today, L).points.at(-1), today).toMatchObject({ weekStart: '2026-11-23', partial: true, expected: 2, pct: 100 });
    }
    expect(monthStats([read], 2026, 11, '2026-11-30', L, []).overall).toEqual({ hits: 11, expected: 12, pct: 92 });
  });
  it('makes no month the best one for starting on a Monday', () => {
    // Monday, Wednesday and Friday from Monday 1 June 2026, seen on Friday 27 November: every month is met. Build
    // 1.0.0 (1) named June, the one month of them that starts on a Monday; it is the latest of the best now.
    const run: Activity = { ...daily('run', 0), start: '2026-06-01', freq: { type: 'perWeek', times: 3 } };
    const mwf = logs((_, d) => ([1, 3, 5].includes(weekday(d)) && d <= '2026-11-27' ? 'done' : null));
    for (let m = 6; m <= 11; m++) expect(monthStats([run], 2026, m, '2026-11-27', mwf, []).overall.pct, `2026-${m}`).toBe(100);
    expect(bestMonth([run], '2026-11-27', mwf)).toMatchObject({ y: 2026, m: 11, pct: 100 });
  });
  it('can name a month of four whole weeks the best one, for once a week', () => {
    // Once a week from Monday 28 September 2026, done every Sunday from 4 October to 29 November but 18 October, seen
    // on Monday 30 November: October reads 4 of 5 and November 4 of 4. In whole weeks a once-a-week goal has 4 or 5
    // sessions a month, and the best month asked for 5, so it named October, under November's 100 %.
    expect(MIN_EXPECTED_FOR_BEST_MONTH).toBe(4);
    const once: Activity = { ...daily('once', 0), start: '2026-09-28', freq: { type: 'perWeek', times: 1 } };
    const sundays = logs((_, d) => (weekday(d) === 0 && d >= '2026-10-04' && d <= '2026-11-29' && d !== '2026-10-18' ? 'done' : null));
    expect(monthStats([once], 2026, 10, '2026-11-30', sundays, []).overall).toEqual({ hits: 4, expected: 5, pct: 80 });
    expect(monthStats([once], 2026, 11, '2026-11-30', sundays, []).overall).toEqual({ hits: 4, expected: 4, pct: 100 });
    expect(bestMonth([once], '2026-11-30', sundays)).toEqual({ y: 2026, m: 11, pct: 100, expected: 4 });
    // Every Sunday on the calendar, done all of October's four and four of November's five: October is the best one.
    const sunday: Activity = { ...once, id: 'sunday', freq: { type: 'weekdays', days: [0] } };
    const notOn15 = logs((_, d) => (d !== '2026-11-15' ? 'done' : null));
    expect(bestMonth([sunday], '2026-11-30', notOn15)).toEqual({ y: 2026, m: 10, pct: 100, expected: 4 });
  });
  it("asks a month that can hold more for 5: a daily activity's first four days, or the current month's, are not its best month", () => {
    // Every day from Wednesday 28 October 2026, done up to 4 December but 10 November: October reads 4 of 4 and
    // November 29 of 30. With 4 enough for every month, Stats named October on 1 December, and December (4 of 4 so
    // far) on the 5th, over November's 97 %. Build 1.0.0 (1) asked every month for 5.
    expect(EXPECTED_FOR_BEST_MONTH).toBe(5);
    const walk: Activity = { ...daily('walk', 0), start: '2026-10-28' };
    const L = logs((_, d) => (d >= '2026-10-28' && d <= '2026-12-04' && d !== '2026-11-10' ? 'done' : null));
    expect(monthStats([walk], 2026, 10, '2026-12-01', L, []).overall).toEqual({ hits: 4, expected: 4, pct: 100 });
    expect(bestMonth([walk], '2026-12-01', L)).toEqual({ y: 2026, m: 11, pct: 97, expected: 30 });
    expect(bestMonth([walk], '2026-12-05', L)).toEqual({ y: 2026, m: 11, pct: 97, expected: 30 });
    // Monday, Wednesday and Friday from Friday 23 October: October's 4 of 4 does not beat November's 12 of 13.
    const mwf: Activity = { ...walk, id: 'mwf', start: '2026-10-23', freq: { type: 'weekdays', days: [1, 3, 5] } };
    const notOn11 = logs((_, d) => (d <= '2026-11-30' && d !== '2026-11-11' ? 'done' : null));
    expect(bestMonth([mwf], '2026-12-01', notOn11)).toEqual({ y: 2026, m: 11, pct: 92, expected: 13 });
  });
  it('measures a rule that counts from the last time against the month wherever the last time left it', () => {
    // Every 2 days, counting from the last time, from 1 October 2026, done on the 1st, 10th, 20th and 31st: each run of
    // days it was due ended done, so October reads 4 of 4. Done each time it falls due, a month holds 15 of them, so
    // November, done every other day but skipped on the 14th, is the best month at 93 %.
    const read: Activity = { ...daily('read', 0), start: '2026-10-01', freq: { type: 'everyN', n: 2, anchor: 'relative' } };
    const late = ['2026-10-01', '2026-10-10', '2026-10-20', '2026-10-31'];
    const L = logs((_, d) => {
      if (late.includes(d)) return 'done';
      if (d === '2026-11-14') return 'skip';
      return d >= '2026-11-02' && d <= '2026-11-30' && Number(d.slice(8)) % 2 === 0 ? 'done' : null;
    });
    expect(monthStats([read], 2026, 10, '2026-12-01', L, []).overall).toEqual({ hits: 4, expected: 4, pct: 100 });
    expect(monthStats([read], 2026, 11, '2026-12-01', L, []).overall).toEqual({ hits: 14, expected: 15, pct: 93 });
    expect(bestMonth([read], '2026-12-01', L)).toEqual({ y: 2026, m: 11, pct: 93, expected: 15 });
    // Every 7 days, counting from the last time, from Sunday 2 August, moved to Wednesdays by a late session on 16
    // September: November's four Wednesdays, all done, can be its best month. Wherever the last time leaves it, a month
    // holds 4 of them, though its start's Sundays would put 5 in November.
    const swim: Activity = { ...daily('swim', 0), start: '2026-08-02', freq: { type: 'everyN', n: 7, anchor: 'relative' } };
    const wednesdays = logs((_, d) => ((weekday(d) === 0 && d <= '2026-09-06') || (weekday(d) === 3 && d >= '2026-09-16' && d <= '2026-11-25') ? 'done' : null));
    expect(monthStats([swim], 2026, 11, '2026-11-30', wednesdays, []).overall).toEqual({ hits: 4, expected: 4, pct: 100 });
    expect(bestMonth([swim], '2026-11-30', wednesdays)).toEqual({ y: 2026, m: 11, pct: 100, expected: 4 });
  });
  it('keeps the 12-week trend of whole weeks, and a first week from a Saturday expects only its two days', () => {
    // From Saturday 8 August (TODAY is Thursday 27 August): done that Saturday, three times the next week, twice the
    // one after and on Monday of this week.
    const swim: Activity = { ...daily('swim', 0), start: '2026-08-08', freq: { type: 'perWeek', times: 3 } };
    const done = ['2026-08-08', '2026-08-10', '2026-08-12', '2026-08-14', '2026-08-18', '2026-08-20', '2026-08-24'];
    const t = weeklyTrend([swim], TODAY, logs((_, d) => (done.includes(d) ? 'done' : null)));
    expect(t.points.slice(-4).map((p) => [p.weekStart, p.expected, p.pct])).toEqual([
      ['2026-08-03', 2, 50], // Saturday and Sunday: it expected 3 sessions of those two days (33 %)
      ['2026-08-10', 3, 100],
      ['2026-08-17', 3, 67],
      ['2026-08-24', 1, 100], // still running
    ]);
    expect(t.points.slice(0, -4).map((p) => p.pct)).toEqual(Array.from({ length: 8 }, () => null));
  });
});

describe("an archived activity's history ends where it stopped (TR-115)", () => {
  // Every day from October 1, done on the 1st to the 5th, archived on the 16th.
  const run: Activity = { ...daily('run', 0), start: '2026-10-01', archived: true, archivedOn: '2026-10-16' };
  const history: Log[] = ['01', '02', '03', '04', '05'].map((d) => ({ activityId: 'run', date: `2026-10-${d}`, state: 'done' }));
  const L = logs((id, d) => (id === 'run' && history.some((l) => l.date === d) ? 'done' : null));
  const october = (activities: Activity[], today = '2026-10-21') => monthStats(activities, 2026, 10, today, L, history).rows[0]?.consistency;

  it('reads 5 of 15 in October once archived on the 16th, and is not listed in November', () => {
    const counted = withHistoryEnd([run], history);
    expect(counted[0].end).toBe('2026-10-15');
    expect(october(counted)).toEqual({ hits: 5, expected: 15, pct: 33 });
    expect(monthStats(counted, 2026, 11, '2026-11-10', L, history).rows).toEqual([]);
    // Without its archive day, every day after it was a miss.
    expect(october([run])).toEqual({ hits: 5, expected: 20, pct: 25 });
    expect(monthStats([run], 2026, 11, '2026-11-10', L, history).rows).toHaveLength(1);
  });
  it('keeps a log on the archive day itself', () => {
    expect(withHistoryEnd([run], [...history, { activityId: 'run', date: '2026-10-16', state: 'min' }])[0].end).toBe('2026-10-16');
  });
  it('ends one archived before the app kept the day at its last log, and one with no log before its start', () => {
    const legacy: Activity = { ...run, archivedOn: undefined };
    expect(withHistoryEnd([legacy], history)[0].end).toBe('2026-10-05');
    expect(october(withHistoryEnd([legacy], history))).toEqual({ hits: 5, expected: 5, pct: 100 });
    expect(withHistoryEnd([legacy], [])[0].end).toBe('2026-09-30');
    expect(monthStats(withHistoryEnd([legacy], []), 2026, 10, '2026-10-21', NO_LOGS, []).rows).toEqual([]);
  });
  it('keeps an end that comes first, and the activities that are not archived, as they are', () => {
    const ended: Activity = { ...run, end: '2026-10-10' };
    expect(withHistoryEnd([ended], history)[0]).toBe(ended);
    const active: Activity = { ...run, archived: false, archivedOn: null };
    expect(withHistoryEnd([active], history)[0]).toBe(active);
  });
});

describe('archived activities are out of every total (TR-115, TR-53, TR-55)', () => {
  // QA's October 2026 on Android: four active activities, and TwoWeek, archived on the 10th with 5 of 5 done.
  const today = '2026-10-21';
  const act = (id: string, start: string, freq: FrequencyRule, extra: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'star', color: 'accent', record: 'check', start, end: null, freq, ...extra });
  const train = act('Train', today, { type: 'daily' }); // 1 of 1
  const trendQA = act('TrendQA', '2026-10-14', { type: 'daily' }); // 7 of 7, today still pending
  const weekend = act('Weekend', '2026-10-10', { type: 'weekdays', days: [6, 0] }); // 0 of 4
  const pastBest = act('PastBest', '2026-09-01', { type: 'daily' }, { end: '2026-09-30' }); // 0 of 0
  const twoWeek = act('TwoWeek', '2026-10-01', { type: 'everyN', n: 2 }, { archived: true, archivedOn: '2026-10-10' }); // 5 of 5
  const history: Log[] = [
    { activityId: 'Train', date: today, state: 'done' },
    ...['14', '15', '16', '17', '18', '19', '20'].map((d): Log => ({ activityId: 'TrendQA', date: `2026-10-${d}`, state: 'done' })),
    ...['01', '03', '05', '07', '09'].map((d): Log => ({ activityId: 'TwoWeek', date: `2026-10-${d}`, state: 'done' })),
  ];
  const L = logs((id, d) => history.find((l) => l.activityId === id && l.date === d)?.state ?? null);
  /** The activities as the store holds them, which Month reads, and as Stats counts them. */
  const stored = [train, trendQA, weekend, pastBest, twoWeek];
  const counted = withHistoryEnd(stored, history);

  it('reads 67 % for October on Stats and on Month, where counting TwoWeek made Stats read 76 %', () => {
    const october = monthStats(counted, 2026, 10, today, L, history);
    expect(october.rows.map((r) => [r.activity.id, r.consistency.hits, r.consistency.expected])).toEqual([
      ['Train', 1, 1],
      ['TrendQA', 7, 7],
      ['Weekend', 0, 4],
      ['PastBest', 0, 0],
      ['TwoWeek', 5, 5],
    ]);
    expect(october.overall).toEqual({ hits: 8, expected: 12, pct: 67 });
    // Month's number, worked out on its own and by the grid.
    expect(monthOverall(stored, 2026, 10, today, L)).toEqual(october.overall);
    expect(buildMonthGrid(stored, 2026, 10, today, L).overall).toEqual(october.overall);
  });
  it('still lists the archived activity, with its own number, in the months it was active', () => {
    const row = monthStats(counted, 2026, 10, today, L, history).rows.find((r) => r.activity.id === 'TwoWeek');
    expect(row).toMatchObject({ consistency: { hits: 5, expected: 5, pct: 100 }, done: 5 });
    expect(monthStats(counted, 2026, 11, '2026-11-10', L, history).rows.map((r) => r.activity.id)).not.toContain('TwoWeek');
  });
  it('gives Stats and Month the same number for every month, archived or brought back', () => {
    const back = stored.map((a) => (a.id === 'TwoWeek' ? { ...a, archived: false, archivedOn: null } : a));
    for (const activities of [stored, back]) {
      for (let m = 6; m <= 12; m++) {
        const stats = monthStats(withHistoryEnd(activities, history), 2026, m, today, L, history).overall;
        expect(monthOverall(activities, 2026, m, today, L), `month ${m}`).toEqual(stats);
        expect(buildMonthGrid(activities, 2026, m, today, L).overall, `month ${m}`).toEqual(stats);
      }
    }
    // Brought back, TwoWeek counts again, and its due days since the 11th (11, 13, 15, 17 and 19) are misses.
    expect(monthOverall(back, 2026, 10, today, L)).toEqual({ hits: 13, expected: 22, pct: 59 });
  });
  it("leaves it out of the best month, the weekday pattern and the trend, and shows it alone once picked", () => {
    expect(statsScope(counted, null).map((a) => a.id)).toEqual(['Train', 'TrendQA', 'Weekend', 'PastBest']);
    expect(statsScope(counted, 'TwoWeek').map((a) => a.id)).toEqual(['TwoWeek']);
    expect(statsScope(counted, 'Weekend').map((a) => a.id)).toEqual(['Weekend']);
    // The best month agrees with the big number: October at 67 %, not the 76 % that counted TwoWeek.
    expect(bestMonth(statsScope(counted, null), today, L)).toMatchObject({ y: 2026, m: 10, pct: 67 });
  });
});

describe('a week of logs before Stats shows a number (TR-117)', () => {
  const log = (activityId: string, date: string, state: LogState = 'done'): Log => ({ activityId, date, state });
  const lookupOf = (list: Log[]): LogLookup => (id, d) => list.find((l) => l.activityId === id && l.date === d)?.state ?? null;
  const first = (activities: Activity[], list: Log[], today = TODAY) => firstLogDay(activities, list, today, lookupOf(list));
  const early = (activities: Activity[], list: Log[], today = TODAY) => tooEarly(activities, list, today, lookupOf(list));
  const run = daily('run', -30);
  /** An activity of `freq` from Monday 3 August. */
  const since3 = (id: string, freq: FrequencyRule): Activity => ({ ...run, id, start: '2026-08-03', freq });

  it("waits 7 calendar days, the first log's included: the week its empty state promises", () => {
    expect(WEEK_OF_LOGS).toBe(7);
    expect(early([run], [])).toBe(true);
    // One log and nothing since: too early on its day and the 5 after it, the numbers from the 7th.
    expect(early([run], [log('run', T(-5))])).toBe(true);
    expect(early([run], [log('run', T(-6))])).toBe(false);
  });
  it('counts calendar days, not days with a log: Monday, Wednesday and Friday show the numbers on the first Sunday', () => {
    // Done on each due day from Monday 17 August. Waiting for 7 days with a log, the numbers came in the third week.
    const mwf = { ...since3('mwf', { type: 'weekdays', days: [1, 3, 5] }), start: '2026-08-17' };
    const done = ['2026-08-17', '2026-08-19', '2026-08-21'].map((d) => log('mwf', d));
    expect(first([mwf], done, '2026-08-23')).toBe('2026-08-17');
    expect(early([mwf], done, '2026-08-22')).toBe(true); // Saturday, the 6th day
    expect(early([mwf], done, '2026-08-23')).toBe(false); // Sunday, the 7th, with 3 days logged
  });
  it('starts from the first log of any activity: done, the minimum or a skip', () => {
    const read = daily('read', -30);
    expect(first([run, read], [log('run', T(-2)), log('read', T(-4), 'min'), log('run', T(-3), 'skip')])).toBe(T(-4));
    expect(early([run, read], [log('read', T(-6), 'skip'), log('run', T(0))])).toBe(false);
  });
  it("starts from no log of an archived activity, before an activity's start or after its end, or after today", () => {
    const gone: Activity = { ...daily('gone', -60), archived: true, archivedOn: T(-1) };
    const moved = daily('moved', -2); // its start moved later than days it had logged
    const ended: Activity = { ...daily('ended', -60), end: T(-20) };
    const list = [log('gone', T(-30)), log('moved', T(-10)), log('ended', T(-10)), log('run', T(1)), log('run', T(-1))];
    expect(first([run, gone, moved, ended], list)).toBe(T(-1));
    expect(early([run, gone, moved, ended], list)).toBe(true);
    // Brought back, the archived activity's log counts again; a log of an activity deleted since never does.
    expect(first([run, { ...gone, archived: false, archivedOn: null }, moved, ended], list)).toBe(T(-30));
    expect(first([run], [log('deleted', T(-30)), log('run', T(-1))])).toBe(T(-1));
  });
  it('starts from no log on an off day an edit left: a weekday not due, a rest day, the day between two of every 2 days', () => {
    const list = [
      log('mwf', '2026-08-04'), // Tuesday
      log('cycle', '2026-08-04'), // the rest after step A
      log('every2', '2026-08-04'), // due on the 3rd and the 5th
      log('run', T(-1)),
    ];
    const activities = [run, since3('mwf', { type: 'weekdays', days: [1, 3, 5] }), since3('cycle', { type: 'cycle', steps: [{ label: 'A' }, { label: 'Rest', rest: true }] }), since3('every2', { type: 'everyN', n: 2, anchor: 'calendar' })];
    expect(first(activities, list)).toBe(T(-1));
    expect(first(activities, [...list, log('every2', '2026-08-05')])).toBe('2026-08-05');
  });
  it('starts from a log on any day of a number of times a week', () => {
    // Its start moved to Tuesday 4 after a done on Monday 3: in the week's count, Tuesday is no longer due.
    const flex = { ...since3('flex', { type: 'perWeek', times: 1 }), start: '2026-08-04' };
    expect(first([flex], [log('flex', '2026-08-03'), log('flex', '2026-08-04')])).toBe('2026-08-04');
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

describe("the month's average value of minutes or an amount (TR-44)", () => {
  const log = (date: string, state: LogState, value?: number | null, activityId = 'read'): Log => ({ activityId, date, state, value });
  const read: Activity = { ...daily('read', -60), record: 'amount', unit: 'pages' };
  /** Each row's average for August, its logs read from `list` as the store reads them. */
  const averages = (activities: Activity[], list: Log[], today = TODAY) =>
    Object.fromEntries(monthStats(activities, 2026, 8, today, logs((id, d) => list.find((l) => l.activityId === id && l.date === d)?.state ?? null), list).rows.map((r) => [r.activity.id, r.average]));

  it('averages the done and minimum logs of the month that carry a number, 0 included', () => {
    const list = [
      log('2026-08-03', 'done', 10),
      log('2026-08-04', 'min', 0), // 0 is a value
      log('2026-08-05', 'done', 14.5),
      log('2026-08-06', 'done', null), // done with "No value"
      log('2026-08-07', 'done'),
      log('2026-08-08', 'skip', 9), // a skip has no value, even one left over
      log('2026-07-31', 'done', 100), // another month
      log(T(1), 'done', 100), // after today
      log('2026-08-10', 'done', 50, 'swim'), // another activity
    ];
    expect(averages([read], list).read).toBeCloseTo((10 + 0 + 14.5) / 3);
    // In any order, and the same for minutes.
    expect(averages([{ ...read, record: 'minutes', unit: null }], [...list].reverse()).read).toBeCloseTo(24.5 / 3);
  });
  it("leaves out a log outside the activity's dates", () => {
    const list = [log('2026-08-03', 'done', 10), log('2026-08-12', 'done', 20), log('2026-08-25', 'done', 90)];
    // Its start moved to the 5th and its end to the 20th, after those days were logged.
    expect(averages([{ ...read, start: '2026-08-05', end: '2026-08-20' }], list).read).toBe(20);
  });
  it('gives nothing when no log of the month carries a value, and nothing to a check', () => {
    expect(averages([read], [log('2026-08-03', 'done', null), log('2026-08-04', 'skip')]).read).toBeNull();
    expect(averages([read], []).read).toBeNull();
    // A check that once logged an amount (an edit, or a backup) shows none.
    expect(averages([{ ...read, record: 'check' }], [log('2026-08-03', 'done', 10)]).read).toBeNull();
  });
  it('averages the sessions a number of times a week counts: the whole weeks of the month (TR-157)', () => {
    // Swum three times a week, in minutes, from Monday 28 September 2026, seen on 10 November. October starts on a
    // Thursday, so its weeks run from Monday 28 September to Sunday 1 November, and November's from Monday 2 to Sunday 29.
    const swim: Activity = { ...daily('swim', 0), start: '2026-09-28', freq: { type: 'perWeek', times: 3 }, record: 'minutes' };
    const list = [
      log('2026-09-28', 'done', 30, 'swim'),
      log('2026-09-30', 'done', 20, 'swim'),
      log('2026-10-14', 'done', 40, 'swim'),
      log('2026-11-01', 'done', 50, 'swim'), // October's last week
      log('2026-11-02', 'done', 10, 'swim'),
      log('2026-11-04', 'min', 0, 'swim'),
    ];
    const L = logs((id, d) => list.find((l) => l.activityId === id && l.date === d)?.state ?? null);
    const row = (m: number) => monthStats([swim], 2026, m, '2026-11-10', L, list).rows[0];
    // "4 sessions · avg 35 min" and "2 sessions · avg 5 min": the average of the sessions the row counts. Counting
    // only the days of the month, October read 40 and November 20, with the 1st's 50 minutes.
    expect(row(10)).toMatchObject({ done: 4, average: 35 });
    expect(row(11)).toMatchObject({ done: 2, average: 5 });
  });
});
