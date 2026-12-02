import { describe, expect, it } from 'vitest';
import { addDays, type Activity, type LogLookup, type LogState } from '../engine';
import type { DailyNote, Mood } from '../wellness/dailyNotes';
import { DAYS_FOR_WELLNESS, DAYS_PER_GROUP, moodComparison, SLEEP_ENOUGH, sleepComparison, WELLNESS_WINDOW } from './wellness';

const TODAY = '2026-08-27';
/** `n` days ago. */
const T = (n: number) => addDays(TODAY, -n);
const daily = (id: string, startDaysAgo = 200, extra: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'star', color: 'accent', record: 'check', start: T(startDaysAgo), end: null, freq: { type: 'daily' }, ...extra });
const logs = (map: Record<string, LogState>): LogLookup => (id, date) => map[`${id}|${date}`] ?? null;
/** The hours of sleep of the days `from` to `to` days ago, as `hours` gives them for each. */
const slept = (from: number, to: number, hours: (daysAgo: number) => number): DailyNote[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ date: T(from + i), mood: null, sleepHours: hours(from + i) }));
const felt = (from: number, to: number, mood: (daysAgo: number) => Mood): DailyNote[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ date: T(from + i), mood: mood(from + i), sleepHours: null }));
/** `id` done on each of these days ago. */
const done = (id: string, daysAgo: number[], state: LogState = 'done') => Object.fromEntries(daysAgo.map((n) => [`${id}|${T(n)}`, state]));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('what you complete on the days you sleep 7 hours or more, and with less (TR-95)', () => {
  const walk = daily('walk');
  /** 8 hours on the even days ago, 6 on the odd ones. */
  const hours = (n: number) => (n % 2 ? 6 : 8);
  // The 21 days before today: 8 hours on 10 of them (2, 4 … 20 days ago), 6 on the other 11.
  const nights = slept(1, 21, hours);
  // Walk done on 8 of the 10 days after 8 hours, and on 5 of the 11 after 6.
  const afterEight = [2, 4, 6, 8, 10, 12, 14, 16];
  const afterSix = [1, 3, 5, 7, 9];
  const L = logs({ ...done('walk', afterEight), ...done('walk', afterSix) });

  it('names the floors: 21 days with their hours, 7 in each group, 7 hours, the last 90 days', () => {
    expect([DAYS_FOR_WELLNESS, DAYS_PER_GROUP, SLEEP_ENOUGH, WELLNESS_WINDOW]).toEqual([21, 7, 7, 90]);
  });
  it('gives the two numbers: hits over what was due, on each group of days', () => {
    expect(sleepComparison([walk], nights, TODAY, L)).toEqual({
      days: 21,
      higher: { days: 10, hits: 8, expected: 10, pct: 80 },
      lower: { days: 11, hits: 5, expected: 11, pct: 45 },
    });
  });
  it('says nothing with fewer than 21 days that have their hours', () => {
    expect(sleepComparison([walk], nights.slice(0, 20), TODAY, L)).toBeNull();
    expect(sleepComparison([walk], [], TODAY, L)).toBeNull();
    // A day with a mood alone is not a day with its hours.
    expect(sleepComparison([walk], [...nights.slice(0, 20), { date: T(30), mood: 4, sleepHours: null }], TODAY, L)).toBeNull();
    expect(sleepComparison([walk], [...nights.slice(0, 20), { date: T(30), mood: 4, sleepHours: 9 }], TODAY, L)).not.toBeNull();
  });
  it('says nothing while one group is too small to mean anything: fewer than 7 days with something due', () => {
    // 30 nights, only 6 of them short.
    const uneven = slept(1, 30, (n) => (n <= 6 ? 5.5 : 8));
    expect(sleepComparison([walk], uneven, TODAY, L)).toBeNull();
    const even = slept(1, 30, (n) => (n <= 7 ? 5.5 : 8));
    expect(sleepComparison([walk], even, TODAY, L)).toMatchObject({ days: 30, lower: { days: 7 }, higher: { days: 23 } });
    // And every night long: there is no "with less" to compare with.
    expect(sleepComparison([walk], slept(1, 40, () => 8), TODAY, L)).toBeNull();
  });
  it('counts a day towards its group only when something was due on it', () => {
    // Monday, Wednesday and Friday only: of the 21 days, 9 are due days.
    const mwf = daily('mwf', 200, { freq: { type: 'weekdays', days: [1, 3, 5] } });
    expect(sleepComparison([mwf], nights, TODAY, logs({}))).toBeNull(); // 21 days with their hours, but 4 and 5 due days
    const longer = slept(1, 42, hours);
    const result = sleepComparison([mwf], longer, TODAY, logs({}));
    expect(result).toMatchObject({ days: 42, higher: { days: 9, expected: 9 }, lower: { days: 9, expected: 9 } });
    // With Walk too, every day has something due, and the off days of the other add nothing.
    expect(sleepComparison([walk, mwf], longer, TODAY, logs({}))).toMatchObject({ higher: { days: 21, expected: 30 }, lower: { days: 21, expected: 30 } });
  });
  it('7 hours is "7 or more"; 6.5 is "less"', () => {
    const edge = slept(1, 21, (n) => (n % 2 ? 6.5 : 7));
    expect(sleepComparison([walk], edge, TODAY, L)).toMatchObject({ higher: { days: 10, pct: 80 }, lower: { days: 11, pct: 45 } });
  });
  it("is the engine's consistency: the minimum counts as done, a skip does not", () => {
    const min = logs({ ...done('walk', range(1, 21), 'min') });
    expect(sleepComparison([walk], nights, TODAY, min)).toMatchObject({ higher: { pct: 100 }, lower: { pct: 100 } });
    const skipped = logs({ ...done('walk', range(1, 21), 'skip') });
    expect(sleepComparison([walk], nights, TODAY, skipped)).toMatchObject({ higher: { hits: 0, expected: 10, pct: 0 }, lower: { hits: 0, expected: 11, pct: 0 } });
  });
  it('never counts today while it is pending, and counts it once it is logged', () => {
    const withToday = [...nights, { date: TODAY, mood: null, sleepHours: 9 }];
    expect(sleepComparison([walk], withToday, TODAY, L)).toMatchObject({ days: 22, higher: { days: 10, expected: 10 } });
    const doneToday = logs({ ...done('walk', [0, ...afterEight]), ...done('walk', afterSix) });
    expect(sleepComparison([walk], withToday, TODAY, doneToday)).toMatchObject({ days: 22, higher: { days: 11, hits: 9, expected: 11, pct: 82 } });
  });
  it("counts an activity only inside its own dates", () => {
    const late = daily('late', 10); // started 10 days ago
    expect(sleepComparison([late], nights, TODAY, logs({}))).toBeNull(); // 5 and 5 due days
    const ended = daily('ended', 200, { end: T(8) });
    expect(sleepComparison([walk, ended], nights, TODAY, L)).toMatchObject({ higher: { days: 10, expected: 17 }, lower: { days: 11, expected: 18 } });
  });
  it('leaves archived activities out, as every total does, and a number of times a week, which has no due day', () => {
    const archived = daily('old', 200, { archived: true });
    const weekly = daily('read', 200, { freq: { type: 'perWeek', times: 3 } });
    const all = logs({ ...done('walk', afterEight), ...done('walk', afterSix), ...done('old', range(1, 21)), ...done('read', range(1, 21)) });
    expect(sleepComparison([walk, archived, weekly], nights, TODAY, all)).toEqual(sleepComparison([walk], nights, TODAY, L));
    expect(sleepComparison([archived, weekly], nights, TODAY, all)).toBeNull(); // nothing due on any day
  });
  it('sums what was due over every activity of the day', () => {
    const water = daily('water');
    const both = logs({ ...done('walk', range(1, 21)), ...done('water', [2, 4, 6, 8, 10]) });
    // After 8 hours: Walk 10 of 10 and Water 5 of 10. After 6: Walk 11 of 11 and Water 0 of 11.
    expect(sleepComparison([walk, water], nights, TODAY, both)).toMatchObject({ higher: { hits: 15, expected: 20, pct: 75 }, lower: { hits: 11, expected: 22, pct: 50 } });
  });
  it('takes an activity that counts from the last time as due on each day it waits, as the weekday pattern does', () => {
    // Every 3 days, counting from the last time: done 21 days ago and 9 days ago, so it waits from 18 to 10 days ago
    // and from 6 days ago on: due on 17 of the 21 days, 8 of them after 8 hours and 9 after 6, the two it was done on
    // among these.
    const plants = daily('plants', 21, { freq: { type: 'everyN', n: 3, anchor: 'relative' } });
    const result = sleepComparison([plants], nights, TODAY, logs(done('plants', [21, 9])));
    expect(result).toMatchObject({ higher: { days: 8, hits: 0, expected: 8, pct: 0 }, lower: { days: 9, hits: 2, expected: 9, pct: 22 } });
  });
  it('reads the last 90 days, today included, and nothing older', () => {
    const old = slept(90, 110, hours);
    expect(sleepComparison([walk], old, TODAY, logs({}))).toBeNull(); // 21 nights, none of them in the last 90 days
    const result = sleepComparison([walk], [...nights, ...old], TODAY, L);
    expect(result).toEqual(sleepComparison([walk], nights, TODAY, L));
    // 89 days ago is the first day it reads.
    expect(sleepComparison([walk], [...nights, { date: T(89), mood: null, sleepHours: 9 }, { date: T(90), mood: null, sleepHours: 9 }], TODAY, L)).toMatchObject({ days: 22, higher: { days: 11 } });
    // And a shorter window, when asked.
    expect(sleepComparison([walk], nights, TODAY, L, 14)).toBeNull();
  });
  it('leaves out a day after today, which the app never logs', () => {
    expect(sleepComparison([walk], [...nights, { date: addDays(TODAY, 1), mood: null, sleepHours: 9 }], TODAY, L)).toMatchObject({ days: 21 });
  });
});

describe('what you complete on the days of a good mood, and of a low one (TR-95)', () => {
  const walk = daily('walk');
  // 24 days: a higher face (4 or 5) on 9, a lower one (1 or 2) on 9, the middle one on 6.
  const moodOf = (n: number): Mood => ([4, 2, 3, 5, 1, 4, 2, 3][(n - 1) % 8] as Mood);
  const days = felt(1, 24, moodOf);
  const high = range(1, 24).filter((n) => [4, 5].includes(moodOf(n)));
  const low = range(1, 24).filter((n) => [1, 2].includes(moodOf(n)));
  const L = logs({ ...done('walk', high), ...done('walk', low.slice(0, 3)) });

  it('sets the two higher faces against the two lower ones, the middle one in neither', () => {
    expect([high.length, low.length]).toEqual([9, 9]);
    expect(moodComparison([walk], days, TODAY, L)).toEqual({
      days: 24,
      higher: { days: 9, hits: 9, expected: 9, pct: 100 },
      lower: { days: 9, hits: 3, expected: 9, pct: 33 },
    });
  });
  it('asks for the same: 21 days with a mood, the middle face among them, and 7 days in each group', () => {
    expect(moodComparison([walk], days.slice(0, 20), TODAY, L)).toBeNull();
    expect(moodComparison([walk], days.slice(0, 21), TODAY, L)).not.toBeNull();
    // 30 days, every one "okay": nothing to set against anything.
    expect(moodComparison([walk], felt(1, 30, () => 3), TODAY, L)).toBeNull();
    // 30 days, only 6 of them low.
    expect(moodComparison([walk], felt(1, 30, (n) => (n <= 6 ? 1 : 5)), TODAY, L)).toBeNull();
    expect(moodComparison([walk], felt(1, 30, (n) => (n <= 7 ? 1 : 5)), TODAY, L)).toMatchObject({ lower: { days: 7 }, higher: { days: 23 } });
  });
  it('reads the mood alone, and the hours of sleep read the hours alone', () => {
    const both: DailyNote[] = days.map((d, i) => ({ ...d, sleepHours: i % 2 ? 9 : 5 }));
    expect(moodComparison([walk], both, TODAY, L)).toEqual(moodComparison([walk], days, TODAY, L));
    expect(sleepComparison([walk], days, TODAY, L)).toBeNull(); // no day has its hours
    expect(moodComparison([walk], slept(1, 30, (n) => (n % 2 ? 6 : 8)), TODAY, L)).toBeNull(); // no day has a mood
  });
});
