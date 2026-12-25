/** Pauses (TR-167): days that are not due, remind of nothing and count neither for nor against. */
import { describe, expect, it } from 'vitest';
import { addDays, cellState, consistency, dueToday, eachDay, futureState, isDue, isEditable, isPaused, nextDue, pausedDays, pauseGroups, pauseOn, projectedLookup, resumedOn, streak, tidyPauses, weekday, withoutPause, withPause, type Activity, type DateKey, type FrequencyRule, type LogLookup, type LogState } from './index';

const activity = (freq: FrequencyRule, over: Partial<Activity> = {}): Activity => ({ id: 'a', name: 'A', icon: 'run', color: 'sky', record: 'check', start: '2026-08-01', end: null, reminder: '08:00', archived: false, freq, ...over });
const logs = (days: Record<DateKey, LogState>): LogLookup => (_, d) => days[d] ?? null;
const done = (...days: DateKey[]) => logs(Object.fromEntries(days.map((d) => [d, 'done' as const])));
const NOTHING: LogLookup = () => null;
const daily: FrequencyRule = { type: 'daily' };
const TRIP = { from: '2026-08-10', to: '2026-08-16' };

describe('the dates of a pause (TR-167)', () => {
  it('holds both its ends, and has no last day until it is resumed', () => {
    const a = activity(daily, { pauses: [TRIP] });
    expect(['2026-08-09', '2026-08-10', '2026-08-16', '2026-08-17'].map((d) => isPaused(a, d))).toEqual([false, true, true, false]);
    expect(isPaused(activity(daily, { pauses: [{ from: '2026-08-10', to: null }] }), '2031-01-01')).toBe(true);
    expect(isPaused(activity(daily), '2026-08-10')).toBe(false);
  });
  it('keeps them in order, joins the ones that overlap or touch, and leaves out what is no pause', () => {
    expect(tidyPauses([{ from: '2026-08-20', to: '2026-08-22' }, TRIP, { from: '2026-08-15', to: '2026-08-19' }])).toEqual([{ from: '2026-08-10', to: '2026-08-22' }]);
    expect(tidyPauses([{ from: '2026-08-20', to: '2026-08-22' }, TRIP])).toEqual([TRIP, { from: '2026-08-20', to: '2026-08-22' }]);
    expect(tidyPauses([{ from: '2026-08-12', to: null }, TRIP])).toEqual([{ from: '2026-08-10', to: null }]);
    expect(tidyPauses([{ from: '2026-08-12', to: '2026-08-13' }, TRIP])).toEqual([TRIP]); // one inside another
    expect(tidyPauses([null, 3, {}, { from: '2026-02-30', to: null }, { from: '2026-08-10', to: '2026-08-01' }, { from: '2026-08-10', to: 'soon' }])).toEqual([]);
    expect(tidyPauses('2026-08-10')).toEqual([]);
  });
  it('counts the days of a stretch that are paused without walking them, as a walk does', () => {
    const a = activity(daily, { pauses: [TRIP, { from: '2026-08-20', to: '2026-08-20' }, { from: '2026-09-05', to: null }] });
    for (const [from, to] of [['2026-08-01', '2026-08-31'], ['2026-08-12', '2026-08-14'], ['2026-08-16', '2026-09-10'], ['2026-08-17', '2026-08-19'], ['2026-09-06', '2026-09-30']]) {
      expect(pausedDays(a, from, to), `${from} ${to}`).toBe(eachDay(from, to).filter((d) => isPaused(a, d)).length);
    }
    expect(pausedDays(a, '2026-09-05', '9999-12-31')).toBeGreaterThan(2_000_000); // an open one, at once
  });
  it('resumes by ending yesterday and keeping the days already paused, or leaves no pause when it started today', () => {
    const a = activity(daily, { pauses: [{ from: '2026-08-10', to: null }] });
    expect(resumedOn(a, '2026-08-13').pauses).toEqual([{ from: '2026-08-10', to: '2026-08-12' }]);
    expect(resumedOn(a, '2026-08-10').pauses).toEqual([]);
    expect(resumedOn(a, '2026-08-09')).toBe(a); // not paused that day
    expect(isDue(resumedOn(a, '2026-08-13'), '2026-08-13', NOTHING)).toBe(true);
  });
  it('is taken away whole, and leaves the others', () => {
    const later = { from: '2026-08-20', to: null };
    const a = withPause(withPause(activity(daily), TRIP), later);
    expect(withoutPause(a, TRIP).pauses).toEqual([later]);
    expect(withoutPause(a, { from: '2026-08-10', to: null })).toBe(a); // no such pause
  });
  it('is one for every activity that shares it, the latest first', () => {
    const gym = activity(daily, { id: 'gym', pauses: [TRIP] });
    const read = activity(daily, { id: 'read', pauses: [TRIP, { from: '2026-08-20', to: null }] });
    expect(pauseGroups([gym, read, activity(daily)]).map((g) => [g.pause.from, g.activities.map((a) => a.id)])).toEqual([['2026-08-20', ['read']], ['2026-08-10', ['gym', 'read']]]);
  });
});

describe('a paused day is never due (TR-167)', () => {
  const RULES: FrequencyRule[] = [daily, { type: 'everyN', n: 2, anchor: 'calendar' }, { type: 'everyN', n: 3, anchor: 'relative' }, { type: 'weekdays', days: [1, 3, 5] }, { type: 'perWeek', times: 3 }, { type: 'cycle', anchor: 'calendar', steps: [{ label: 'Push' }, { label: 'Rest', rest: true }] }, { type: 'cycle', anchor: 'relative', steps: [{ label: 'Push' }, { label: 'Pull' }] }];
  it('whatever its frequency, and is gone from Today, with its next day after the pause', () => {
    for (const freq of RULES) {
      const a = activity(freq, { pauses: [TRIP] });
      for (const d of eachDay(TRIP.from, TRIP.to)) {
        expect(isDue(a, d, NOTHING), `${freq.type} ${d}`).toBe(false);
        expect(dueToday([a], d, NOTHING), `${freq.type} ${d}`).toEqual([]);
      }
      const next = nextDue(a, '2026-08-12', NOTHING);
      expect(next && next > TRIP.to, `${freq.type} ${next}`).toBe(true);
    }
  });
  it('goes on counting under a rule that follows the calendar, and waits under one that counts from the last time', () => {
    const treatment = activity({ type: 'everyN', n: 2, anchor: 'calendar' }, { pauses: [TRIP] }); // the 1st, the 3rd, …
    expect(eachDay('2026-08-07', '2026-08-21').filter((d) => isDue(treatment, d, NOTHING))).toEqual(['2026-08-07', '2026-08-09', '2026-08-17', '2026-08-19', '2026-08-21']);
    const plants = activity({ type: 'everyN', n: 3, anchor: 'relative' }, { pauses: [TRIP] });
    const L = done('2026-08-08');
    expect(nextDue(plants, '2026-08-09', L)).toBe('2026-08-17'); // due the 11th, in the pause: the day after it
    const PL = projectedLookup(plants, '2026-08-17', '2026-08-31', done('2026-08-08', '2026-08-17'));
    expect(eachDay('2026-08-18', '2026-08-31').filter((d) => futureState(plants, d, PL) === 'future')).toEqual(['2026-08-20', '2026-08-23', '2026-08-26', '2026-08-29']);
  });
  it('is its own state in Month, past and to come, unless the day holds a log, which can still be changed', () => {
    for (const freq of RULES) {
      const a = activity(freq, { pauses: [TRIP, { from: '2026-08-25', to: null }] });
      expect(cellState(a, '2026-08-12', '2026-08-18', NOTHING), freq.type).toBe('paused');
      expect(futureState(a, '2026-08-27', NOTHING), freq.type).toBe('paused');
      expect(cellState(a, '2026-08-27', '2026-08-18', NOTHING), freq.type).toBe('paused');
      expect(isEditable(a, '2026-08-12', '2026-08-18', NOTHING), freq.type).toBe(false);
      expect(cellState(a, '2026-08-12', '2026-08-18', done('2026-08-12')), freq.type).toBe('done');
      expect(isEditable(a, '2026-08-12', '2026-08-18', done('2026-08-12')), freq.type).toBe(true);
    }
    // Outside the activity's dates there is nothing to pause.
    expect(cellState(activity(daily, { start: '2026-08-12', pauses: [TRIP] }), '2026-08-11', '2026-08-18', NOTHING)).toBe('none');
  });
});

describe('a paused day counts neither for nor against (TR-167)', () => {
  const month = (a: Activity, L: LogLookup, today = '2026-09-10') => consistency(a, '2026-08-01', '2026-08-31', today, L);
  it('leaves a month done on every other day at 100 %, over the days that were left', () => {
    const a = activity(daily, { pauses: [TRIP] });
    const L = done(...eachDay('2026-08-01', '2026-08-31').filter((d) => !isPaused(a, d)));
    expect(month(a, L)).toMatchObject({ expected: 24, hits: 24, pct: 100 });
    expect(month({ ...a, pauses: [] }, L)).toMatchObject({ expected: 31, hits: 24 }); // without the pause, 7 misses
  });
  it('counts nothing logged on a paused day, a skip included', () => {
    const a = activity(daily, { pauses: [TRIP] });
    const L = logs({ '2026-08-09': 'done', '2026-08-11': 'done', '2026-08-12': 'skip' });
    expect(month(a, L)).toMatchObject({ expected: 24, hits: 1 });
  });
  it('has no number in a month paused whole', () => {
    expect(month(activity(daily, { pauses: [{ from: '2026-07-01', to: null }] }), NOTHING).pct).toBeNull();
    expect(month(activity({ type: 'perWeek', times: 3 }, { pauses: [{ from: '2026-07-01', to: null }] }), NOTHING).pct).toBeNull();
  });
  it('does not turn one pending run into two misses when the pause falls in the middle of it', () => {
    // Every 3 days from the last time: done the 5th, due from the 8th and never done since.
    const plants = activity({ type: 'everyN', n: 3, anchor: 'relative' });
    const L = done('2026-08-01', '2026-08-05');
    const without = month(plants, L);
    expect(month(withPause(plants, TRIP), L)).toEqual(without);
    // Due only once the pause was on: the day after it is the one opportunity.
    expect(month(withPause(plants, { from: '2026-08-08', to: '2026-08-16' }), L)).toEqual(without);
  });
  it('asks a week for no more sessions than its days that were not paused, and nothing of a week paused whole', () => {
    const gym = activity({ type: 'perWeek', times: 3 }, { start: '2026-08-03' });
    const week = (a: Activity, L: LogLookup) => consistency(a, '2026-08-10', '2026-08-16', '2026-09-10', L);
    // Monday the 10th to Sunday the 16th, paused from Wednesday: two days left, so two sessions are the whole goal.
    const away = withPause(gym, { from: '2026-08-12', to: '2026-08-30' });
    expect(week(away, done('2026-08-10', '2026-08-11'))).toMatchObject({ expected: 2, hits: 2, pct: 100 });
    expect(week(away, done('2026-08-10'))).toMatchObject({ expected: 2, hits: 1 });
    expect(week(withPause(gym, { from: '2026-08-15', to: '2026-08-16' }), done('2026-08-10'))).toMatchObject({ expected: 3, hits: 1 }); // five days are enough for three
    expect(consistency(away, '2026-08-17', '2026-08-23', '2026-09-10', NOTHING).pct).toBeNull();
    // A session on a paused day still meets it, and never passes it.
    expect(week(away, done('2026-08-10', '2026-08-14', '2026-08-15'))).toMatchObject({ expected: 2, hits: 2 });
  });
  it('never breaks a streak, as an off day', () => {
    const a = activity(daily, { pauses: [TRIP] });
    const L = done(...eachDay('2026-08-01', '2026-08-20').filter((d) => !isPaused(a, d)));
    expect(streak(a, '2026-08-20', L, 0)).toEqual({ count: 13, unit: 'days' });
    expect(streak({ ...a, pauses: [] }, '2026-08-20', L, 0)).toEqual({ count: 4, unit: 'days' });
    // Three weeks met, and the paused one between them passed over.
    const gym = activity({ type: 'perWeek', times: 2 }, { start: '2026-07-27', pauses: [TRIP] });
    const trained = done('2026-07-28', '2026-07-30', '2026-08-04', '2026-08-06', '2026-08-18', '2026-08-20');
    expect(streak(gym, '2026-08-23', trained, 0)).toEqual({ count: 3, unit: 'weeks' });
    expect(streak({ ...gym, pauses: [] }, '2026-08-23', trained, 0)).toEqual({ count: 1, unit: 'weeks' });
  });
  it('agrees with a walk over the days for a daily activity and one on weekdays, wherever the pause falls', () => {
    for (const freq of [daily, { type: 'weekdays', days: [1, 3, 5] } as FrequencyRule]) {
      for (let i = 0; i < 31; i++) {
        const pause = { from: addDays('2026-08-01', i), to: addDays('2026-08-01', i + 5) };
        const a = activity(freq, { pauses: [pause] });
        const due = eachDay('2026-08-01', '2026-08-31').filter((d) => (freq.type === 'daily' || [1, 3, 5].includes(weekday(d))) && !(d >= pause.from && d <= pause.to));
        expect(month(a, NOTHING).expected, `${freq.type} ${pause.from}`).toBe(due.length);
        expect(pauseOn(a, pause.from)).toEqual(pause);
      }
    }
  });
});
