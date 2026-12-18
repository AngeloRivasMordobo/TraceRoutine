/**
 * The rules of the health link (TR-101): which days are read, what a reading logs, and what it never touches.
 */
import { describe, expect, it } from 'vitest';
import { addDays, weekday, type Activity, type FrequencyRule, type HealthLink, type Log } from '../engine';
import { checkedDays, dayKey, healthLogs, logDay, logFor, longestWorkout, LOOKBACK_DAYS, minutesCovered, spanOf, toRead, valueFor, type HealthView } from './health';
import { HEALTH_METRICS, METRICS, newLink, tidyHealthLink } from './link';
import { readUndone, withUndone } from './undone';

const TODAY = '2026-12-16'; // a Wednesday
const STEPS: HealthLink = { metric: 'steps', goal: 8000 };
const WORKOUT: HealthLink = { metric: 'workout', goal: 20 };
const SLEEP: HealthLink = { metric: 'sleep', goal: 7 };
const make = (over: Partial<Activity> = {}): Activity => ({
  id: 'a', name: 'Walk', icon: 'run', color: 'sky', record: 'check', unit: null, minimal: null, start: '2026-12-01', end: null, reminder: null, archived: false, archivedOn: null, freq: { type: 'daily' }, health: STEPS, ...over,
});
const view = (activities: Activity[], logs: Log[] = [], undone: string[] = []): HealthView => ({ activities, logs: Object.fromEntries(logs.map((l) => [logDay(l.activityId, l.date), l])), today: TODAY, undone: new Set(undone) });
/** Readings for the days before today: `[today, yesterday, …]`. */
const readings = (link: HealthLink, ...values: (number | undefined)[]) => new Map(values.flatMap((v, i) => (v === undefined ? [] : [[dayKey({ metric: link.metric, date: addDays(TODAY, -i) }), v] as const])));
const said = (logs: Log[]) => logs.map((l) => [l.date, l.state, l.value ?? null]);

describe('a link (TR-101)', () => {
  it("starts at the ticket's goals: 8,000 steps, a workout of 20 minutes, 7 hours of sleep", () => {
    expect(HEALTH_METRICS.map(newLink)).toEqual([STEPS, WORKOUT, SLEEP]);
  });
  it('has goals the stepper reaches from one end of its range to the other', () => {
    for (const m of HEALTH_METRICS) {
      const { goal, min, max, step } = METRICS[m];
      expect([(goal - min) % step, (max - min) % step, min < goal && goal < max], m).toEqual([0, 0, true]);
    }
  });
  it('is read from anything, or is none', () => {
    expect(tidyHealthLink({ metric: 'steps', goal: 10 })).toEqual({ metric: 'steps', goal: METRICS.steps.min });
    for (const bad of [null, undefined, 3, 'steps', [], { metric: 'toString', goal: 3 }, { metric: 'steps', goal: NaN }, { metric: 'steps', goal: 0 }]) expect(tidyHealthLink(bad), JSON.stringify(bad)).toBeNull();
  });
});

describe('what is read (TR-101)', () => {
  it('is today and the three days before, for linked activities only', () => {
    expect(LOOKBACK_DAYS).toBe(3);
    expect(checkedDays(TODAY)).toEqual(['2026-12-13', '2026-12-14', '2026-12-15', TODAY]);
    expect(toRead(view([make()]))).toEqual(checkedDays(TODAY).map((date) => ({ metric: 'steps', date })));
    expect(toRead(view([make({ health: null }), make({ health: undefined }), make({ archived: true })]))).toEqual([]);
  });
  it('is each metric once a day, however many activities share it', () => {
    expect(toRead(view([make(), make({ id: 'b' }), make({ id: 'c', health: SLEEP })]))).toHaveLength(8);
  });
  it('leaves out the days the user logged or emptied, and a day already done with no number to raise', () => {
    const logs: Log[] = [{ activityId: 'a', date: TODAY, state: 'skip' }, { activityId: 'a', date: '2026-12-15', state: 'done', origin: 'health' }];
    expect(toRead(view([make()], logs, [logDay('a', '2026-12-14')]))).toEqual([{ metric: 'steps', date: '2026-12-13' }]);
  });
});

describe('what a reading logs (TR-101)', () => {
  it('is done from the goal up, and nothing under it', () => {
    expect(said(healthLogs(view([make()]), readings(STEPS, 8000, 7999)))).toEqual([[TODAY, 'done', null]]);
    expect(said(healthLogs(view([make({ health: SLEEP })]), readings(SLEEP, 420, 419)))).toEqual([[TODAY, 'done', null]]);
  });
  it('carries its origin', () => {
    expect(healthLogs(view([make()]), readings(STEPS, 9000))).toEqual([{ activityId: 'a', date: TODAY, state: 'done', origin: 'health' }]);
  });
  it('is the minimum for a shorter workout, only of an activity that has one; never for steps or sleep', () => {
    const minimal = 'a walk round the block';
    expect(logFor(make({ health: WORKOUT, minimal }), TODAY, 8)?.state).toBe('min');
    expect(logFor(make({ health: WORKOUT, minimal }), TODAY, 0)).toBeNull();
    expect(logFor(make({ health: WORKOUT }), TODAY, 19)).toBeNull();
    expect(logFor(make({ minimal }), TODAY, 7000)).toBeNull();
    expect(logFor(make({ health: SLEEP, minimal }), TODAY, 300)).toBeNull();
  });
  it('gives its number where the activity counts the same thing', () => {
    const amount = (unit: string | null) => ({ record: 'amount' as const, unit });
    const cases: [Pick<Activity, 'record' | 'unit'>, Parameters<typeof valueFor>[1], number, number | null][] = [
      [{ record: 'check', unit: null }, 'steps', 9000, null],
      [{ record: 'minutes', unit: null }, 'workout', 34, 34],
      [{ record: 'minutes', unit: null }, 'sleep', 435, 435],
      [{ record: 'minutes', unit: null }, 'steps', 9000, null], // steps are no minutes
      [amount('pasos'), 'steps', 9000, 9000],
      [amount(' Steps '), 'steps', 9000, 9000],
      [amount('páginas'), 'steps', 9000, null],
      [amount('km'), 'steps', 9000, null],
      [amount(null), 'steps', 9000, null],
      [amount('horas'), 'sleep', 435, 7.3],
      [amount('min'), 'workout', 34, 34],
      [amount('pasos'), 'workout', 34, null],
    ];
    for (const [a, metric, reading, value] of cases) expect(valueFor(a, metric, reading), `${a.unit} ${metric}`).toBe(value);
  });
  it('goes only on days that are due: not a weekday off, a pause, before the start, after the end or archived', () => {
    const all = readings(STEPS, 9000, 9000, 9000, 9000);
    const dates = (over: Partial<Activity>) => healthLogs(view([make(over)]), all).map((l) => l.date);
    expect(dates({ freq: { type: 'weekdays', days: [0, 2] } })).toEqual(checkedDays(TODAY).filter((d) => [0, 2].includes(weekday(d))));
    expect(dates({ pauses: [{ from: '2026-12-14', to: '2026-12-15' }] })).toEqual(['2026-12-13', TODAY]);
    expect(dates({ start: TODAY })).toEqual([TODAY]);
    expect(dates({ end: '2026-12-14' })).toEqual(['2026-12-13', '2026-12-14']);
    expect(dates({ archived: true })).toEqual([]);
  });
  it('counts its own logs as it goes: every 2 days from the last time takes every other day', () => {
    const a = make({ freq: { type: 'everyN', n: 2, anchor: 'relative' } });
    const last: Log = { activityId: 'a', date: '2026-12-11', state: 'done' };
    expect(healthLogs(view([a], [last]), readings(STEPS, 9000, 9000, 9000, 9000)).map((l) => l.date)).toEqual(['2026-12-13', '2026-12-15']);
  });
  it('needs no day that was not read: whatever the rule, reading only what `toRead` asks for logs the same', () => {
    const rules: FrequencyRule[] = [
      { type: 'daily' }, { type: 'weekdays', days: [1, 3, 5] }, { type: 'perWeek', times: 2 },
      ...([2, 3, 4] as const).flatMap((n) => (['calendar', 'relative'] as const).map((anchor): FrequencyRule => ({ type: 'everyN', n, anchor }))),
      ...(['calendar', 'relative'] as const).map((anchor): FrequencyRule => ({ type: 'cycle', steps: [{ label: 'A' }, { label: 'B' }, { label: 'Rest', rest: true }], anchor })),
    ];
    let logged = 0;
    for (const freq of rules) {
      const a = make({ freq });
      // Every way the five days before the ones checked, and each reading, can have gone.
      for (let past = 0; past < 32; past++) {
        const before = Array.from({ length: 5 }, (_, i): Log => ({ activityId: 'a', date: addDays(TODAY, -4 - i), state: 'done' })).filter((_, i) => past & (1 << i));
        for (let hit = 1; hit < 16; hit++) {
          const all = readings(STEPS, ...[0, 1, 2, 3].map((i) => (hit & (1 << i) ? 9000 : 0)));
          const asked = new Map(toRead(view([a], before)).map((d) => [dayKey(d), all.get(dayKey(d))!]));
          const logs = healthLogs(view([a], before), all);
          expect(healthLogs(view([a], before), asked), JSON.stringify([freq, past, hit])).toEqual(logs);
          logged += logs.length;
        }
      }
    }
    expect(logged).toBeGreaterThan(1000);
  });
});

describe('what Health never touches (TR-101)', () => {
  const all = readings(WORKOUT, 45, 45, 45, 45);
  const minutes = make({ record: 'minutes', health: WORKOUT, minimal: '5 min' });
  it('a log the user made, whatever it says', () => {
    const own = (['done', 'min', 'skip'] as const).map((state, i): Log => ({ activityId: 'a', date: addDays(TODAY, -i), state, value: null }));
    expect(healthLogs(view([minutes], own), all).map((l) => l.date)).toEqual(['2026-12-13']);
  });
  it('a day the user emptied', () => {
    expect(healthLogs(view([minutes], [], [logDay('a', TODAY)]), all).map((l) => l.date)).not.toContain(TODAY);
  });
  it('its own log, unless the watch handed more over: the minimum turns done, a number goes up and never down', () => {
    const had = (state: 'min' | 'done', value: number): Log => ({ activityId: 'a', date: TODAY, state, value, origin: 'health' });
    const now = (log: Log, reading: number) => said(healthLogs(view([minutes], [log]), readings(WORKOUT, reading)));
    expect(now(had('min', 8), 30)).toEqual([[TODAY, 'done', 30]]);
    expect(now(had('min', 8), 12)).toEqual([[TODAY, 'min', 12]]);
    expect(now(had('done', 30), 45)).toEqual([[TODAY, 'done', 45]]);
    for (const [log, reading] of [[had('done', 30), 30], [had('done', 30), 25], [had('done', 30), 8], [had('min', 8), 0]] as const) expect(now(log, reading)).toEqual([]);
  });
  it('anything of an activity that is not linked, once it was unlinked', () => {
    expect(healthLogs(view([{ ...minutes, health: null }], [{ activityId: 'a', date: TODAY, state: 'min', value: 8, origin: 'health' }]), all)).toEqual([]);
  });
});

describe('the days the user emptied (TR-101)', () => {
  it('are kept for as long as a check reaches them', () => {
    const old = logDay('a', '2026-12-12');
    expect([...withUndone(new Set([old, logDay('b', '2026-12-13')]), logDay('a', TODAY), TODAY)]).toEqual([logDay('b', '2026-12-13'), logDay('a', TODAY)]);
  });
  it('are read from the setting, and anything else there is none', () => {
    expect([...readUndone(JSON.stringify(['a|2026-12-16', 4, null]))]).toEqual(['a|2026-12-16']);
    for (const bad of [undefined, '', 'soon', '{"a":1}', 'null']) expect(readUndone(bad).size).toBe(0);
  });
});

describe("a metric's hours (TR-101)", () => {
  const at = (h: number, min = 0, day = 16) => new Date(2026, 11, day, h, min);
  it('are the calendar day, and for sleep from 18:00 the day before', () => {
    expect(spanOf({ metric: 'steps', date: TODAY })).toEqual({ from: at(0), to: at(0, 0, 17) });
    expect(spanOf({ metric: 'sleep', date: TODAY })).toEqual({ from: at(18, 0, 15), to: at(18) });
  });
  it('count once a night both the watch and the phone wrote, and only what falls inside', () => {
    const span = spanOf({ metric: 'sleep', date: TODAY });
    const night = { from: at(23, 0, 15), to: at(6) };
    expect(minutesCovered([night, { from: at(23, 30, 15), to: at(5) }, { from: at(5, 30), to: at(6, 30) }], span)).toBe(450);
    expect(minutesCovered([{ from: at(17, 0, 15), to: at(19, 0, 15) }], span)).toBe(60); // a nap that runs past 18:00
    expect(minutesCovered([], span)).toBe(0);
  });
  it('take the longest workout, not the sum of two short ones, and the one that started that day', () => {
    const span = spanOf({ metric: 'workout', date: TODAY });
    expect(longestWorkout([{ from: at(8), minutes: 12 }, { from: at(18), minutes: 15.4 }, { from: at(23, 50, 15), minutes: 60 }], span)).toBe(15);
    expect(longestWorkout([], span)).toBe(0);
  });
});
