import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  activePreset,
  addDays,
  aggregate,
  applyPreset,
  cellState,
  consistency,
  countedRange,
  cycleLetters,
  cycleStep,
  daysBetween,
  daysInMonth,
  DEFAULT_GRACE_DAYS,
  defaultRule,
  describeFrequency,
  dueToday,
  eachDay,
  fromDayNumber,
  futureState,
  GRACE_DAYS,
  inWindow,
  isBefore,
  isDue,
  isEditable,
  isGraceDays,
  isHit,
  isRelative,
  isValidKey,
  lastDoneBefore,
  makeKey,
  monthRange,
  nextDue,
  nextLogState,
  parseKey,
  pendingSince,
  PRESET_IDS,
  projectedLookup,
  signature,
  simulatePerfect,
  startOfWeek,
  streak,
  toDayNumber,
  todayKey,
  validateRule,
  weekday,
  type Activity,
  type Consistency,
  type CycleStep,
  type DateKey,
  type FrequencyRule,
  type LogLookup,
  type LogState,
} from './index';

/** Fixed "today": Thursday 27 August 2026. Nothing here reads the real clock. */
const TODAY: DateKey = '2026-08-27';
const T = (offset: number) => addDays(TODAY, offset);

function mk(freq: FrequencyRule, startOffset: number, endOffset?: number, extra: Partial<Activity> = {}): Activity {
  return {
    id: 'a',
    name: 'Test',
    icon: 'x',
    color: 'accent',
    record: 'check',
    start: T(startOffset),
    end: endOffset === undefined ? null : T(endOffset),
    freq,
    ...extra,
  };
}

function logs(map: Record<DateKey, LogState>): LogLookup {
  return (_id, date) => map[date] ?? null;
}
const NONE: LogLookup = () => null;
const PUL: FrequencyRule['steps'] = [{ label: 'Push' }, { label: 'Pull' }, { label: 'Legs' }, { label: 'Rest', rest: true }];

describe('dates', () => {
  it('adds days across a month boundary', () => {
    expect(addDays('2026-08-31', 1)).toBe('2026-09-01');
    expect(addDays('2026-09-01', -1)).toBe('2026-08-31');
  });
  it('counts days across a year boundary', () => {
    expect(daysBetween('2025-12-30', '2026-01-02')).toBe(3);
  });
  it('handles February 29 in leap years only', () => {
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
  it('weeks start on Monday', () => {
    expect(weekday(TODAY)).toBe(4);
    expect(startOfWeek(TODAY)).toBe('2026-08-24');
    expect(startOfWeek('2026-08-30')).toBe('2026-08-24');
    expect(startOfWeek('2026-08-24')).toBe('2026-08-24');
  });
  it('starts a week that crosses the new year on the Monday of the old year', () => {
    expect(weekday('2027-01-01')).toBe(5); // Friday
    expect(startOfWeek('2027-01-01')).toBe('2026-12-28');
    expect(startOfWeek('2026-12-31')).toBe('2026-12-28');
    expect(startOfWeek('2027-01-03')).toBe('2026-12-28');
    expect(startOfWeek('2027-01-04')).toBe('2027-01-04');
  });
  it('validates keys strictly', () => {
    expect(isValidKey('2026-08-27')).toBe(true);
    expect(isValidKey('2026-02-30')).toBe(false);
    expect(isValidKey('27-08-2026')).toBe(false);
  });
  it('todayKey uses the injected local clock, not UTC', () => {
    expect(todayKey(new Date(2026, 7, 27, 23, 59))).toBe('2026-08-27');
    expect(makeKey(2026, 1, 5)).toBe('2026-01-05');
  });
});

/**
 * Two zones whose clocks change on a Sunday: the day they go back (autumn) and forward (spring), and the
 * instants of 00:30 and 23:30 local time on each of those days, written in UTC.
 */
const DST_ZONES = [
  { zone: 'America/New_York', autumn: '2026-11-01', spring: '2027-03-14', autumnEnds: ['2026-11-01T04:30Z', '2026-11-02T04:30Z'], springEnds: ['2027-03-14T05:30Z', '2027-03-15T03:30Z'] },
  { zone: 'Europe/Madrid', autumn: '2026-10-25', spring: '2027-03-28', autumnEnds: ['2026-10-24T22:30Z', '2026-10-25T22:30Z'], springEnds: ['2027-03-27T23:30Z', '2027-03-28T21:30Z'] },
];

describe.each(DST_ZONES)('dates across the daylight-saving changes in $zone', ({ zone, autumn, spring, autumnEnds, springEnds }) => {
  let saved: string | undefined;
  beforeAll(() => {
    saved = process.env.TZ;
    process.env.TZ = zone;
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.TZ;
    else process.env.TZ = saved;
  });

  it('runs in a zone that really changes its offset on those days', () => {
    /** Minutes behind UTC at `hour` local time on `key`. */
    const offset = (key: DateKey, hour: number) => {
      const { y, m, d } = parseKey(key);
      return new Date(y, m - 1, d, hour).getTimezoneOffset();
    };
    expect(offset(autumn, 12) - offset(addDays(autumn, -1), 12)).toBe(60);
    expect(offset(spring, 12) - offset(addDays(spring, -1), 12)).toBe(-60);
  });
  it('never skips or repeats a day in addDays, daysBetween or eachDay', () => {
    for (const k of [autumn, spring]) {
      expect(weekday(k)).toBe(0); // the clocks change on a Sunday
      expect(addDays(addDays(k, -1), 1)).toBe(k);
      expect(addDays(k, 1)).toBe(addDays(addDays(k, 2), -1));
      expect(daysBetween(addDays(k, -1), addDays(k, 1))).toBe(2);
    }
    expect(eachDay('2026-10-01', '2026-11-30')).toHaveLength(61);
    expect(new Set(eachDay('2027-03-01', '2027-03-31')).size).toBe(31);
  });
  it('todayKey keeps the local day from 00:30 to 23:30 on the change days', () => {
    for (const instant of autumnEnds) expect(todayKey(new Date(instant))).toBe(autumn);
    for (const instant of springEnds) expect(todayKey(new Date(instant))).toBe(spring);
  });
  it('keeps "every other day" on its rhythm through each change', () => {
    for (const k of [autumn, spring]) {
      const a = mk({ type: 'everyN', n: 2, anchor: 'calendar' }, 0, undefined, { start: addDays(k, -2) });
      expect(eachDay(addDays(k, -2), addDays(k, 4)).filter((d) => isDue(a, d, NONE))).toEqual([addDays(k, -2), k, addDays(k, 2), addDays(k, 4)]);
    }
  });
  it('counts whole weeks of "twice a week" in the month of each change (TR-157)', () => {
    // Done every Monday and Sunday since six weeks before: each week of the month is met, so the month reads 100 %.
    for (const k of [autumn, spring]) {
      const a = mk({ type: 'perWeek', times: 2 }, 0, undefined, { start: startOfWeek(addDays(k, -42)) });
      const L: LogLookup = (_id, d) => ([1, 0].includes(weekday(d)) ? 'done' : null);
      const { y, m } = parseKey(k);
      const { first, last } = monthRange(y, m);
      expect(consistency(a, first, last, addDays(k, 60), L).pct, k).toBe(100);
    }
  });
});

describe('isDue: daily, weekdays and window (TR-21)', () => {
  it('daily is due every day inside the window and never before the start', () => {
    const a = mk({ type: 'daily' }, -3);
    expect(isDue(a, TODAY, NONE)).toBe(true);
    expect(isDue(a, T(-3), NONE)).toBe(true);
    expect(isDue(a, T(-4), NONE)).toBe(false);
  });
  it('an end date is inclusive', () => {
    const a = mk({ type: 'daily' }, -5, 2);
    expect(isDue(a, T(2), NONE)).toBe(true);
    expect(isDue(a, T(3), NONE)).toBe(false);
  });
  it('M-W-F is due only on those days for 4 weeks', () => {
    const a = mk({ type: 'weekdays', days: [1, 3, 5] }, -30);
    expect(isDue(a, '2026-08-24', NONE)).toBe(true); // Monday
    expect(isDue(a, '2026-08-25', NONE)).toBe(false); // Tuesday
    let count = 0;
    for (let d = '2026-08-03'; d <= '2026-08-30'; d = addDays(d, 1)) if (isDue(a, d, NONE)) count++;
    expect(count).toBe(12);
  });
  it('weekdays with no days is never due', () => {
    expect(isDue(mk({ type: 'weekdays', days: [] }, -10), TODAY, NONE)).toBe(false);
  });
});

describe('isDue: every N days anchored to the calendar (TR-22)', () => {
  it('is due on start, start+2, start+4 and missing does not shift it', () => {
    const a = mk({ type: 'everyN', n: 2, anchor: 'calendar' }, -4);
    expect(isDue(a, T(-4), NONE)).toBe(true);
    expect(isDue(a, T(-2), NONE)).toBe(true);
    expect(isDue(a, TODAY, NONE)).toBe(true);
    expect(isDue(a, T(-1), NONE)).toBe(false);
    // missed T(-2): T(-1) is still not due
    expect(isDue(a, T(-1), logs({}))).toBe(false);
  });
  it('N = 3 with a 21-day window gives exactly 7 due days', () => {
    const a = mk({ type: 'everyN', n: 3, anchor: 'calendar' }, 0, 20);
    let count = 0;
    for (let d = T(-5); d <= T(30); d = addDays(d, 1)) if (isDue(a, d, NONE)) count++;
    expect(count).toBe(7);
  });
  it('N = 1 behaves like daily', () => {
    const a = mk({ type: 'everyN', n: 1, anchor: 'calendar' }, -2);
    expect(isDue(a, T(-1), NONE)).toBe(true);
    expect(isDue(a, TODAY, NONE)).toBe(true);
  });
});

describe('isDue: every N days since last time (TR-23)', () => {
  const a = mk({ type: 'everyN', n: 2, anchor: 'relative' }, -6);
  it('with no logs it is due every day until done', () => {
    expect(isDue(a, T(-6), NONE)).toBe(true);
    expect(isDue(a, T(-5), NONE)).toBe(true);
    expect(isDue(a, TODAY, NONE)).toBe(true);
  });
  it('done yesterday: not due today, due tomorrow', () => {
    const L = logs({ [T(-1)]: 'done' });
    expect(isDue(a, TODAY, L)).toBe(false);
    expect(isDue(a, T(1), L)).toBe(true);
  });
  it('done 2 days ago and nothing since: still due today and tomorrow', () => {
    const L = logs({ [T(-2)]: 'done' });
    expect(isDue(a, TODAY, L)).toBe(true);
    expect(isDue(a, T(1), L)).toBe(true);
  });
  it('clearing a past done shifts the later dates', () => {
    const withLog = logs({ [T(-6)]: 'done', [T(-3)]: 'done' });
    const cleared = logs({ [T(-6)]: 'done' });
    expect(isDue(a, T(-2), withLog)).toBe(false);
    expect(isDue(a, T(-2), cleared)).toBe(true);
  });
  it('skip does not restart the interval', () => {
    const L = logs({ [T(-3)]: 'done', [T(-1)]: 'skip' });
    expect(isDue(a, TODAY, L)).toBe(true);
  });
});

describe('isDue: X times per week (TR-24)', () => {
  const a = mk({ type: 'perWeek', times: 3 }, -20);
  const mon = '2026-08-24';
  it('Tuesday with 1 done is due', () => {
    expect(isDue(a, addDays(mon, 1), logs({ [mon]: 'done' }))).toBe(true);
  });
  it('after 3 done it is no longer due that week', () => {
    const L = logs({ [mon]: 'done', [addDays(mon, 1)]: 'done', [addDays(mon, 2)]: 'min' });
    expect(isDue(a, addDays(mon, 3), L)).toBe(false); // Thursday
    expect(isDue(a, addDays(mon, 5), L)).toBe(false); // Saturday
    expect(isDue(a, addDays(mon, 7), L)).toBe(true); // next Monday
  });
  it('skip does not count towards the week', () => {
    const L = logs({ [mon]: 'skip', [addDays(mon, 1)]: 'skip', [addDays(mon, 2)]: 'skip' });
    expect(isDue(a, addDays(mon, 3), L)).toBe(true);
  });
  it('7 times per week is due every day', () => {
    const b = mk({ type: 'perWeek', times: 7 }, -20);
    for (let i = 0; i < 7; i++) expect(isDue(b, addDays(mon, i), NONE)).toBe(true);
  });
});

describe('cycle with steps and rest (TR-25)', () => {
  it('calendar mode: every day is a step, done or not', () => {
    const a = mk({ type: 'cycle', steps: PUL, anchor: 'calendar' }, -3);
    expect(cycleStep(a, T(-3), NONE)?.label).toBe('Push');
    expect(cycleStep(a, T(1), NONE)?.label).toBe('Push'); // start + 4
    expect(isDue(a, TODAY, NONE)).toBe(false); // start + 3 = Rest
    expect(isDue(a, T(4), NONE)).toBe(false); // start + 7 = Rest
  });
  it('wait mode: miss Legs and tomorrow is still Legs', () => {
    const a = mk({ type: 'cycle', steps: PUL, anchor: 'relative' }, -3);
    const L = logs({ [T(-3)]: 'done', [T(-2)]: 'done' });
    expect(cycleStep(a, T(-1), L)?.label).toBe('Legs');
    expect(cycleStep(a, TODAY, L)?.label).toBe('Legs');
    expect(cycleStep(a, T(1), L)?.label).toBe('Legs');
  });
  it('wait mode: skip Legs and tomorrow is Rest, then Push', () => {
    const a = mk({ type: 'cycle', steps: PUL, anchor: 'relative' }, -3);
    const L = logs({ [T(-3)]: 'done', [T(-2)]: 'done', [T(-1)]: 'skip' });
    expect(cycleStep(a, TODAY, L)?.rest).toBe(true);
    expect(isDue(a, TODAY, L)).toBe(false);
    expect(cycleStep(a, T(1), L)?.label).toBe('Push');
  });
  it('two consecutive rest days are both consumed on their own', () => {
    const steps = [{ label: 'A' }, { label: 'R1', rest: true }, { label: 'R2', rest: true }];
    const a = mk({ type: 'cycle', steps, anchor: 'relative' }, -3);
    const L = logs({ [T(-3)]: 'done' });
    expect(isDue(a, T(-2), L)).toBe(false);
    expect(isDue(a, T(-1), L)).toBe(false);
    expect(cycleStep(a, TODAY, L)?.label).toBe('A');
  });
  it('a cycle with only rest steps is never due', () => {
    const a = mk({ type: 'cycle', steps: [{ label: 'R', rest: true }], anchor: 'calendar' }, -3);
    expect(isDue(a, TODAY, NONE)).toBe(false);
  });
});

describe('nextDue, projection and pendingSince (TR-26)', () => {
  it('relative N = 3: done today → in 3 days; not done → tomorrow', () => {
    const a = mk({ type: 'everyN', n: 3, anchor: 'relative' }, -10);
    expect(nextDue(a, TODAY, logs({ [TODAY]: 'done' }))).toBe(T(3));
    expect(nextDue(a, TODAY, logs({ [T(-3)]: 'done' }))).toBe(T(1)); // due today and not done: still due tomorrow
  });
  it('returns null when the window has ended', () => {
    const a = mk({ type: 'daily' }, -10, -1);
    expect(nextDue(a, TODAY, NONE)).toBeNull();
  });
  it('wait-mode cycle projects P, U, L, rest instead of "due every day"', () => {
    const a = mk({ type: 'cycle', steps: PUL, anchor: 'relative' }, -1);
    const L = logs({ [T(-1)]: 'done' }); // Push done yesterday, Pull pending today
    const PL = projectedLookup(a, TODAY, T(6), L);
    expect(cycleStep(a, TODAY, L)?.label).toBe('Pull');
    expect(futureState(a, T(1), PL)).toBe('future');
    expect(cycleStep(a, T(1), PL)?.label).toBe('Legs');
    expect(futureState(a, T(2), PL)).toBe('none'); // Rest
    expect(cycleStep(a, T(3), PL)?.label).toBe('Push');
  });
  it('simulatePerfect gives the editor preview rhythm', () => {
    const a = mk({ type: 'everyN', n: 3, anchor: 'relative' }, 0);
    const PL = simulatePerfect(a, T(30));
    expect(isDue(a, TODAY, PL)).toBe(true);
    expect(isDue(a, T(1), PL)).toBe(false);
    expect(isDue(a, T(3), PL)).toBe(true);
  });
  it('pendingSince reports the start of the pending run for relative rules', () => {
    const a = mk({ type: 'everyN', n: 2, anchor: 'relative' }, -10);
    expect(pendingSince(a, TODAY, logs({ [T(-4)]: 'done' }))).toBe(T(-2));
    expect(pendingSince(a, TODAY, logs({ [T(-2)]: 'done' }))).toBeNull(); // due only from today
    expect(pendingSince(a, TODAY, logs({ [T(-1)]: 'done' }))).toBeNull(); // not due
    expect(pendingSince(mk({ type: 'daily' }, -5), TODAY, NONE)).toBeNull(); // not relative
  });
});

describe('consistency over scheduled days (TR-27)', () => {
  it('14 of 15 every-other-day → 93 %', () => {
    const a = mk({ type: 'everyN', n: 2, anchor: 'calendar' }, -30);
    const map: Record<DateKey, LogState> = {};
    for (let i = -30; i <= -2; i += 2) map[T(i)] = 'done';
    delete map[T(-10)];
    expect(consistency(a, T(-30), T(-1), TODAY, logs(map))).toEqual({ hits: 14, expected: 15, pct: 93 });
  });
  it('minimum counts as a hit and today pending is not expected', () => {
    const a = mk({ type: 'daily' }, -4);
    const L = logs({ [T(-4)]: 'done', [T(-3)]: 'min', [T(-2)]: 'done', [T(-1)]: 'done' });
    expect(consistency(a, T(-30), T(10), TODAY, L)).toEqual({ hits: 4, expected: 4, pct: 100 });
  });
  it('relative: a run of pending days is one opportunity', () => {
    const a = mk({ type: 'everyN', n: 2, anchor: 'relative' }, -6);
    // done -6, due -4, missed -4 and -3, done -2, due today (pending)
    const L = logs({ [T(-6)]: 'done', [T(-2)]: 'done' });
    expect(consistency(a, T(-30), TODAY, TODAY, L)).toEqual({ hits: 2, expected: 2, pct: 100 });
  });
  it('flexible: closed week 2 of 3 → 67 %; current week never penalizes', () => {
    const a = mk({ type: 'perWeek', times: 3 }, -14);
    const prevMon = '2026-08-17';
    const L = logs({ [prevMon]: 'done', [addDays(prevMon, 2)]: 'done', ['2026-08-25']: 'done' });
    expect(consistency(a, prevMon, '2026-08-23', TODAY, L)).toEqual({ hits: 2, expected: 3, pct: 67 });
    expect(consistency(a, '2026-08-24', '2026-08-30', TODAY, L)).toEqual({ hits: 1, expected: 1, pct: 100 });
  });
  it('skip is a miss on calendar rules', () => {
    const a = mk({ type: 'daily' }, -2);
    const L = logs({ [T(-2)]: 'done', [T(-1)]: 'skip' });
    expect(consistency(a, T(-2), T(-1), TODAY, L)).toEqual({ hits: 1, expected: 2, pct: 50 });
  });
  it('respects the end date and returns null when nothing was expected', () => {
    const a = mk({ type: 'daily' }, -10, -8);
    expect(consistency(a, T(-10), TODAY, TODAY, logs({ [T(-10)]: 'done', [T(-9)]: 'done', [T(-8)]: 'done' }))).toEqual({ hits: 3, expected: 3, pct: 100 });
    expect(consistency(mk({ type: 'daily' }, 5), T(-10), TODAY, TODAY, NONE)).toEqual({ hits: 0, expected: 0, pct: null });
  });
  it('aggregates across activities', () => {
    expect(aggregate([{ hits: 3, expected: 4, pct: 75 }, { hits: 1, expected: 4, pct: 25 }])).toEqual({ hits: 4, expected: 8, pct: 50 });
    expect(aggregate([])).toEqual({ hits: 0, expected: 0, pct: null });
  });
});

describe('a number of times a week counts whole weeks, each in the month that holds its Thursday (TR-157)', () => {
  // Weeks run Monday to Sunday, and each belongs to one month: the one that holds its Thursday, as ISO 8601 weeks do.
  // A month counts its weeks whole, days of the month before or after included. October 2026 starts on a Thursday, so
  // its weeks run from Monday 28 September to Sunday 1 November. Build 1.0.0 (1) cut the weeks at the 1st: the first
  // one still expected every session but kept only the days of the new month, and the one that ran into the next
  // month never counted against either.
  const LATER: DateKey = '2027-03-01'; // every week below is over
  const weekly = (times: number, start: DateKey, end: DateKey | null = null): Activity => mk({ type: 'perWeek', times }, 0, undefined, { start, end });
  /** Done on these weekdays (Sunday = 0 … Saturday = 6) of every week. */
  const on = (...days: number[]): LogLookup => (_id, d) => (days.includes(weekday(d)) ? 'done' : null);
  const month = (a: Activity, y: number, m: number, L: LogLookup, today = LATER): Consistency => {
    const { first, last } = monthRange(y, m);
    return consistency(a, first, last, today, L);
  };

  it('reads 100 % in every month for a goal met every week, with the sessions early or late in the week', () => {
    // Three sessions a week from Monday 28 September 2026: Monday to Wednesday, Friday to Sunday, or Monday, Wednesday
    // and Friday. Build 1.0.0 (1) read 80 % for October with the first, and 87 % for November with the second.
    const a = weekly(3, '2026-09-28');
    for (const L of [on(1, 2, 3), on(5, 6, 0), on(1, 3, 5)]) {
      expect(month(a, 2026, 10, L)).toEqual({ hits: 15, expected: 15, pct: 100 });
      expect(month(a, 2026, 11, L)).toEqual({ hits: 12, expected: 12, pct: 100 });
      expect(month(a, 2026, 12, L)).toEqual({ hits: 15, expected: 15, pct: 100 });
      expect(month(a, 2027, 1, L)).toEqual({ hits: 12, expected: 12, pct: 100 });
    }
  });
  it('gives each week to the month that holds its Thursday, whole', () => {
    const a = weekly(3, '2026-09-28');
    expect(countedRange(a, '2026-10-01', '2026-10-31')).toEqual({ from: '2026-09-28', to: '2026-11-01' });
    expect(countedRange(a, '2026-11-01', '2026-11-30')).toEqual({ from: '2026-11-02', to: '2026-11-29' });
    expect(countedRange(a, '2026-12-01', '2026-12-31')).toEqual({ from: '2026-11-30', to: '2027-01-03' });
    // Whole weeks are their own range, a range with no Thursday holds no week, and the other rules count [from, to].
    expect(countedRange(a, '2026-10-19', '2026-11-01')).toEqual({ from: '2026-10-19', to: '2026-11-01' });
    expect(countedRange(a, '2026-10-19', '2026-10-21')).toBeNull();
    expect(countedRange(mk({ type: 'daily' }, -400), '2026-10-01', '2026-10-31')).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    // An activity that lasts one week, done on two of its days: only the month of its Thursday counts it.
    const lastOfOctober = weekly(2, '2026-10-26', '2026-11-01'); // Thursday 29 October
    expect(month(lastOfOctober, 2026, 10, on(6, 0))).toEqual({ hits: 2, expected: 2, pct: 100 });
    expect(month(lastOfOctober, 2026, 11, on(6, 0))).toEqual({ hits: 0, expected: 0, pct: null });
    const firstOfDecember = weekly(2, '2026-11-30', '2026-12-06'); // Thursday 3 December
    expect(month(firstOfDecember, 2026, 11, on(1, 2))).toEqual({ hits: 0, expected: 0, pct: null });
    expect(month(firstOfDecember, 2026, 12, on(1, 2))).toEqual({ hits: 2, expected: 2, pct: 100 });
    // Thursday 31 December 2026 keeps the week across the new year in December.
    const newYear = weekly(2, '2026-12-28', '2027-01-03');
    expect(month(newYear, 2026, 12, on(6, 0))).toEqual({ hits: 2, expected: 2, pct: 100 });
    expect(month(newYear, 2027, 1, on(6, 0))).toEqual({ hits: 0, expected: 0, pct: null });
  });
  it('expects no more sessions than the days a week had, when the activity starts on a Saturday or ends on a Tuesday', () => {
    const fromSaturday = weekly(3, '2026-10-10');
    expect(consistency(fromSaturday, '2026-10-05', '2026-10-11', LATER, on(6))).toEqual({ hits: 1, expected: 2, pct: 50 });
    // The days before it started do not count.
    expect(consistency(fromSaturday, '2026-10-05', '2026-10-11', LATER, on(1, 3, 6, 0))).toEqual({ hits: 2, expected: 2, pct: 100 });
    const toTuesday = weekly(3, '2026-09-28', '2026-10-13');
    expect(consistency(toTuesday, '2026-10-12', '2026-10-18', LATER, on(1))).toEqual({ hits: 1, expected: 2, pct: 50 });
    // Nor the days after it ended.
    expect(consistency(toTuesday, '2026-10-12', '2026-10-18', LATER, on(1, 2, 3, 4))).toEqual({ hits: 2, expected: 2, pct: 100 });
    expect(consistency({ ...toTuesday, freq: { type: 'perWeek', times: 1 } }, '2026-10-12', '2026-10-18', LATER, on(2))).toEqual({ hits: 1, expected: 1, pct: 100 });
    // Its October: two whole weeks and the two days of its last one.
    expect(month(toTuesday, 2026, 10, on(1, 3, 5))).toEqual({ hits: 7, expected: 8, pct: 88 });
  });
  it('never counts the week still running against you, even one the activity ended in', () => {
    const a = weekly(3, '2026-09-28');
    // Wednesday 21 October: done on Monday, and the week has room until Sunday.
    expect(consistency(a, '2026-10-19', '2026-10-25', '2026-10-21', on(1))).toEqual({ hits: 1, expected: 1, pct: 100 });
    expect(consistency(a, '2026-10-19', '2026-10-25', '2026-10-21', NONE)).toEqual({ hits: 0, expected: 0, pct: null });
    // On its Sunday the week is still running, whatever that day holds: nothing yet, a done that leaves the goal short,
    // or a skip. Build 1.0.0 (1) counted it whole that day, with the day still open. It counts whole from the Monday after.
    expect(consistency(a, '2026-10-19', '2026-10-25', '2026-10-25', on(1))).toEqual({ hits: 1, expected: 1, pct: 100 });
    expect(consistency(a, '2026-10-19', '2026-10-25', '2026-10-25', on(1, 0))).toEqual({ hits: 2, expected: 2, pct: 100 });
    const skippedSunday: LogLookup = (_id, d) => (weekday(d) === 1 ? 'done' : weekday(d) === 0 ? 'skip' : null);
    expect(consistency(a, '2026-10-19', '2026-10-25', '2026-10-25', skippedSunday)).toEqual({ hits: 1, expected: 1, pct: 100 });
    expect(consistency(a, '2026-10-19', '2026-10-25', '2026-10-26', on(1))).toEqual({ hits: 1, expected: 3, pct: 33 });
    // October seen on Saturday the 31st: its last week ends on Sunday 1 November, so it is still running, that Sunday too.
    expect(month(a, 2026, 10, on(1), '2026-10-31')).toEqual({ hits: 5, expected: 13, pct: 38 });
    expect(month(a, 2026, 10, on(1), '2026-11-01')).toEqual({ hits: 5, expected: 13, pct: 38 });
    expect(month(a, 2026, 10, on(1), '2026-11-02')).toEqual({ hits: 5, expected: 15, pct: 33 });
    // Ended on Tuesday 20 October: that week counts once its Sunday is over, as the two days it had.
    const ended = { ...a, end: '2026-10-20' };
    expect(consistency(ended, '2026-10-19', '2026-10-25', '2026-10-22', on(1))).toEqual({ hits: 1, expected: 1, pct: 100 });
    expect(consistency(ended, '2026-10-19', '2026-10-25', '2026-10-25', on(1))).toEqual({ hits: 1, expected: 1, pct: 100 });
    expect(consistency(ended, '2026-10-19', '2026-10-25', '2026-10-26', on(1))).toEqual({ hits: 1, expected: 2, pct: 50 });
  });
  it('gives whole Monday-to-Sunday weeks, the ranges the 12-week trend asks for, what it gave before', () => {
    /** consistency() of a number of times a week before TR-157, which cut each week at from, to, the end and today. */
    const before = (a: Activity, from: DateKey, to: DateKey, today: DateKey, L: LogLookup): Consistency => {
      const start = isBefore(from, a.start) ? a.start : from;
      let last = isBefore(today, to) ? today : to;
      if (a.end && isBefore(a.end, last)) last = a.end;
      const times = Math.max(1, a.freq.times ?? 1);
      let [hits, expected] = [0, 0];
      for (let w = startOfWeek(start); !isBefore(last, w); w = addDays(w, 7)) {
        const wEnd = addDays(w, 6);
        let done = 0;
        for (let d = isBefore(w, start) ? start : w; !isBefore(isBefore(last, wEnd) ? last : wEnd, d); d = addDays(d, 1)) if (isHit(L(a.id, d))) done++;
        hits += Math.min(done, times);
        expected += isBefore(last, wEnd) ? Math.min(done, times) : times;
      }
      return { hits, expected, pct: expected ? Math.round((hits / expected) * 100) : null };
    };
    // Done, the minimum, skipped or nothing, scattered over the days. Each activity starts on a Monday, and one ends on
    // a Sunday, so every week is whole or outside its dates; the weeks run past TODAY, a Thursday.
    const states: (LogState | null)[] = ['done', null, 'min', 'skip', null, 'done', null];
    const L: LogLookup = (_id, d) => states[(toDayNumber(d) * 7919) % 11 % 7];
    let weeks = 0;
    for (const times of [1, 2, 3, 5, 7]) {
      for (const a of [weekly(times, '2026-05-04'), weekly(times, '2026-06-01', '2026-08-09')]) {
        for (let w = '2026-04-27'; isBefore(w, T(21)); w = addDays(w, 7), weeks++) {
          expect(consistency(a, w, addDays(w, 6), TODAY, L), `${times}× from ${a.start}, week of ${w}`).toEqual(before(a, w, addDays(w, 6), TODAY, L));
        }
      }
    }
    expect(weeks).toBeGreaterThan(200);
  });
});

describe('cell state and edit rules (TR-28)', () => {
  it('covers the 9 states', () => {
    const a = mk({ type: 'everyN', n: 2, anchor: 'calendar' }, -4);
    const L = logs({ [T(-4)]: 'done', [T(-2)]: 'min', [T(-6)]: 'skip' });
    expect(cellState(a, T(-4), TODAY, L)).toBe('done');
    expect(cellState(a, T(-2), TODAY, L)).toBe('min');
    expect(cellState(a, T(-6), TODAY, L)).toBe('skip'); // a log wins even outside the window
    expect(cellState(a, TODAY, TODAY, L)).toBe('pending');
    expect(cellState(a, T(-1), TODAY, L)).toBe('none');
    expect(cellState(a, T(2), TODAY, L)).toBe('future');
    expect(cellState(a, T(-3), TODAY, logs({}))).toBe('none');
    const missed = mk({ type: 'daily' }, -3);
    expect(cellState(missed, T(-1), TODAY, NONE)).toBe('missed');
    const flex = mk({ type: 'perWeek', times: 3 }, -10);
    expect(cellState(flex, T(-1), TODAY, NONE)).toBe('flex');
    expect(cellState(flex, T(1), TODAY, NONE)).toBe('flex-future');
  });
  it('the future is never editable; flexible and logged days are', () => {
    const a = mk({ type: 'everyN', n: 2, anchor: 'calendar' }, -4);
    expect(isEditable(a, T(2), TODAY, NONE)).toBe(false);
    expect(isEditable(a, TODAY, TODAY, NONE)).toBe(true);
    expect(isEditable(a, T(-1), TODAY, NONE)).toBe(false); // not due
    expect(isEditable(a, T(-1), TODAY, logs({ [T(-1)]: 'done' }))).toBe(true);
    expect(isEditable(mk({ type: 'perWeek', times: 2 }, -10), T(-3), TODAY, NONE)).toBe(true);
  });
  it('taps cycle empty → done → minimum → skipped → empty', () => {
    expect(nextLogState(null)).toBe('done');
    expect(nextLogState('done')).toBe('min');
    expect(nextLogState('min')).toBe('skip');
    expect(nextLogState('skip')).toBeNull();
  });
});

describe('presets and descriptions (TR-29)', () => {
  it('apply and detect are inverses for every preset', () => {
    for (const id of PRESET_IDS) expect(activePreset(applyPreset(defaultRule(), id))).toBe(id);
  });
  it('every other day owns n = 2; any other n is the "every N days" preset', () => {
    const r = applyPreset(defaultRule(), 'everyOtherDay');
    expect(activePreset(r)).toBe('everyOtherDay');
    // The canvas keeps the "every N days" chip lit while the stepper moves.
    expect(activePreset({ ...r, n: 3 })).toBe('everyN');
    expect(activePreset({ ...r, n: 7 })).toBe('everyN');
    expect(applyPreset({ ...r, n: 7 }, 'everyN').n).toBe(7);
  });
  it('changing a parameter unselects the preset', () => {
    const r = applyPreset(defaultRule(), 'mwf');
    expect(activePreset({ ...r, days: [1, 2] })).toBeNull();
  });
  it('localized cycle steps still match the cycle preset', () => {
    const steps: CycleStep[] = [{ label: 'Empuje' }, { label: 'Jalón' }, { label: 'Pierna' }, { label: 'Descanso', rest: true }];
    const es = applyPreset(defaultRule(), 'pushPullLegs', { cycleSteps: steps });
    expect(activePreset(es, { cycleSteps: [steps] })).toBe('pushPullLegs');
    expect(activePreset(es, { cycleSteps: [PUL ?? [], steps] })).toBe('pushPullLegs');
    expect(activePreset(es)).toBeNull(); // the engine knows only the English steps; the editor passes the others
    expect(signature(es)).toBe('cycle:xxxr');
  });
  it('a cycle is the P/U/L cycle only with its own steps, in their order (TR-33, TR-137)', () => {
    const cycle = (...labels: string[]): FrequencyRule => ({ ...defaultRule(), type: 'cycle', steps: labels.map((label) => (label === 'Rest' ? { label, rest: true } : { label })) });
    expect(activePreset(cycle('Push', 'Pull', 'Legs', 'Rest'))).toBe('pushPullLegs');
    expect(activePreset(cycle('Legs', 'Push', 'Pull', 'Rest'))).toBeNull(); // Legs dragged to the front, Rest still last
    expect(activePreset(cycle('Pull', 'Push', 'Legs', 'Rest'))).toBeNull();
    expect(activePreset(cycle('Rest', 'Push', 'Pull', 'Legs'))).toBeNull();
    expect(activePreset(cycle('Arms', 'Back', 'Core', 'Rest'))).toBeNull(); // steps someone wrote
    expect(activePreset(cycle('Push', 'Pull', 'Legs'))).toBeNull();
    expect(activePreset({ ...defaultRule(), type: 'cycle', steps: undefined })).toBeNull();
    // As SQLite gives the steps back: rest: false on the ones that are not a rest.
    expect(activePreset({ ...defaultRule(), type: 'cycle', steps: (PUL ?? []).map((s) => ({ ...s, rest: !!s.rest })) })).toBe('pushPullLegs');
    // The anchor is not part of the preset, as for every other one.
    expect(activePreset({ ...cycle('Push', 'Pull', 'Legs', 'Rest'), anchor: 'relative' })).toBe('pushPullLegs');
  });
  it('applying a preset keeps the anchor and other parameters', () => {
    const r = applyPreset({ ...defaultRule(), anchor: 'relative', times: 5 }, 'everyOtherDay');
    expect(r.anchor).toBe('relative');
    expect(r.times).toBe(5);
    expect(r.n).toBe(2);
  });
  it('describes rules structurally (N = 1 is daily)', () => {
    expect(describeFrequency({ type: 'everyN', n: 1 })).toEqual({ kind: 'daily' });
    expect(describeFrequency({ type: 'everyN', n: 3, anchor: 'relative' })).toEqual({ kind: 'everyN', n: 3, relative: true });
    expect(describeFrequency({ type: 'cycle', steps: PUL, anchor: 'relative' })).toEqual({ kind: 'cycle', steps: PUL, relative: true });
  });
  it('gives cycle steps distinct letters (Push / Pull / Legs → P / U / L)', () => {
    expect(cycleLetters(PUL ?? [])).toEqual(['P', 'U', 'L', '']);
    expect(cycleLetters([{ label: 'Empuje' }, { label: 'Jalón' }, { label: 'Pierna' }, { label: 'Descanso', rest: true }])).toEqual(['E', 'J', 'P', '']);
    expect(cycleLetters([{ label: 'A' }, { label: 'A' }])).toEqual(['A', 'A']);
  });
  it('validates editor rules', () => {
    expect(validateRule({ type: 'weekdays', days: [] })).toEqual(['weekdays.empty']);
    expect(validateRule({ type: 'cycle', steps: [{ label: 'R', rest: true }] })).toEqual(['cycle.noActiveStep']);
    expect(validateRule({ type: 'everyN', n: 40 })).toEqual(['everyN.range']);
    expect(validateRule({ type: 'perWeek', times: 0 })).toEqual(['perWeek.range']);
    expect(validateRule(applyPreset(defaultRule(), 'mwf'))).toEqual([]);
  });
});

describe('today list', () => {
  it('excludes archived activities and ones that start in the future', () => {
    const list = [
      mk({ type: 'daily' }, -1, undefined, { id: 'active' }),
      mk({ type: 'daily' }, -1, undefined, { id: 'archived', archived: true }),
      mk({ type: 'daily' }, 3, undefined, { id: 'later' }),
    ];
    expect(dueToday(list, TODAY, NONE).map((a) => a.id)).toEqual(['active']);
  });
});

describe('each history is read once per lookup (TR-78)', () => {
  /** Day keys by day number, so the walks below step through numbers (string dates made this test slow). */
  const keys = new Map<number, DateKey>();
  const key = (n: number): DateKey => keys.get(n) ?? keys.set(n, fromDayNumber(n)).get(n)!;

  /**
   * Before TR-78 the engine walked the history again for every question. Those walks stay here as the
   * reference: keeping what it works out per lookup must not change a single answer, whatever the order of asking.
   */
  const walk = {
    lastDoneBefore(a: Activity, date: DateKey, L: LogLookup): DateKey | null {
      const start = toDayNumber(a.start);
      for (let n = toDayNumber(date) - 1; n >= start; n--) if (isHit(L(a.id, key(n)))) return key(n);
      return null;
    },
    cycleStep(a: Activity, date: DateKey, L: LogLookup): CycleStep | null {
      const steps = a.freq.steps ?? [];
      const [first, day] = [toDayNumber(a.start), toDayNumber(date)];
      if (!steps.length || day < first) return null;
      if (a.freq.anchor !== 'relative') return steps[(day - first) % steps.length];
      let p = 0;
      // The walk set off from the start as written and stepped day by day up to `date`.
      for (let n = first; n < day; n++) if (steps[p % steps.length].rest || L(a.id, n === first ? a.start : key(n))) p++;
      return steps[p % steps.length];
    },
    isDue(a: Activity, date: DateKey, L: LogLookup): boolean {
      // Only the rules that count from the last time walk the history; for the others this is the engine itself.
      if (!isRelative(a) || !inWindow(a, date)) return isDue(a, date, L);
      if (a.freq.type === 'everyN') {
        const last = walk.lastDoneBefore(a, date, L);
        return last ? daysBetween(last, date) >= Math.max(1, a.freq.n ?? 1) : true;
      }
      const st = walk.cycleStep(a, date, L);
      return !!st && !st.rest;
    },
    nextDue(a: Activity, from: DateKey, L: LogLookup): DateKey | null {
      for (let i = 1; i <= 120; i++) if (walk.isDue(a, addDays(from, i), L)) return addDays(from, i);
      return null;
    },
    pendingSince(a: Activity, today: DateKey, L: LogLookup): DateKey | null {
      if (!isRelative(a) || !walk.isDue(a, today, L) || L(a.id, today)) return null;
      let d = today;
      for (let p = addDays(d, -1); inWindow(a, p) && walk.isDue(a, p, L) && !L(a.id, p); p = addDays(p, -1)) d = p;
      return d === today ? null : d;
    },
    projectedLookup(a: Activity, today: DateKey, until: DateKey, L: LogLookup): LogLookup {
      const sim = new Set<DateKey>();
      const PL: LogLookup = (id, k) => L(id, k) ?? (id === a.id && sim.has(k) ? 'done' : null);
      for (const d of eachDay(today, until)) if (!L(a.id, d) && walk.isDue(a, d, PL)) sim.add(d);
      return PL;
    },
    simulatePerfect(a: Activity, until: DateKey): LogLookup {
      const sim = new Set<DateKey>();
      const PL: LogLookup = (id, k) => (id === a.id && sim.has(k) ? 'done' : null);
      for (const d of eachDay(a.start, until)) if (walk.isDue(a, d, PL)) sim.add(d);
      return PL;
    },
    /** For the rules that count from the last time: a run of due days with nothing logged is one chance. */
    consistency(a: Activity, from: DateKey, to: DateKey, today: DateKey, L: LogLookup): Consistency {
      let hits = 0;
      let expected = 0;
      let open = false;
      for (const d of eachDay(from, to)) {
        if (isBefore(today, d) || !walk.isDue(a, d, L)) {
          open = false;
          continue;
        }
        const st = L(a.id, d);
        if (!open && (st || d !== today)) expected++;
        if (isHit(st)) hits++;
        open = !st;
      }
      return { hits, expected, pct: expected ? Math.round((hits / expected) * 100) : null };
    },
  };

  /** Seeded random numbers (xorshift), so a failing case comes back the same on every run. */
  function random(seed: number): () => number {
    return () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
  }
  function shuffle<X>(xs: X[], rnd: () => number): X[] {
    const out = [...xs];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  /** Every 1–7 days since the last time, or a cycle that waits, of 1–5 steps with rests anywhere (even only rests). */
  function randomRule(rnd: () => number): FrequencyRule {
    if (rnd() < 0.5) return { type: 'everyN', n: 1 + Math.floor(rnd() * 7), anchor: 'relative' };
    const steps = Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, i) => ({ label: `S${i}`, rest: rnd() < 0.35 }));
    return { type: 'cycle', steps, anchor: 'relative' };
  }
  /** Logs from 100 days ago to 10 days ahead, thick or thin, done, minimum and skipped mixed, often with a long gap. */
  function randomLogs(id: string, rnd: () => number, into = new Map<string, LogState>()): Map<string, LogState> {
    const density = rnd();
    const gapFrom = Math.floor(rnd() * 100) - 100;
    const gapTo = gapFrom + (rnd() < 0.5 ? 20 + Math.floor(rnd() * 60) : 0);
    for (let i = -100; i <= 10; i++) {
      const r = rnd();
      if ((i < gapFrom || i >= gapTo) && r < density) into.set(`${id}|${T(i)}`, r < density * 0.6 ? 'done' : r < density * 0.8 ? 'min' : 'skip');
    }
    return into;
  }
  /** A lookup that counts how often each day is read. */
  function counting(logs: Map<string, LogState>): { L: LogLookup; reads: Map<DateKey, number>; total: () => number } {
    const reads = new Map<DateKey, number>();
    const L: LogLookup = (id, d) => {
      reads.set(d, (reads.get(d) ?? 0) + 1);
      return logs.get(`${id}|${d}`) ?? null;
    };
    return { L, reads, total: () => [...reads.values()].reduce((s, n) => s + n, 0) };
  }

  it('gives the answers of the day-by-day walks, in any order, through every way in', () => {
    const rnd = random(78);
    const days = eachDay(T(-105), T(30));
    const differences: string[] = [];
    let checks = 0;
    const same = (what: string, got: unknown, want: unknown) => {
      checks++;
      if (got !== want && JSON.stringify(got) !== JSON.stringify(want)) differences.push(`${what}: ${JSON.stringify(got)}, the walk says ${JSON.stringify(want)}`);
    };
    for (let k = 0; k < 30; k++) {
      // Two activities share every lookup, as on Today, and neither may get what was worked out for the other.
      const a = mk(randomRule(rnd), 3 - Math.floor(rnd() * 100), rnd() < 0.2 ? Math.floor(rnd() * 40) - 30 : undefined);
      const b = mk(randomRule(rnd), 3 - Math.floor(rnd() * 100), undefined, { id: 'b' });
      const logs = randomLogs('b', rnd, randomLogs('a', rnd));
      const lookup = (): LogLookup => (id, d) => logs.get(`${id}|${d}`) ?? null;
      const L = lookup();
      const cold = lookup();
      for (const x of [a, b]) {
        const tag = `${x.id} ${JSON.stringify(x.freq)} from ${x.start} to ${x.end ?? '…'}`;
        // First the ways the screens come in, each asking in its own order (Stats, Today, Month, the editor).
        const windows: [DateKey, DateKey][] = [[x.start, TODAY], [T(-60), T(-31)], [T(-30), TODAY], [T(-6), T(7)]];
        for (const [from, to] of windows) {
          same(`${tag}: consistency ${from}…${to}`, consistency(x, from, to, TODAY, L), walk.consistency(x, from, to, TODAY, L));
        }
        same(`${tag}: pendingSince`, pendingSince(x, TODAY, L), walk.pendingSince(x, TODAY, L));
        same(`${tag}: nextDue`, nextDue(x, TODAY, L), walk.nextDue(x, TODAY, L));
        const PL = projectedLookup(x, TODAY, T(30), L);
        const SL = simulatePerfect(x, T(30));
        const [wantPL, wantSL] = [walk.projectedLookup(x, TODAY, T(30), L), walk.simulatePerfect(x, T(30))];
        for (const d of days) {
          same(`${tag}: projected ${d}`, PL(x.id, d), wantPL(x.id, d));
          same(`${tag}: perfect ${d}`, SL(x.id, d), wantSL(x.id, d));
        }
        // Then single days in a shuffled order: on those lookups, and on a fresh one that a late day may fill first.
        for (const X of [L, PL, SL, cold]) {
          for (const d of shuffle(days, rnd).slice(0, 40)) {
            same(`${tag}: isDue ${d}`, isDue(x, d, X), walk.isDue(x, d, X));
            same(`${tag}: lastDoneBefore ${d}`, lastDoneBefore(x, d, X), walk.lastDoneBefore(x, d, X));
            same(`${tag}: cycleStep ${d}`, cycleStep(x, d, X), walk.cycleStep(x, d, X));
          }
        }
        // And the ways in again on the lookup that was filled in that shuffled order.
        same(`${tag}: consistency after shuffled days`, consistency(x, x.start, TODAY, TODAY, cold), walk.consistency(x, x.start, TODAY, TODAY, cold));
        same(`${tag}: pendingSince after shuffled days`, pendingSince(x, TODAY, cold), walk.pendingSince(x, TODAY, cold));
        same(`${tag}: nextDue after shuffled days`, nextDue(x, TODAY, cold), walk.nextDue(x, TODAY, cold));
      }
    }
    expect(differences.slice(0, 5)).toEqual([]);
    expect(checks).toBeGreaterThan(30_000);
  });

  it('previews a start still being typed in the editor as the walks did', () => {
    // The editor previews on every keystroke, so the draft's start can be unpadded or not a date yet.
    const rules: FrequencyRule[] = [{ type: 'everyN', n: 3, anchor: 'relative' }, { type: 'cycle', steps: PUL, anchor: 'relative' }];
    for (const start of ['2026-8-3', '2026-08-3', '2026-8-03', '2026-08-0', '2026-0', '']) {
      for (const freq of rules) {
        const a = mk(freq, 0, undefined, { start });
        const SL = simulatePerfect(a, T(30));
        const want = walk.simulatePerfect(a, T(30));
        expect(SL(a.id, start)).toBe(want(a.id, start));
        for (const d of eachDay(T(-30), T(30))) {
          expect(SL(a.id, d)).toBe(want(a.id, d));
          expect(isDue(a, d, SL)).toBe(walk.isDue(a, d, SL));
          expect(cycleStep(a, d, SL)).toBe(walk.cycleStep(a, d, SL));
        }
        expect(nextDue(a, TODAY, SL)).toBe(walk.nextDue(a, TODAY, SL));
      }
    }
  });

  it('reads each day of a year-old cycle that waits once, whatever days are asked about', () => {
    const a = mk({ type: 'cycle', steps: PUL, anchor: 'relative' }, -365);
    const logs = new Map<string, LogState>();
    for (let i = -365; i < 0; i++) if (i % 5) logs.set(`a|${T(i)}`, i % 7 ? 'done' : 'skip');
    const { L, reads } = counting(logs);
    for (const d of shuffle(eachDay(T(-365), TODAY), random(365))) {
      cycleStep(a, d, L);
      isDue(a, d, L);
    }
    // Rest days are used up without a look at the log, so only the other days are read, each once (it was up to 730).
    expect(Math.max(...reads.values())).toBe(1);
    expect(reads.size).toBeLessThanOrEqual(365);
  });

  it('reads under 2,000 days for "pending since" a year after the last time', () => {
    // Every 3 days since the last time: done on time for 200 days, then nothing for a year.
    const a = mk({ type: 'everyN', n: 3, anchor: 'relative' }, -565);
    const logs = new Map<string, LogState>();
    for (let i = -565; i < -365; i += 3) logs.set(`a|${T(i)}`, 'done');
    const { L, total } = counting(logs);
    expect(pendingSince(a, TODAY, L)).toBe(T(-364));
    expect(total()).toBeLessThan(2000); // the walks read 67,892
  });
});

describe('optional streaks (TR-97)', () => {
  // TODAY is Thursday 27 August 2026. A streak counts the scheduled days done in a row, up to today.
  /** The logs of the days `from`..`to` (offsets from today), each in the state `state`. */
  const span = (from: number, to: number, state: LogState = 'done'): Record<DateKey, LogState> => Object.fromEntries(eachDay(T(from), T(to)).map((d) => [d, state]));
  const daily = mk({ type: 'daily' }, -60);
  const days = (count: number) => ({ count, unit: 'days' });

  it('offers 0, 1 or 2 grace days, and starts with 1', () => {
    expect([...GRACE_DAYS]).toEqual([0, 1, 2]);
    expect(DEFAULT_GRACE_DAYS).toBe(1);
    expect([0, 1, 2, 3, '1', null].map(isGraceDays)).toEqual([true, true, true, false, false, false]);
  });
  it('counts the scheduled days done in a row, and today once it is done', () => {
    expect(streak(daily, TODAY, logs(span(-12, -1)))).toEqual(days(12));
    expect(streak(daily, TODAY, logs(span(-12, 0)))).toEqual(days(13));
    expect(streak(daily, TODAY, NONE)).toEqual(days(0));
  });
  it('never breaks on today while it is pending, whatever the grace', () => {
    for (const grace of GRACE_DAYS) expect(streak(daily, TODAY, logs(span(-5, -1)), grace), `grace ${grace}`).toEqual(days(5));
  });
  it('counts the minimum as done', () => {
    expect(streak(daily, TODAY, logs({ ...span(-6, -4), ...span(-3, -1, 'min') }), 0)).toEqual(days(6));
  });
  it('is neither broken nor counted by a skip, which is a decision', () => {
    for (const grace of GRACE_DAYS) expect(streak(daily, TODAY, logs({ ...span(-9, -5), [T(-4)]: 'skip', ...span(-3, -1) }), grace), `grace ${grace}`).toEqual(days(8));
  });
  it('is never broken by an off day', () => {
    const mwf = mk({ type: 'weekdays', days: [1, 3, 5] }, -60);
    const done = Object.fromEntries(eachDay(T(-27), T(-1)).filter((d) => [1, 3, 5].includes(weekday(d))).map((d) => [d, 'done' as LogState]));
    expect(Object.keys(done)).toHaveLength(12);
    expect(streak(mwf, TODAY, logs(done), 0)).toEqual(days(12));
    // A cycle's rest days are off days too: Push, Pull and Legs done for two rounds.
    const cycle = mk({ type: 'cycle', steps: PUL }, -8);
    const rounds = Object.fromEntries(eachDay(T(-8), T(-1)).filter((d) => isDue(cycle, d, NONE)).map((d) => [d, 'done' as LogState]));
    expect(streak(cycle, TODAY, logs(rounds), 0)).toEqual(days(6));
  });
  it('does not count a day logged on an off day, which an edit can leave', () => {
    const everyOther = mk({ type: 'everyN', n: 2 }, -10); // due on -10, -8, -6, -4, -2, 0
    expect(streak(everyOther, TODAY, logs(span(-10, -1)), 0)).toEqual(days(5));
  });
  it('survives as many missed days in a row as there are grace days, and no more; a missed day never counts', () => {
    const oneMissed = logs({ ...span(-9, -5), ...span(-3, -1) });
    expect(streak(daily, TODAY, oneMissed, 0)).toEqual(days(3));
    expect(streak(daily, TODAY, oneMissed, 1)).toEqual(days(8));
    expect(streak(daily, TODAY, oneMissed)).toEqual(days(8)); // one grace day unless told otherwise
    const twoMissed = logs({ ...span(-9, -6), ...span(-3, -1) });
    expect(streak(daily, TODAY, twoMissed, 1)).toEqual(days(3));
    expect(streak(daily, TODAY, twoMissed, 2)).toEqual(days(7));
    // Each miss is forgiven on its own, as long as no more than the grace days come in a row.
    const everyThird = logs({ ...span(-9, -8), ...span(-6, -5), ...span(-3, -2) });
    expect(streak(daily, TODAY, everyThird, 1)).toEqual(days(6));
  });
  it('keeps its count while the last days missed are within the grace days, and is 0 past them', () => {
    const missedYesterday = logs(span(-9, -2));
    expect(streak(daily, TODAY, missedYesterday, 1)).toEqual(days(8));
    expect(streak(daily, TODAY, missedYesterday, 0)).toEqual(days(0));
    const missedTwo = logs(span(-9, -3));
    expect(streak(daily, TODAY, missedTwo, 1)).toEqual(days(0));
    expect(streak(daily, TODAY, missedTwo, 2)).toEqual(days(7));
  });
  it('counts misses in a row across a skip, which forgives nothing', () => {
    const l = logs({ ...span(-9, -5), [T(-3)]: 'skip', ...span(-1, -1) });
    expect(streak(daily, TODAY, l, 1)).toEqual(days(1));
    expect(streak(daily, TODAY, l, 2)).toEqual(days(6));
  });
  it('reads a rule that counts from the last time day by day, as the grid draws it: a day late is a missed day', () => {
    const everyTwo = mk({ type: 'everyN', n: 2, anchor: 'relative' }, -20);
    const onTime = Object.fromEntries([-20, -18, -16, -14, -12, -10, -8, -6, -4, -2].map((o) => [T(o), 'done' as LogState]));
    expect(streak(everyTwo, TODAY, logs(onTime), 0)).toEqual(days(10));
    // Due on -8, done a day late on -7: one missed day, then due again from -5.
    const late = Object.fromEntries([-20, -18, -16, -14, -12, -10, -7, -5, -3, -1].map((o) => [T(o), 'done' as LogState]));
    expect(streak(everyTwo, TODAY, logs(late), 0)).toEqual(days(4));
    expect(streak(everyTwo, TODAY, logs(late), 1)).toEqual(days(10));
    // Due again on +1: today is an off day, and breaks nothing.
    expect(isDue(everyTwo, TODAY, logs(late))).toBe(false);
  });
  it('keeps the streak an ended activity ended with, and counts nothing before a start', () => {
    const ended = mk({ type: 'daily' }, -30, -10);
    expect(streak(ended, TODAY, logs(span(-14, -10)), 0)).toEqual(days(5));
    expect(streak(mk({ type: 'daily' }, -3), TODAY, logs(span(-10, -1)), 0)).toEqual(days(3));
    expect(streak(mk({ type: 'daily' }, 5), TODAY, logs(span(-10, 0)), 0)).toEqual(days(0));
  });

  describe('a number of times a week counts weeks', () => {
    // The running week starts on Monday 24 August (offset -3); the three before it on -10, -17 and -24.
    const weekly = mk({ type: 'perWeek', times: 3 }, -60);
    const weeksIn = (count: number) => ({ count, unit: 'weeks' });
    /** `n` sessions from the Monday at `offset`. */
    const sessions = (offset: number, n: number, state: LogState = 'done') => span(offset, offset + n - 1, state);

    it('counts each week whose goal was met, and the running one once it is', () => {
      const met = { ...sessions(-24, 3), ...sessions(-17, 3), ...sessions(-10, 4) };
      expect(startOfWeek(TODAY)).toBe(T(-3));
      expect(streak(weekly, TODAY, logs(met), 0)).toEqual(weeksIn(3));
      expect(streak(weekly, TODAY, logs({ ...met, ...sessions(-3, 2) }), 0)).toEqual(weeksIn(3)); // 2 of 3 so far
      expect(streak(weekly, TODAY, logs({ ...met, ...sessions(-3, 3) }), 0)).toEqual(weeksIn(4));
    });
    it('is never broken by the week still running, on its Sunday either', () => {
      const met = { ...sessions(-24, 3), ...sessions(-17, 3), ...sessions(-10, 3) };
      const sunday = T(3);
      expect(streak(weekly, sunday, logs(met), 0)).toEqual(weeksIn(3));
      expect(streak(weekly, addDays(sunday, 1), logs(met), 0)).toEqual(weeksIn(0)); // the week is over, with nothing done
    });
    it('counts the sessions a past week fell short by as the misses the grace days forgive', () => {
      const shortByOne = { ...sessions(-24, 3), ...sessions(-17, 2), ...sessions(-10, 3) };
      expect(streak(weekly, TODAY, logs(shortByOne), 0)).toEqual(weeksIn(1));
      expect(streak(weekly, TODAY, logs(shortByOne), 1)).toEqual(weeksIn(2)); // the short week is forgiven, not counted
      const shortByTwo = { ...sessions(-24, 3), ...sessions(-17, 1), ...sessions(-10, 3) };
      expect(streak(weekly, TODAY, logs(shortByTwo), 1)).toEqual(weeksIn(1));
      expect(streak(weekly, TODAY, logs(shortByTwo), 2)).toEqual(weeksIn(2));
      // Once a week: one missed week is one miss, two in a row are two.
      const once = mk({ type: 'perWeek', times: 1 }, -60);
      expect(streak(once, TODAY, logs({ ...sessions(-31, 1), ...sessions(-24, 1), ...sessions(-10, 1) }), 1)).toEqual(weeksIn(3));
      expect(streak(once, TODAY, logs({ ...sessions(-31, 1), ...sessions(-10, 1) }), 1)).toEqual(weeksIn(1));
    });
    it('asks a week for one session fewer for each skip, and for nothing of a week skipped whole', () => {
      const withSkip = { ...sessions(-24, 3), ...sessions(-17, 2), [T(-13)]: 'skip' as LogState, ...sessions(-10, 3) };
      expect(streak(weekly, TODAY, logs(withSkip), 0)).toEqual(weeksIn(3));
      const skippedWhole = { ...sessions(-24, 3), ...sessions(-17, 3, 'skip'), ...sessions(-10, 3) };
      expect(streak(weekly, TODAY, logs(skippedWhole), 0)).toEqual(weeksIn(2));
    });
    it('asks a week the activity only partly covers for no more sessions than its days', () => {
      const fromSaturday = mk({ type: 'perWeek', times: 3 }, -12); // Saturday 15 August: two days of its first week
      expect(weekday(T(-12))).toBe(6);
      expect(streak(fromSaturday, TODAY, logs({ ...span(-12, -11), ...sessions(-10, 3) }), 0)).toEqual(weeksIn(2));
      expect(streak(fromSaturday, TODAY, logs({ [T(-12)]: 'done', ...sessions(-10, 3) }), 0)).toEqual(weeksIn(1));
    });
  });

  it('reads each day of a year of history once', () => {
    const a = mk({ type: 'everyN', n: 2, anchor: 'relative' }, -365);
    const map = new Map<string, LogState>();
    for (let i = -365; i < 0; i += 2) map.set(`a|${T(i)}`, 'done');
    const reads = new Map<string, number>();
    const L: LogLookup = (id, date) => {
      reads.set(date, (reads.get(date) ?? 0) + 1);
      return map.get(`${id}|${date}`) ?? null;
    };
    expect(streak(a, TODAY, L, 1).count).toBe(183);
    // Once for the rule, which keeps what it works out per lookup (TR-78), and once for the day's own state.
    expect(Math.max(...reads.values())).toBeLessThanOrEqual(2);
  });
});
