/**
 * The checks against the app's own store (TR-101): when they run, what they log, and what they leave alone. The health
 * store is a stand-in, and the clock is the test's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Persister } from '../data/persistence';
import { addDays, type Activity, type HealthMetric } from '../engine';
import type { HealthDay } from './health';
import type { HealthStatus, HealthStore } from './store';

(globalThis as Record<string, unknown>).__DEV__ = false;
vi.mock('../i18n/device', () => ({ deviceLocaleTags: () => ['en-US'] }));
const flags = vi.hoisted(() => ({ build: true, access: 'open' as 'open' | 'locked' | 'hidden', sent: [] as unknown[] }));
vi.mock('./flag', () => ({ get HEALTH_BUILD() { return flags.build; }, healthAccess: () => flags.access }));
/** What the database holds at launch, and what the app writes to it. */
const disk = vi.hoisted(() => ({ settings: {} as Record<string, string>, imports: [] as unknown[] }));
vi.mock('../data/persistence', () => {
  const none = (): Persister => ({
    load: async () => ({ activities: [], logs: [], settings: { ...disk.settings } }),
    saveActivity: async () => {},
    deleteActivity: async () => {},
    setLog: async () => {},
    setDailyNote: async () => {},
    setSetting: async (key: string, value: string) => void (disk.settings[key] = value),
    saveRoutines: async () => {},
    clearAll: async () => {},
    importAll: async (data: unknown) => void disk.imports.push(data),
  });
  return { createMemoryPersister: none, createPersister: async () => none() };
});

const { setAnalyticsSink } = await import('../analytics');
const { appStore, bootstrapStore } = await import('../store/appStore');
const { CHECK_EVERY_MS, watchHealth } = await import('./watch');

const NOW = new Date(2026, 11, 16, 9);
const TODAY = '2026-12-16';
const walk: Activity = { id: 'walk', name: 'Walk', icon: 'run', color: 'sky', record: 'check', unit: null, minimal: null, start: TODAY, end: null, reminder: null, archived: false, archivedOn: null, freq: { type: 'daily' }, health: { metric: 'steps', goal: 8000 } };

function fakeAppState(currentState = 'active') {
  const listeners = new Set<(state: string) => void>();
  return {
    currentState,
    addEventListener(_type: 'change', listener: (state: string) => void) {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
    change: (state: string) => listeners.forEach((l) => l(state)),
    listening: () => listeners.size,
  };
}
/** The phone's health store: what it lets the app read, and the numbers it holds by day. */
function phone(numbers: Record<string, number> = {}, status: HealthStatus = 'ready') {
  const store = {
    numbers,
    status: vi.fn(async (_metric: HealthMetric) => status),
    request: vi.fn(async () => {}),
    read: vi.fn(async (day: HealthDay) => store.numbers[day.date] ?? 0),
  };
  const load = vi.fn(async (): Promise<HealthStore | null> => store);
  return { store, load };
}
const log = (date = TODAY, id = 'walk') => appStore.getState().logs[`${id}|${date}`];
const settle = () => vi.advanceTimersByTimeAsync(0);

let stop = () => {};
beforeEach(async () => {
  vi.useFakeTimers({ now: NOW });
  Object.assign(flags, { build: true, access: 'open', sent: [] });
  Object.assign(disk, { settings: {}, imports: [] });
  await bootstrapStore();
  appStore.refreshToday();
  await appStore.upsertActivity(walk);
  setAnalyticsSink({ track: (...event) => void flags.sent.push(event) });
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe('when Health is checked (TR-101)', () => {
  it('as the app opens: the day is logged, written once, and marked as Health\'s', async () => {
    stop = watchHealth('ios', fakeAppState(), phone({ [TODAY]: 9000 }).load);
    await settle();
    expect(log()).toEqual({ activityId: 'walk', date: TODAY, state: 'done', origin: 'health' });
    expect(disk.imports).toEqual([{ wipe: false, settings: {}, activities: [], logs: [log()] }]);
    expect(flags.sent).toEqual([]); // nothing about health is measured
  });
  it('every few minutes while the app is open, so a workout a watch hands over late arrives within 15, and not in the background', async () => {
    const app = fakeAppState();
    const { store, load } = phone();
    stop = watchHealth('ios', app, load);
    await settle();
    expect(log()).toBeUndefined();
    expect(CHECK_EVERY_MS).toBeLessThanOrEqual(15 * 60_000);
    app.change('background');
    store.numbers[TODAY] = 9000;
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS * 3);
    expect(log()).toBeUndefined();
    app.change('active');
    await settle();
    expect(log()?.state).toBe('done');
    await appStore.upsertActivity({ ...walk, id: 'run' });
    store.numbers[TODAY] = 0;
    await settle();
    store.numbers[TODAY] = 9000;
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS);
    expect(log(TODAY, 'run')?.state).toBe('done');
  });
  it('as an activity is linked, and not on every tap', async () => {
    await appStore.upsertActivity({ ...walk, health: null });
    const { store, load } = phone({ [TODAY]: 9000 });
    stop = watchHealth('android', fakeAppState(), load);
    await settle();
    expect(load).not.toHaveBeenCalled(); // nothing linked: no library is loaded
    await appStore.setLog('walk', TODAY, 'done');
    await appStore.setLog('walk', TODAY, null);
    await settle();
    expect(load).not.toHaveBeenCalled();
    await appStore.upsertActivity(walk);
    await settle();
    expect(log()?.origin).toBe('health');
    expect(store.request).not.toHaveBeenCalled(); // a check never brings the system's question up
  });
  it('not while iOS keeps the app in the background for a reminder, until it is opened', async () => {
    const app = fakeAppState('background');
    const { load } = phone({ [TODAY]: 9000 });
    stop = watchHealth('ios', app, load);
    await settle();
    expect(load).not.toHaveBeenCalled();
    app.change('active');
    await settle();
    expect(log()?.state).toBe('done');
  });
  it('never in a build without the link or without Pro, nor once stopped', async () => {
    const { load } = phone({ [TODAY]: 9000 });
    const app = fakeAppState();
    flags.build = false;
    stop = watchHealth('ios', app, load);
    expect(app.listening()).toBe(0);
    flags.build = true;
    for (const access of ['locked', 'hidden'] as const) {
      flags.access = access;
      stop = watchHealth('ios', app, load);
      await settle();
      stop();
    }
    flags.access = 'open';
    app.change('active');
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS * 2);
    expect(load).not.toHaveBeenCalled();
    expect(app.listening()).toBe(0);
  });
});

describe('what a check leaves alone (TR-101)', () => {
  it('a day the user undid, also after the app is closed and opened again', async () => {
    const { load } = phone({ [TODAY]: 9000 });
    const app = fakeAppState();
    stop = watchHealth('ios', app, load);
    await settle();
    await appStore.setLog('walk', TODAY, null); // the tap that undoes it
    app.change('active');
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS * 2);
    expect(log()).toBeUndefined();
    stop();
    await bootstrapStore();
    expect([...appStore.healthUndone()]).toEqual([`walk|${TODAY}`]);
    await appStore.upsertActivity(walk);
    stop = watchHealth('ios', fakeAppState(), load);
    await settle();
    expect(log()).toBeUndefined();
    // The next day is another day.
    vi.setSystemTime(new Date(2026, 11, 17, 9));
    appStore.refreshToday();
    load.mockResolvedValue(phone({ '2026-12-17': 9000 }).store);
    app.change('active');
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS);
    expect([log(), log('2026-12-17')?.origin]).toEqual([undefined, 'health']);
  });
  it('a day the user logged while it was being read', async () => {
    const { store, load } = phone();
    store.read.mockImplementation(async () => {
      await appStore.setLog('walk', TODAY, 'skip');
      return 9000;
    });
    stop = watchHealth('ios', fakeAppState(), load);
    await settle();
    expect(log()).toMatchObject({ state: 'skip' });
    expect(log()?.origin).toBeUndefined();
    expect(disk.imports).toEqual([]);
  });
  it("a log of its own the user then set: it is the user's, with no origin", async () => {
    const { load } = phone({ [TODAY]: 9000 });
    stop = watchHealth('ios', fakeAppState(), load);
    await settle();
    await appStore.setLog('walk', TODAY, 'min');
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS * 2);
    expect(log()).toMatchObject({ state: 'min' });
    expect(log()?.origin).toBeUndefined();
  });
  it("the hour the user marks it at, which their reminder learns from (TR-171): a day Health marks says nothing of it", async () => {
    await appStore.upsertActivity({ ...walk, reminder: '08:00' });
    stop = watchHealth('ios', fakeAppState(), phone({ [TODAY]: 9000 }).load);
    await settle();
    expect(log()?.origin).toBe('health');
    expect(appStore.getState().hours).toEqual({});
    await appStore.setLog('walk', TODAY, 'done');
    expect(appStore.getState().hours).toEqual({ walk: { at: { [TODAY]: '09:00' } } });
  });
  it('what it logged before, once the activity is unlinked or the permission is taken back', async () => {
    const { store, load } = phone({ [TODAY]: 9000 });
    stop = watchHealth('android', fakeAppState(), load);
    await settle();
    store.status.mockResolvedValue('ask');
    store.read.mockClear();
    await appStore.upsertActivity({ ...walk, start: addDays(TODAY, -2) });
    await settle();
    expect(store.read).not.toHaveBeenCalled();
    await appStore.upsertActivity({ ...walk, health: null });
    await settle();
    expect(log()?.origin).toBe('health');
  });
});

describe('the days the user emptied, in the store (TR-101)', () => {
  const undone = () => [...appStore.healthUndone()];
  it('are only those of linked activities, and a skip or any other log is none', async () => {
    await appStore.upsertActivity({ ...walk, id: 'read', health: null });
    await appStore.setLog('read', TODAY, 'done');
    await appStore.setLog('read', TODAY, null);
    await appStore.setLog('walk', TODAY, 'skip');
    expect([undone(), disk.settings.healthUndone]).toEqual([[], undefined]);
    await appStore.setLog('walk', TODAY, null);
    expect(undone()).toEqual([`walk|${TODAY}`]);
  });
  it("stay through a backup restored with Replace, which holds none, and go with Delete all data", async () => {
    await appStore.setLog('walk', TODAY, null);
    await appStore.importSnapshot({ activities: [walk], logs: [], settings: {} }, 'replace');
    expect(undone()).toEqual([`walk|${TODAY}`]);
    expect(disk.imports.at(-1)).toMatchObject({ wipe: true, settings: { healthUndone: JSON.stringify([`walk|${TODAY}`]) } });
    await appStore.clearAll();
    expect(undone()).toEqual([]);
  });
});

describe('a health store that fails (TR-101)', () => {
  it('breaks nothing, says nothing, and is asked again at the next check', async () => {
    const { store, load } = phone({ [TODAY]: 9000 });
    load.mockRejectedValueOnce(new Error('no native module')).mockResolvedValueOnce(null);
    store.status.mockRejectedValueOnce(new Error('busy'));
    store.read.mockRejectedValueOnce(new Error('locked'));
    stop = watchHealth('ios', fakeAppState(), load);
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(i ? CHECK_EVERY_MS : 0);
      expect(log(), `check ${i + 1}`).toBeUndefined();
    }
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS);
    expect(log()?.state).toBe('done');
  });
  it('that never answers is not asked twice at once', async () => {
    const { load } = phone();
    load.mockImplementation(() => new Promise(() => {}));
    stop = watchHealth('ios', fakeAppState(), load);
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS * 4);
    expect(load).toHaveBeenCalledOnce();
  });
});

describe('the editor asking (TR-101)', () => {
  it("shows the system's question only where it was not answered, and says what is left", async () => {
    const { askHealth, refreshHealth } = await import('./status');
    const { store, load } = phone({}, 'ask');
    store.request.mockImplementation(async () => void store.status.mockResolvedValue('ready'));
    await refreshHealth('steps', load);
    expect(store.request).not.toHaveBeenCalled();
    await askHealth('steps', load);
    await askHealth('steps', load);
    expect(store.request).toHaveBeenCalledOnce();
    // No library to ask, or one that fails: nothing thrown.
    await askHealth('steps', async () => null);
    await askHealth('steps', async () => { throw new Error('no native module'); });
  });
});
