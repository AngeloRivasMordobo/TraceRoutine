/** The timer of an activity logged in minutes (TR-168): what it keeps, what it logs and when, whatever screen is open. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Persister } from '../data/persistence';
import type { Activity } from '../engine';
import { appStore, bootstrapStore } from '../store/appStore';
import { counts, endsAt, hasEnded, liveTimer, minutesRun, newTimer, proposedMinutes, readTimer, timeLeft, toggled, valueWith } from './timerModel';
import { watchTimer } from './watch';

vi.mock('../data/persistence', () => {
  const persister = (): Persister => ({
    load: async () => ({ activities: [], logs: [], settings: { ...disk } }),
    saveActivity: async () => {}, deleteActivity: async () => {}, setLog: async () => {}, setDailyNote: async () => {}, saveRoutines: async () => {}, clearAll: async () => {}, importAll: async () => {},
    setSetting: async (key, value) => { disk[key] = value; },
  });
  return { createMemoryPersister: persister, createPersister: async () => persister() };
});
vi.mock('../i18n/device', () => ({ deviceLocaleTags: () => ['en-US'] }));
/** The settings as the phone keeps them. */
const disk = vi.hoisted((): Record<string, string> => ({}));
const said = vi.hoisted(() => ({ toasts: [] as string[], haptics: [] as string[], events: [] as string[] }));
vi.mock('../ui/haptics', () => ({ haptic: { timeUp: () => { said.haptics.push('timeUp'); } } }));
vi.mock('../ui/toast', () => ({ showToast: (words: string) => { said.toasts.push(words); } }));
vi.mock('../analytics', async (importOriginal) => ({ ...(await importOriginal<typeof import('../analytics')>()), track: (event: string, props: object) => { said.events.push(`${event}:${JSON.stringify(props)}`); } }));

const MIN = 60_000;
const NOW = new Date(2026, 7, 27, 23, 50).getTime();
const TODAY = '2026-08-27';
const read: Activity = { id: 'read', name: 'Read', icon: 'book', color: 'sky', record: 'minutes', start: '2026-08-01', end: null, archived: false, freq: { type: 'daily' } };

describe('the timer (TR-168)', () => {
  it('counts on the clock, pauses with what it ran, and stops at its end', () => {
    const t = newTimer('read', TODAY, 20, NOW);
    expect([counts(t, NOW + 5 * MIN), timeLeft(t, NOW + 5 * MIN), endsAt(t, NOW + 5 * MIN)]).toEqual([true, 15 * MIN, NOW + 20 * MIN]);
    const paused = toggled(t, NOW + 5 * MIN);
    expect([counts(paused, NOW + 60 * MIN), timeLeft(paused, NOW + 60 * MIN), endsAt(paused, NOW + 60 * MIN)]).toEqual([false, 15 * MIN, null]);
    const on = toggled(paused, NOW + 60 * MIN);
    expect(endsAt(on, NOW + 60 * MIN)).toBe(NOW + 75 * MIN);
    expect([hasEnded(on, NOW + 74 * MIN), hasEnded(on, NOW + 75 * MIN), minutesRun(on, NOW + 900 * MIN)]).toEqual([false, true, 20]);
  });
  it('logs whole minutes, one at least once it has run, on top of what the day has', () => {
    const t = newTimer('read', TODAY, 20, NOW);
    expect([0, 1000, 89_000, 91_000].map((ms) => minutesRun(t, NOW + ms))).toEqual([0, 1, 1, 2]);
    const log = (state: 'done' | 'min' | 'skip', value: number | null) => ({ activityId: 'read', date: TODAY, state, value });
    expect([null, log('done', 10), log('min', 2.5), log('done', null), log('skip', null)].map((l) => valueWith(l, 20))).toEqual([20, 30, 22.5, 20, 20]);
  });
  it('proposes the last minutes logged, within what a timer takes', () => {
    expect([null, 0, 12.4, 45, 600].map(proposedMinutes)).toEqual([20, 20, 12, 45, 180]);
  });
  it('is gone with its activity, once archived or no longer logged in minutes', () => {
    const t = newTimer('read', TODAY, 20, NOW);
    expect(liveTimer(t, [read])).toBe(t);
    for (const list of [[], [{ ...read, archived: true }], [{ ...read, record: 'check' as const }]]) expect(liveTimer(t, list)).toBeNull();
  });
  it('reads back what it wrote, and nothing else', () => {
    const t = toggled(newTimer('read', TODAY, 20, NOW), NOW + MIN);
    expect(readTimer(JSON.stringify(t))).toEqual(t);
    for (const text of [undefined, '', 'null', '{', '[]', JSON.stringify({ ...t, minutes: 0 }), JSON.stringify({ ...t, date: 'soon' }), JSON.stringify({ ...t, timer: { ranMs: -1, since: null } }), JSON.stringify({ ...t, timer: null })]) expect(readTimer(text), text).toBeNull();
  });
});

describe('a timer that reaches its end is logged (TR-168)', () => {
  let toState: (state: string) => void = () => {};
  const appState = { addEventListener: (_: 'change', l: (s: string) => void) => { toState = l; return { remove: () => { toState = () => {}; } }; } };
  let stop: () => void = () => {};
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    said.toasts = []; said.haptics = []; said.events = [];
    await bootstrapStore(false);
    appStore.setLang('en');
    appStore.refreshToday();
    appStore.upsertActivity(read);
    stop = watchTimer(appState);
  });
  afterEach(() => {
    stop();
    appStore.discardTimer();
    appStore.deleteActivity('read');
    vi.useRealTimers();
  });
  const log = () => appStore.getState().logs[`read|${TODAY}`];

  it('with the app open, once, on the day it started, also past midnight', () => {
    appStore.startTimer('read', 20, Date.now());
    vi.advanceTimersByTime(20 * MIN - 1);
    expect(log()).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(log()).toMatchObject({ state: 'done', value: 20 });
    expect(appStore.timer()).toBeNull();
    expect(said).toEqual({ toasts: ['Read: 20 min logged'], haptics: ['timeUp'], events: ['complete:{"type":"daily","source":"timer"}'] });
    vi.advanceTimersByTime(60 * MIN);
    expect(said.toasts).toHaveLength(1);
  });
  it('counts again after a pause for what was left', () => {
    appStore.startTimer('read', 10, Date.now());
    vi.advanceTimersByTime(4 * MIN);
    appStore.toggleTimer(Date.now());
    vi.advanceTimersByTime(60 * MIN);
    expect(log()).toBeUndefined();
    appStore.toggleTimer(Date.now());
    vi.advanceTimersByTime(6 * MIN);
    expect(log()).toMatchObject({ value: 10 });
  });
  it('as the app comes back, when it ended in the background', () => {
    appStore.startTimer('read', 10, Date.now());
    toState('background');
    vi.advanceTimersByTime(30 * MIN);
    expect(log()).toBeUndefined();
    toState('active');
    expect(log()).toMatchObject({ state: 'done', value: 10 });
  });
  it('is kept when the app is closed, and logged at the next launch when it ended in between', async () => {
    appStore.startTimer('read', 10, Date.now());
    stop();
    vi.advanceTimersByTime(4 * MIN);
    await bootstrapStore(false); // the settings as they were written
    appStore.upsertActivity(read);
    expect(timeLeft(appStore.timer()!, Date.now())).toBe(6 * MIN);
    vi.advanceTimersByTime(30 * MIN);
    stop = watchTimer(appState);
    expect(log()).toMatchObject({ state: 'done', value: 10 });
    expect(disk.timer).toBe('');
  });
  it('logs nothing for an activity deleted or archived meanwhile, nor once it is dropped', () => {
    appStore.startTimer('read', 10, Date.now());
    appStore.setArchived('read', true);
    vi.advanceTimersByTime(30 * MIN);
    appStore.setArchived('read', false);
    appStore.startTimer('read', 10, Date.now());
    appStore.discardTimer();
    vi.advanceTimersByTime(30 * MIN);
    expect(log()).toBeUndefined();
    expect(said.toasts).toEqual([]);
  });
});
