import { describe, expect, it } from 'vitest';
import { addDays, weekday, type Activity, type LogLookup } from '../../engine';
import { buildMonthGrid, cellTipKey, monthParam, shiftMonth } from './gridModel';

const TODAY = '2026-08-27';
const T = (o: number) => addDays(TODAY, o);
const base = (id: string, freq: Activity['freq'], startOffset: number, extra: Partial<Activity> = {}): Activity => ({
  id, name: id, icon: 'star', color: 'accent', record: 'check', start: T(startOffset), end: null, freq, ...extra,
});
const logs = (map: Record<string, 'done' | 'min' | 'skip'>): LogLookup => (id, date) => map[`${id}|${date}`] ?? null;

describe('month grid model', () => {
  const gym = base('gym', { type: 'cycle', anchor: 'relative', steps: [{ label: 'Push' }, { label: 'Pull' }, { label: 'Legs' }, { label: 'Rest', rest: true }] }, -1);
  const water = base('water', { type: 'daily' }, -10);
  const archived = base('old', { type: 'daily' }, -10, { archived: true });
  const L = logs({ [`gym|${T(-1)}`]: 'done', [`water|${T(-1)}`]: 'min' });

  it('builds one row per active activity and one day column per day', () => {
    const g = buildMonthGrid([gym, water, archived], 2026, 8, TODAY, L);
    expect(g.rows.map((r) => r.activity.id)).toEqual(['gym', 'water']);
    expect(g.days).toHaveLength(31);
    expect(g.rows[0].cells).toHaveLength(31);
    expect(g.todayIndex).toBe(26);
    expect(g.days[26].isToday).toBe(true);
    expect(g.days[29].isWeekEnd).toBe(true); // Sunday 30 closes the week
  });
  it('labels day 1, every fifth day and today', () => {
    const g = buildMonthGrid([water], 2026, 8, TODAY, L);
    const labelled = g.days.filter((d) => d.label).map((d) => d.day);
    expect(labelled).toEqual([1, 5, 10, 15, 20, 25, 27, 30]);
  });
  it('projects relative cycles into the future with letters', () => {
    const g = buildMonthGrid([gym], 2026, 8, TODAY, L);
    const cell = (day: number) => g.rows[0].cells[day - 1];
    expect(cell(26)).toMatchObject({ state: 'done', letter: 'P' });
    expect(cell(27)).toMatchObject({ state: 'pending', letter: 'U', editable: true, isToday: true });
    expect(cell(28)).toMatchObject({ state: 'future', letter: 'L', editable: false });
    expect(cell(29)).toMatchObject({ state: 'none', letter: '' });
    expect(cell(30)).toMatchObject({ state: 'future', letter: 'P' });
  });
  it("names each day's step of a cycle, and none on a rest day or off a cycle (TR-120)", () => {
    const g = buildMonthGrid([gym, water], 2026, 8, TODAY, L);
    expect([26, 27, 28, 29, 30].map((day) => g.rows[0].cells[day - 1].step)).toEqual(['Push', 'Pull', 'Legs', '', 'Push']);
    expect(g.rows[1].cells.filter((c) => c.step)).toEqual([]);
  });
  it("says what a day Month can't edit is: due with its step, due, available, or an off day (TR-120)", () => {
    const books = base('books', { type: 'perWeek', times: 3 }, -10);
    const g = buildMonthGrid([gym, water, books], 2026, 8, TODAY, L);
    const [cycle, daily, perWeek] = g.rows.map((r) => (day: number) => r.cells[day - 1]);
    const days = [cycle(28), daily(28), perWeek(28), cycle(29), cycle(25)];
    expect(days.map(cellTipKey)).toEqual(['month.tipDueStep', 'month.tipDue', 'month.tipAvailable', 'month.tipOff', 'month.tipOff']);
    expect(days.filter((c) => c.editable)).toEqual([]); // a rest day, and a day before the cycle started, are off days too
  });
  it('carries consistency per row and overall', () => {
    const g = buildMonthGrid([water], 2026, 8, TODAY, L);
    expect(g.rows[0].consistency).toEqual({ hits: 1, expected: 10, pct: 10 });
    expect(g.overall.pct).toBe(10);
  });
  it("counts a number of times a week over the month's whole weeks, each in the month of its Thursday (TR-157)", () => {
    // Three times a week from Monday 28 September 2026, Monday to Wednesday. October's weeks run from Monday 28
    // September to Sunday 1 November, November's from the 2nd to the 29th: every one is met.
    const read = base('read', { type: 'perWeek', times: 3 }, 0, { start: '2026-09-28' });
    const monToWed: LogLookup = (_, date) => ([1, 2, 3].includes(weekday(date)) ? 'done' : null);
    const october = buildMonthGrid([read], 2026, 10, '2026-12-02', monToWed);
    expect(october.rows[0].consistency).toEqual({ hits: 15, expected: 15, pct: 100 });
    expect(october.overall).toEqual({ hits: 15, expected: 15, pct: 100 });
    expect(buildMonthGrid([read], 2026, 11, '2026-12-02', monToWed).rows[0].consistency).toEqual({ hits: 12, expected: 12, pct: 100 });
    // The cells are still the month's own days.
    expect([october.rows[0].cells[0].date, october.rows[0].cells.at(-1)?.date]).toEqual(['2026-10-01', '2026-10-31']);
  });
  it('shifts months across years', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ y: 2027, m: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ y: 2025, m: 12 });
    expect(shiftMonth(2026, 8, -8)).toEqual({ y: 2025, m: 12 });
  });
  it('reads a month from route params, and nothing that is not one (TR-118)', () => {
    expect(monthParam('2026', '8')).toEqual({ y: 2026, m: 8 });
    expect(monthParam(2025, 12)).toEqual({ y: 2025, m: 12 });
    for (const [y, m] of [['2026', '13'], ['2026', '0'], ['2026', '8.5'], ['soon', '8'], ['26', '8'], [undefined, undefined], ['', '']]) expect(monthParam(y, m), `${y}-${m}`).toBeNull();
  });
});

describe('month grid cost (TR-48, TR-78)', () => {
  /** A lookup over `map` that counts every read. */
  const counting = (map: Record<string, 'done' | 'min' | 'skip'>) => {
    let reads = 0;
    const L: LogLookup = (id, date) => {
      reads++;
      return map[`${id}|${date}`] ?? null;
    };
    return { L, reads: () => reads };
  };

  it('reads under 1,000 days for a year-old cycle that waits', () => {
    const gym = base('gym', { type: 'cycle', anchor: 'relative', steps: [{ label: 'Push' }, { label: 'Pull' }, { label: 'Legs' }, { label: 'Rest', rest: true }] }, -365);
    const map: Record<string, 'done' | 'skip'> = {};
    for (let i = -365; i < 0; i++) if (i % 5) map[`gym|${T(i)}`] = i % 7 ? 'done' : 'skip';
    const { L, reads } = counting(map);
    const g = buildMonthGrid([gym], 2026, 8, TODAY, L);
    expect(g.rows[0].cells).toHaveLength(31);
    expect(reads()).toBeLessThan(1000); // the walks read 28,121
  });
  it('reads under 2,000 days for every 3 days since the last time, a year after the last time', () => {
    const plants = base('plants', { type: 'everyN', n: 3, anchor: 'relative' }, -565);
    const map: Record<string, 'done'> = {};
    for (let i = -565; i < -365; i += 3) map[`plants|${T(i)}`] = 'done';
    const { L, reads } = counting(map);
    const g = buildMonthGrid([plants], 2026, 8, TODAY, L);
    expect(g.rows[0].cells.map((c) => c.state).slice(-6)).toEqual(['missed', 'pending', 'none', 'none', 'future', 'none']);
    expect(reads()).toBeLessThan(2000); // the walks read 29,114
  });
});
