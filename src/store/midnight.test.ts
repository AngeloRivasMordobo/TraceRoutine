/**
 * Midnight with the app open (TR-160): the store moves to the new day just after local midnight while the app is in
 * the foreground, and on each return to it, so Today, Month and Stats show the new day and a tap logs it. The delay
 * is built from the next day's date: across a daylight-saving change a day has 23 or 25 hours, and in Santiago the
 * clocks change at midnight itself.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, todayKey, type DateKey } from '../engine';
import type { Persister } from '../data/persistence';
import { appStore } from './appStore';
import { MIDNIGHT_MARGIN_MS, msToNextDay, watchMidnight } from './midnight';

(globalThis as Record<string, unknown>).__DEV__ = false;

vi.mock('../i18n/device', () => ({ deviceLocaleTags: () => ['en-US'] }));
// The real persister opens SQLite; the store's day needs no database.
vi.mock('../data/persistence', () => {
  const none = (): Persister => ({
    load: async () => ({ activities: [], logs: [], settings: {} }),
    saveActivity: async () => {},
    deleteActivity: async () => {},
    setLog: async () => {},
    setDailyNote: async () => {},
    setSetting: async () => {},
    saveRoutines: async () => {},
    clearAll: async () => {},
    importAll: async () => {},
  });
  return { createMemoryPersister: none, createPersister: async () => none() };
});

const HOUR = 3_600_000;
const today = () => appStore.getState().today;

/** React Native's AppState as the watch sees it: a test says when the app leaves the foreground and comes back. */
function fakeAppState() {
  const listeners = new Set<(state: string) => void>();
  return {
    addEventListener(_type: 'change', listener: (state: string) => void) {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
    change: (state: string) => listeners.forEach((l) => l(state)),
    listening: () => listeners.size,
  };
}

/** The instant `ms` milliseconds after `iso`. */
const after = (iso: string, ms: number) => new Date(Date.parse(iso) + ms);

describe('the delay to the next day (TR-160)', () => {
  it('reaches the next local midnight, plus the margin', () => {
    expect(msToNextDay(new Date(2026, 10, 27, 23, 59, 30))).toBe(30_000 + MIDNIGHT_MARGIN_MS);
    // At midnight itself, the next one is a day away, not now.
    expect(msToNextDay(new Date(2026, 10, 28, 0, 0, 0))).toBe(24 * HOUR + MIDNIGHT_MARGIN_MS);
  });
  it('crosses into a new month and a new year', () => {
    for (const [now, next] of [[new Date(2026, 10, 30, 22), '2026-12-01'], [new Date(2026, 11, 31, 23, 59, 59, 500), '2027-01-01']] as const) {
      expect(todayKey(new Date(now.getTime() + msToNextDay(now)))).toBe(next);
    }
  });
});

/**
 * Two zones on the days their clocks change. Madrid changes at 02:00 and 03:00: Sundays of 23 and 25 hours.
 * Santiago changes at midnight itself: on Saturday 4 April 2026 23:00 comes twice (a day of 25 hours), and on
 * 6 September the clocks go from 23:59:59 on Saturday to 01:00 on Sunday (a day of 23 hours). `cases` are instants
 * with the instant their next day starts; `days` are runs of days with the instant each one starts. All in UTC.
 */
const DST_ZONES = [
  {
    zone: 'Europe/Madrid',
    changes: ['2026-03-29T01:00:00Z', '2026-10-25T01:00:00Z'],
    cases: [
      { now: '2026-03-28T23:30:00Z', nextDay: '2026-03-29T22:00:00Z', is: '00:30 on Sunday 29 March, a day of 23 hours' },
      { now: '2026-03-29T21:30:00Z', nextDay: '2026-03-29T22:00:00Z', is: '23:30 that Sunday' },
      { now: '2026-10-24T22:30:00Z', nextDay: '2026-10-25T23:00:00Z', is: '00:30 on Sunday 25 October, a day of 25 hours' },
      { now: '2026-10-25T22:30:00Z', nextDay: '2026-10-25T23:00:00Z', is: '23:30 that Sunday' },
    ],
    days: [
      { is: 'Sunday 29 March and the Monday after its 23 hours', starts: [{ at: '2026-03-28T23:00:00Z', day: '2026-03-29' }, { at: '2026-03-29T22:00:00Z', day: '2026-03-30' }] },
      { is: 'Sunday 25 October and the Monday after its 25 hours', starts: [{ at: '2026-10-24T22:00:00Z', day: '2026-10-25' }, { at: '2026-10-25T23:00:00Z', day: '2026-10-26' }] },
    ],
  },
  {
    zone: 'America/Santiago',
    changes: ['2026-04-05T03:00:00Z', '2026-09-06T04:00:00Z'],
    cases: [
      { now: '2026-04-04T03:30:00Z', nextDay: '2026-04-05T04:00:00Z', is: '00:30 on Saturday 4 April, a day of 25 hours' },
      { now: '2026-04-05T02:30:00Z', nextDay: '2026-04-05T04:00:00Z', is: '23:30 that Saturday, the first time' },
      { now: '2026-04-05T03:30:00Z', nextDay: '2026-04-05T04:00:00Z', is: '23:30 that Saturday, the second time' },
      { now: '2026-09-06T03:30:00Z', nextDay: '2026-09-06T04:00:00Z', is: '23:30 on Saturday 5 September, before a Sunday that starts at 01:00' },
      { now: '2026-09-06T04:30:00Z', nextDay: '2026-09-07T03:00:00Z', is: '01:30 on that Sunday, a day of 23 hours' },
    ],
    days: [
      {
        is: 'Saturday 4 April, the Sunday after its 25 hours and the Monday',
        starts: [{ at: '2026-04-04T03:00:00Z', day: '2026-04-04' }, { at: '2026-04-05T04:00:00Z', day: '2026-04-05' }, { at: '2026-04-06T04:00:00Z', day: '2026-04-06' }],
      },
      {
        is: 'Saturday 5 September, the Sunday that starts at 01:00 and the Monday after its 23 hours',
        starts: [{ at: '2026-09-05T04:00:00Z', day: '2026-09-05' }, { at: '2026-09-06T04:00:00Z', day: '2026-09-06' }, { at: '2026-09-07T03:00:00Z', day: '2026-09-07' }],
      },
    ],
  },
];

describe.each(DST_ZONES)('midnight across the daylight-saving changes in $zone (TR-160)', ({ zone, changes, cases, days }) => {
  const app = fakeAppState();
  let stop: () => void = () => {};
  let saved: string | undefined;
  beforeAll(() => {
    saved = process.env.TZ;
    process.env.TZ = zone;
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.TZ;
    else process.env.TZ = saved;
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    appStore.refreshToday();
  });

  it('runs in a zone whose clocks really change at those instants', () => {
    for (const change of changes) expect(after(change, -1).getTimezoneOffset()).not.toBe(after(change, 0).getTimezoneOffset());
  });
  for (const { now, nextDay, is } of cases) {
    it(`reaches the first moment of the next day from ${is}, never 24 hours on`, () => {
      const day = todayKey(new Date(now));
      // The case itself, read in the zone: its next day starts at `nextDay`, and not a millisecond before.
      expect(todayKey(after(nextDay, -1))).toBe(day);
      expect(todayKey(new Date(nextDay))).toBe(addDays(day, 1));
      expect(msToNextDay(new Date(now))).toBe(Date.parse(nextDay) - Date.parse(now) + MIDNIGHT_MARGIN_MS);
    });
  }
  // With the app open from 30 seconds before the first day starts, the store moves to each day the margin after it
  // starts, and not a millisecond before.
  for (const { is, starts } of days) {
    it(`with the app open, moves the store to ${is} as each one starts`, () => {
      vi.useFakeTimers();
      let clock = Date.parse(starts[0].at) - 30_000;
      vi.setSystemTime(clock);
      appStore.refreshToday();
      stop = watchMidnight(app);
      for (const { at, day } of starts as { at: string; day: DateKey }[]) {
        const due = Date.parse(at) + MIDNIGHT_MARGIN_MS;
        vi.advanceTimersByTime(due - 1 - clock);
        expect(today(), `${at}, a millisecond before the margin`).toBe(addDays(day, -1));
        vi.advanceTimersByTime(1);
        clock = due;
        expect(today(), `${at}, after the margin`).toBe(day);
      }
    });
  }
});

describe('midnight with the app open (TR-160)', () => {
  const app = fakeAppState();
  let stop: () => void = () => {};
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 27, 23, 59, 30)); // Friday 27 November, 30 seconds before midnight
    appStore.refreshToday();
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    appStore.refreshToday();
  });

  it('moves the store to the new day just after midnight, and not before', () => {
    stop = watchMidnight(app);
    expect(today()).toBe('2026-11-27');
    vi.advanceTimersByTime(30_000 + MIDNIGHT_MARGIN_MS - 1); // the clock says 00:00:00.999
    expect(today()).toBe('2026-11-27');
    vi.advanceTimersByTime(1);
    expect(today()).toBe('2026-11-28');
  });
  it("tells the store's listeners once, so the screens draw the new day and the reminders are planned again", () => {
    stop = watchMidnight(app);
    const told = vi.fn();
    const unsubscribe = appStore.subscribe(told);
    vi.advanceTimersByTime(30_000 + MIDNIGHT_MARGIN_MS);
    expect(told).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
  it('moves again at the next midnight, and each one after', () => {
    stop = watchMidnight(app);
    vi.advanceTimersByTime(30_000 + MIDNIGHT_MARGIN_MS);
    vi.advanceTimersByTime(24 * HOUR - 1);
    expect(today()).toBe('2026-11-28');
    vi.advanceTimersByTime(1);
    expect(today()).toBe('2026-11-29');
    vi.advanceTimersByTime(3 * 24 * HOUR);
    expect(today()).toBe('2026-12-02');
    expect(vi.getTimerCount()).toBe(1);
  });
  it('moves to the day it is as it starts, when midnight passed before', () => {
    vi.setSystemTime(new Date(2026, 10, 28, 0, 0, 5)); // the store still says Friday
    expect(today()).toBe('2026-11-27');
    stop = watchMidnight(app);
    expect(today()).toBe('2026-11-28');
  });
  for (const [away, where] of [['background', 'in the background'], ['inactive', 'while inactive (iOS, under the Control Center)']]) {
    it(`keeps no timer ${where}, and on the return moves to the day it is and arms again`, () => {
      stop = watchMidnight(app);
      app.change(away);
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(10 * 60_000); // 00:09:30, still away
      expect(today()).toBe('2026-11-27');
      app.change('active');
      expect(today()).toBe('2026-11-28');
      vi.advanceTimersByTime(24 * HOUR - 10 * 60_000 + 30_000 + MIDNIGHT_MARGIN_MS); // just after the next midnight
      expect(today()).toBe('2026-11-29');
      expect(vi.getTimerCount()).toBe(1);
    });
  }
  it('arms one timer however often the app comes back', () => {
    stop = watchMidnight(app);
    for (let i = 0; i < 5; i++) app.change('active');
    expect(vi.getTimerCount()).toBe(1);
  });
  it('stops with the function it returns: no timer, and it listens no more', () => {
    stop = watchMidnight(app);
    stop();
    expect(vi.getTimerCount()).toBe(0);
    expect(app.listening()).toBe(0);
    vi.advanceTimersByTime(HOUR);
    expect(today()).toBe('2026-11-27');
  });
});

describe('the root layout (TR-160)', () => {
  it("watches midnight with React Native's AppState from launch, and stops when it goes (app/_layout.tsx)", () => {
    const layout = readFileSync(fileURLToPath(new URL('../../app/_layout.tsx', import.meta.url)), 'utf8');
    expect(layout).toMatch(/const stopMidnight = watchMidnight\(AppState\);/);
    expect(layout).toMatch(/return \(\) => \{[^}]*\bstopMidnight\(\);[^}]*\};\s*\}, \[\]\);/);
  });
});
