/**
 * The end-to-end tests' fixed start (TR-76) on the store's side. In a QA build, traceroutine://qa/seed
 * (src/navigation/qaSeed.ts) has the store replace everything in one write, as a backup's Replace does, and pin
 * "today" to the link's day until the app is relaunched: the store's day, refreshToday, the midnight timer
 * (src/store/midnight.ts, TR-160) and the reminders' plan keep it. In a store build it changes nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Activity, Log } from '../engine';
import type { ImportWrite, Persister } from '../data/persistence';
import type { QaSeed } from '../navigation/qaSeed';
import { sampleActivities, sampleLogs } from './sample';

(globalThis as Record<string, unknown>).__DEV__ = false;

/** Whether this is a QA build (src/qa.ts). */
const qa = vi.hoisted(() => ({ build: true }));
vi.mock('../qa', () => ({
  get QA_BUILD() {
    return qa.build;
  },
}));
/** The device's languages, and the database: what a launch reads, each import written, and whether the next one fails. */
const device = vi.hoisted(() => ({ tags: ['en-US'] as string[] }));
const disk = vi.hoisted(() => ({
  activities: [] as Activity[],
  logs: [] as Log[],
  settings: {} as Record<string, string>,
  imports: [] as ImportWrite[],
  failNextImport: false,
}));
vi.mock('../i18n/device', () => ({ deviceLocaleTags: () => device.tags }));
vi.mock('../data/persistence', () => {
  const persister = (): Persister => ({
    load: async () => ({ activities: disk.activities, logs: disk.logs, settings: { ...disk.settings } }),
    saveActivity: async () => {},
    deleteActivity: async () => {},
    setLog: async () => {},
    setDailyNote: async () => {},
    setSetting: async (key, value) => { disk.settings[key] = value; },
    saveRoutines: async () => {},
    clearAll: async () => {},
    importAll: async (w) => {
      if (disk.failNextImport) {
        disk.failNextImport = false;
        throw new Error('SQLITE_FULL');
      }
      disk.imports.push(w);
      if (w.wipe) Object.assign(disk, { activities: [], logs: [], settings: {} });
      Object.assign(disk.settings, w.settings);
      disk.activities = [...disk.activities, ...w.activities];
      disk.logs = [...disk.logs, ...w.logs];
    },
  });
  return { createMemoryPersister: persister, createPersister: async () => persister() };
});
// The reminders' service, for the plan: only the native modules are replaced.
vi.mock('react-native', async () => (await import('../test/nativeStubs')).reactNativeStub);
const native = vi.hoisted(() => ({ scheduled: [] as string[] }));
vi.mock('expo-notifications', () => ({
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  addNotificationResponseReceivedListener: () => ({ remove: () => {} }),
  getLastNotificationResponse: () => null,
  clearLastNotificationResponse: () => {},
  getPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
  cancelAllScheduledNotificationsAsync: async () => { native.scheduled = []; },
  scheduleNotificationAsync: async ({ identifier }: { identifier: string }) => {
    native.scheduled.push(identifier);
    return identifier;
  },
}));

const SAMPLE: QaSeed = { today: '2026-08-26', lang: 'es', data: 'sample', pro: false };
/** The clock of every test: a Saturday in November, three months after the seeded day. */
const NOW = new Date(2026, 10, 28, 7, 0);
const walk: Activity = { id: 'walk', name: 'Walk', icon: 'run', color: 'sky', record: 'check', start: '2026-11-01', end: null, reminder: '09:00', freq: { type: 'daily' } };

/** A new run of the app on `os`: fresh modules (the store keeps state), the database as it is, the store loaded. */
async function launch(os = 'android') {
  vi.resetModules();
  const store = await import('./appStore');
  const i18n = await import('../i18n');
  const { watchMidnight } = await import('./midnight');
  await store.bootstrapStore(false, os);
  return { ...store, getLang: i18n.getLang, watchMidnight };
}

/** React Native's AppState as the midnight watch sees it: the test says when the app comes back to the foreground. */
function fakeAppState() {
  const listeners = new Set<(state: string) => void>();
  return {
    addEventListener(_type: 'change', listener: (state: string) => void) {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
    change: (state: string) => listeners.forEach((l) => l(state)),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(NOW);
  qa.build = true;
  device.tags = ['en-US'];
  Object.assign(disk, {
    activities: [walk],
    logs: [{ activityId: 'walk', date: '2026-11-27', state: 'done' }],
    settings: { lang: 'en', themeMode: 'light', onboarded: '1', hintDismissed: '1', morningSummary: '0', morningTime: '07:15', lastTab: 'stats', seeded: '1', analyticsOptOut: '0' },
    imports: [],
    failNextImport: false,
  });
  native.scheduled = [];
});
afterEach(() => vi.useRealTimers());

describe('the QA start in a QA build (TR-76)', () => {
  it('replaces everything with the sample, dated from the seed day, in one write, in the seed language', async () => {
    const app = await launch();
    expect(app.appStore.getState().activities).toEqual([walk]);
    await app.appStore.seedForQa(SAMPLE);
    const activities = sampleActivities('2026-08-26', 'es');
    const logs = sampleLogs(activities, '2026-08-26');
    expect(logs.length).toBeGreaterThan(10);
    // One write that wipes first, as a backup's Replace does (TR-66): the settings as on a new install.
    expect(disk.imports).toEqual([{ wipe: true, settings: { lang: 'es', seeded: '1', analyticsOptOut: '0', onboarded: '1' }, activities, logs }]);
    const s = app.appStore.getState();
    expect(s.activities).toEqual(activities);
    expect(Object.values(s.logs)).toEqual(logs);
    expect(s).toMatchObject({ today: '2026-08-26', lang: 'es', themeMode: 'dark', onboarded: true, hintDismissed: false, morningSummary: true, morningTime: '08:00', proInterest: false });
    expect(app.getLang()).toBe('es');
    expect(app.appStore.lastTab()).toBe('index');
    expect(app.appStore.pinnedToday()).toBe('2026-08-26');
  });
  it('holds nothing with data=empty, and nothing and the onboarding with data=first-launch', async () => {
    const app = await launch();
    await app.appStore.seedForQa({ today: '2026-08-26', lang: 'en', data: 'empty', pro: false });
    expect(app.appStore.getState()).toMatchObject({ today: '2026-08-26', lang: 'en', onboarded: true, activities: [], logs: {} });
    expect(disk.imports.at(-1)).toEqual({ wipe: true, settings: { lang: 'en', seeded: '1', analyticsOptOut: '0', onboarded: '1' }, activities: [], logs: [] });
    await app.appStore.seedForQa({ today: '2026-08-26', lang: 'es', data: 'first-launch', pro: false });
    expect(app.appStore.getState()).toMatchObject({ today: '2026-08-26', lang: 'es', onboarded: false, activities: [], logs: {} });
    // As on a first launch, nothing says the onboarding was seen.
    expect(disk.imports.at(-1)).toEqual({ wipe: true, settings: { lang: 'es', seeded: '1', analyticsOptOut: '0' }, activities: [], logs: [] });
  });
  it('starts with "Mood and sleep" off and no day logged, as a new install (TR-95)', async () => {
    const app = await launch();
    app.appStore.setWellness(true);
    await app.appStore.setDailyNote('2026-11-27', { mood: 4, sleepHours: 7.5 });
    expect(app.appStore.getState()).toMatchObject({ wellness: true, dailyNotes: { '2026-11-27': { mood: 4, sleepHours: 7.5 } } });
    await app.appStore.seedForQa(SAMPLE);
    expect(app.appStore.getState()).toMatchObject({ wellness: false, dailyNotes: {} });
    // The one write wipes the days with the rest, and writes no switch back: off, as on a new install.
    expect(disk.imports.at(-1)).toMatchObject({ wipe: true, settings: { lang: 'es', seeded: '1', analyticsOptOut: '0', onboarded: '1' } });
    expect(disk.imports.at(-1)?.settings).not.toHaveProperty('wellness');
  });
  it('keeps the privacy choice, as Delete all data does, and on iOS the language with the device language it was picked on', async () => {
    disk.settings.analyticsOptOut = '1';
    device.tags = ['en-GB'];
    const app = await launch('ios');
    await app.appStore.seedForQa(SAMPLE);
    expect(disk.imports.at(-1)?.settings).toEqual({ lang: 'es', deviceLang: 'en', seeded: '1', analyticsOptOut: '1', onboarded: '1' });
    expect(app.appStore.getState().analyticsOptOut).toBe(true);
  });
  it('keeps the pinned day: refreshToday, the midnight timer and a return to the foreground leave it', async () => {
    const app = await launch();
    expect(app.appStore.getState().today).toBe('2026-11-28'); // the clock, before the seed
    const appState = fakeAppState();
    const stop = app.watchMidnight(appState);
    await app.appStore.seedForQa(SAMPLE);
    app.appStore.refreshToday();
    expect(app.appStore.getState().today).toBe('2026-08-26');
    await vi.advanceTimersByTimeAsync(24 * 3_600_000); // past midnight, with the app open: the timer fires
    expect(new Date().getDate()).toBe(29);
    expect(app.appStore.getState().today).toBe('2026-08-26');
    appState.change('background');
    appState.change('active');
    expect(app.appStore.getState().today).toBe('2026-08-26');
    stop();
  });
  it('lasts until the app is relaunched: the next run follows the clock, with the data the seed wrote', async () => {
    const app = await launch();
    await app.appStore.seedForQa(SAMPLE);
    const next = await launch();
    expect(next.appStore.pinnedToday()).toBeNull();
    expect(next.appStore.getState()).toMatchObject({ today: '2026-11-28', lang: 'es', onboarded: true });
    expect(next.appStore.getState().activities.map((a) => a.id)).toEqual(['gym', 'read', 'treatment', 'plants']);
    next.appStore.refreshToday();
    expect(next.appStore.getState().today).toBe('2026-11-28');
  });
  it("plans the reminders from the pinned day, so none of the seeded days' reminders, long past, is scheduled", async () => {
    const app = await launch();
    const { rescheduleReminders } = await import('../reminders/service');
    expect(await rescheduleReminders()).toBe(14); // Walk at 09:00, from the clock's day
    expect(native.scheduled[0]).toBe('act:walk:2026-11-28');
    await app.appStore.seedForQa(SAMPLE);
    expect(app.appStore.getState().activities.every((a) => !!a.reminder)).toBe(true); // the sample has a reminder on each
    expect(await rescheduleReminders()).toBe(0);
    expect(native.scheduled).toEqual([]);
  });
  it('changes nothing when the write fails: the data, the language and the day stay as they were', async () => {
    const app = await launch();
    const before = app.appStore.getState();
    disk.failNextImport = true;
    await expect(app.appStore.seedForQa(SAMPLE)).rejects.toThrow('SQLITE_FULL');
    expect(app.appStore.getState()).toBe(before);
    expect(app.getLang()).toBe('en');
    expect(app.appStore.pinnedToday()).toBeNull();
    expect(app.appStore.lastTab()).toBe('stats');
  });
  it('goes back to the appearance a new install has: filled cells, the list, a colour per activity (TR-98)', async () => {
    // The flows start from the screens as the canvas draws them by default, whatever the last run chose.
    Object.assign(disk.settings, { cellStyle: 'dots', todayLayout: 'blocks', accentMode: 'mono' });
    const app = await launch();
    expect(app.appStore.getState()).toMatchObject({ cellStyle: 'dots', todayLayout: 'blocks', accentMode: 'mono' });
    await app.appStore.seedForQa(SAMPLE);
    expect(app.appStore.getState()).toMatchObject({ cellStyle: 'filled', todayLayout: 'list', accentMode: 'activity' });
    // The wipe takes the saved choices; the seed writes none back, so the next launch starts from the defaults too.
    expect(disk.imports.at(-1)?.settings).toEqual({ lang: 'es', seeded: '1', analyticsOptOut: '0', onboarded: '1' });
  });
  it('opens a new activity in the conversational editor with editor=conversation, and in the form again with the next seed without it (TR-98)', async () => {
    const app = await launch();
    const { editorVariant } = await import('./experiments');
    expect(editorVariant()).toBe('form');
    await app.appStore.seedForQa({ ...SAMPLE, editor: 'conversation' });
    expect(editorVariant()).toBe('conversation');
    // In memory only: nothing about it is written, so a relaunch is the form again.
    expect(disk.imports.at(-1)?.settings).toEqual({ lang: 'es', seeded: '1', analyticsOptOut: '0', onboarded: '1' });
    await app.appStore.seedForQa(SAMPLE);
    expect(editorVariant()).toBe('form');
  });
  it('turns streaks off again, with one grace day, as on a new install (TR-97)', async () => {
    Object.assign(disk.settings, { streaks: '1', streakGrace: '2' });
    const app = await launch();
    expect(app.appStore.getState()).toMatchObject({ streaks: true, streakGrace: 2 });
    await app.appStore.seedForQa(SAMPLE);
    expect(app.appStore.getState()).toMatchObject({ streaks: false, streakGrace: 1 });
    expect(disk.settings).not.toHaveProperty('streaks');
  });
  it("gives the month's one share back, as on a new install (TR-92)", async () => {
    disk.settings.lastShareMonth = '2026-11';
    const app = await launch();
    expect(app.appStore.lastShareMonth()).toBe('2026-11');
    await app.appStore.seedForQa(SAMPLE);
    expect(app.appStore.lastShareMonth()).toBeNull();
    expect(disk.settings).not.toHaveProperty('lastShareMonth');
  });
  it('turns Pro on with pro=1, and off again with the next seed without it', async () => {
    const app = await launch();
    const { hasPro } = await import('./entitlements');
    expect(hasPro()).toBe(false);
    await app.appStore.seedForQa({ ...SAMPLE, pro: true });
    expect(hasPro()).toBe(true);
    await app.appStore.seedForQa(SAMPLE);
    expect(hasPro()).toBe(false);
  });
});

describe('the QA start in a store build (TR-76)', () => {
  it('changes nothing: no write, the same data and the day of the clock', async () => {
    qa.build = false;
    const app = await launch();
    const before = app.appStore.getState();
    await app.appStore.seedForQa({ ...SAMPLE, pro: true, editor: 'conversation' });
    expect((await import('./entitlements')).hasPro()).toBe(false);
    expect((await import('./experiments')).editorVariant()).toBe('form');
    expect(disk.imports).toEqual([]);
    expect(app.appStore.getState()).toBe(before);
    expect(app.appStore.pinnedToday()).toBeNull();
    app.appStore.refreshToday();
    expect(app.appStore.getState().today).toBe('2026-11-28');
  });
});
