/**
 * The days marked from Siri, the Shortcuts app and Android's launcher reach the store, once (TR-172), and the native
 * side is told again after each change what it can answer or offer. Only the native modules and the database are
 * replaced: the store, the rules and the texts are the app's own.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays, todayKey, type Activity, type Log } from '../engine';
import type { Persister } from '../data/persistence';
import type { TodaySheet } from './model';

(globalThis as Record<string, unknown>).__DEV__ = false;

const TODAY = todayKey();
const activity = (id: string, extra: Partial<Activity> = {}): Activity => ({ id, name: `${id}!`, icon: 'star', color: 'sky', record: 'check', start: addDays(TODAY, -30), freq: { type: 'daily' }, ...extra });

/** The native module: the marks it holds, what the app told it, and what listens to it. */
const native = vi.hoisted(() => ({
  linked: true,
  marks: [] as { activityId: string; date?: string }[],
  sheets: [] as string[],
  namesChanged: [] as boolean[],
  published: [] as { all: { id: string; name: string }[]; due: string[]; gone: string }[],
  cleared: 0,
  listeners: new Set<() => void>(),
}));
const disk = vi.hoisted(() => ({ activities: [] as Activity[], logs: [] as Log[], writes: [] as string[], fails: false, plans: 0 }));
const device = vi.hoisted(() => ({ os: 'ios', states: new Set<(state: string) => void>() }));

vi.mock('./native', () => ({
  get shortcutsNative() {
    if (!native.linked) return null;
    return {
      addListener: (_: string, l: () => void) => {
        native.listeners.add(l);
        return { remove: () => native.listeners.delete(l) };
      },
      marks: () => JSON.stringify(native.marks),
      drop: (count: number) => { native.marks.splice(0, count); },
      clear: () => { native.marks = []; native.cleared += 1; },
      ...(device.os === 'ios'
        ? { write: (sheet: string, changed: boolean) => { native.sheets.push(sheet); native.namesChanged.push(changed); } }
        : { publish: (all: { id: string; name: string }[], due: string[], gone: string) => { native.published.push({ all, due, gone }); } }),
    };
  },
}));
vi.mock('react-native', () => ({
  Platform: { get OS() { return device.os; } },
  AppState: { addEventListener: (_: string, l: (state: string) => void) => { device.states.add(l); return { remove: () => device.states.delete(l) }; } },
  AccessibilityInfo: { announceForAccessibility: () => {}, announceForAccessibilityWithOptions: () => {} },
}));
vi.mock('../i18n/device', () => ({ deviceLocaleTags: () => ['es-ES'] }));
vi.mock('../reminders/service', () => ({ rescheduleReminders: async () => { disk.plans += 1; return 0; } }));
vi.mock('../data/persistence', () => {
  const persister = (): Persister => ({
    load: async () => ({ activities: disk.activities, logs: disk.logs, settings: {} }),
    saveActivity: async () => {},
    deleteActivity: async () => {},
    setLog: async (id, date, state) => {
      if (disk.fails) throw new Error('SQLITE_FULL');
      disk.writes.push(`${id}|${date}|${state}`);
    },
    setDailyNote: async () => {},
    setSetting: async () => {},
    saveRoutines: async () => {},
    clearAll: async () => {},
    importAll: async () => {},
  });
  return { createMemoryPersister: persister, createPersister: async () => persister() };
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
let stop: () => void = () => {};

/** The app's JavaScript starting on `os` as app/_layout.tsx starts it. */
async function start(os: 'ios' | 'android', activities: Activity[], logs: Log[] = []) {
  stop();
  Object.assign(device, { os });
  Object.assign(disk, { activities, logs, writes: [], fails: false, plans: 0 });
  Object.assign(native, { sheets: [], namesChanged: [], published: [], cleared: 0 });
  vi.resetModules();
  const { appStore, ensureStore } = await import('../store/appStore');
  const service = await import('./service');
  const { currentToast, hideToast } = await import('../ui/toast');
  const { peekOpenRequest } = await import('../reminders/openRequest');
  const openedOn = peekOpenRequest();
  await ensureStore(false, os);
  stop = service.startShortcuts();
  await settle();
  return { appStore, currentToast, hideToast, peekOpenRequest, openedOn, publishShortcuts: service.publishShortcuts };
}
/** A day marked from outside while the app runs: the native side keeps it, then says so. */
const mark = async (activityId: string, date?: string) => {
  native.marks.push({ activityId, ...(date ? { date } : {}) });
  native.listeners.forEach((l) => l());
  await settle();
};
const sheet = () => JSON.parse(native.sheets.at(-1) ?? 'null') as TodaySheet;

afterEach(() => {
  stop();
  stop = () => {};
  Object.assign(native, { linked: true, marks: [] });
});

describe('a day marked from Siri or the Shortcuts app (TR-172)', () => {
  it('with the app closed, is logged as the app starts, its reminder planned no more, and forgotten', async () => {
    native.marks = [{ activityId: 'read', date: addDays(TODAY, -1) }, { activityId: 'gym', date: TODAY }];
    const { appStore } = await start('ios', [activity('read'), activity('gym')]);
    expect(disk.writes).toEqual([`read|${addDays(TODAY, -1)}|done`, `gym|${TODAY}|done`]);
    expect(appStore.getState().logs[`gym|${TODAY}`]).toEqual({ activityId: 'gym', date: TODAY, state: 'done' }); // minutes and amounts: no value
    expect(native.marks).toEqual([]);
    expect(disk.plans).toBe(1);
    expect(sheet().days[TODAY].logged).toEqual({ gym: 'done' });
  });
  it('with the app open or in the background, is logged at once, with nothing to show: Siri has answered', async () => {
    const { currentToast, peekOpenRequest } = await start('ios', [activity('read')]);
    await mark('read', TODAY);
    expect(disk.writes).toEqual([`read|${TODAY}|done`]);
    expect(currentToast()).toBeNull();
    expect(peekOpenRequest()).toBeNull();
  });
  it('is logged on the return to the foreground when nothing heard it', async () => {
    await start('ios', [activity('read')]);
    native.marks.push({ activityId: 'read', date: TODAY });
    device.states.forEach((l) => l('background'));
    await settle();
    expect(disk.writes).toEqual([]);
    device.states.forEach((l) => l('active'));
    await settle();
    expect(disk.writes).toEqual([`read|${TODAY}|done`]);
  });
  it('is logged once, and never over what the day already has', async () => {
    native.marks = [{ activityId: 'read', date: TODAY }, { activityId: 'read', date: TODAY }, { activityId: 'gym', date: TODAY }, { activityId: 'deleted', date: TODAY }];
    const { appStore } = await start('ios', [activity('read'), activity('gym')], [{ activityId: 'gym', date: TODAY, state: 'min', value: 10 }]);
    expect(disk.writes).toEqual([`read|${TODAY}|done`]);
    expect(appStore.getState().logs[`gym|${TODAY}`]).toMatchObject({ state: 'min', value: 10 });
    expect(native.marks).toEqual([]);
  });
  it('is not forgotten when the database refuses it', async () => {
    await start('ios', [activity('read')]);
    disk.fails = true;
    await mark('read', TODAY);
    expect(native.marks).toEqual([{ activityId: 'read', date: TODAY }]);
  });
});

describe('the sheet Siri answers from, kept up to date (TR-172)', () => {
  it('is written at launch and after each change that matters, once, and says when the names changed', async () => {
    const { appStore } = await start('ios', [activity('read'), activity('gym')]);
    expect(native.sheets).toHaveLength(1);
    expect(sheet().activities.map((a) => a.id)).toEqual(['read', 'gym']);
    appStore.setThemeMode('light');
    await settle();
    expect(native.sheets).toHaveLength(1);
    void appStore.setLog('read', TODAY, 'skip');
    void appStore.setLog('gym', TODAY, 'done');
    await settle();
    expect(native.sheets).toHaveLength(2);
    expect(sheet().days[TODAY].logged).toEqual({ read: 'skip', gym: 'done' });
    appStore.setArchived('gym', true);
    await settle();
    appStore.deleteActivity('read');
    await settle();
    expect(sheet().activities).toEqual([]);
    appStore.setLang('en');
    await settle();
    expect(sheet().texts.leftNone).toBe('Nothing left for today.');
    expect(native.namesChanged).toEqual([true, false, true, true, false]);
  });
  it('goes with Delete all data, and so do the marks waiting', async () => {
    const { appStore } = await start('ios', [activity('read')]);
    native.marks.push({ activityId: 'read', date: TODAY });
    await appStore.clearAll();
    await settle();
    expect(native.cleared).toBe(1);
    expect(native.marks).toEqual([]);
    expect(sheet().activities).toEqual([]);
    expect(sheet().days[TODAY]).toEqual({ due: [], logged: {} });
  });
  it("goes with a backup's Replace, and stays with a Merge", async () => {
    const { appStore } = await start('ios', [activity('read')]);
    await appStore.importSnapshot({ activities: [activity('gym')], logs: [], settings: {} }, 'merge');
    expect(native.cleared).toBe(0);
    await appStore.importSnapshot({ activities: [activity('gym')], logs: [], settings: {} }, 'replace');
    await settle();
    expect(native.cleared).toBe(1);
    expect(sheet().activities.map((a) => a.id)).toEqual(['gym']);
  });
});

describe("the app icon's shortcuts on Android (TR-172)", () => {
  it('offer what is left today, and every activity for one kept on the home screen', async () => {
    const { appStore } = await start('android', [activity('read'), activity('gym'), activity('old', { archived: true })]);
    const all = [{ id: 'read', name: 'read!' }, { id: 'gym', name: 'gym!' }];
    expect(native.published).toEqual([{ all, due: ['read', 'gym'], gone: 'Esa actividad ya no está en TraceRoutine.' }]);
    void appStore.setLog('read', TODAY, 'done');
    await settle();
    expect(native.published.at(-1)).toMatchObject({ all, due: ['gym'] });
    appStore.deleteActivity('gym');
    await settle();
    expect(native.published.at(-1)).toMatchObject({ all: [all[0]], due: [] });
  });
  it('with the app closed, opens Today on the activity, logs it once and says so', async () => {
    native.marks = [{ activityId: 'read' }];
    const { openedOn, currentToast, hideToast } = await start('android', [activity('read')]);
    expect(openedOn).toEqual({ focus: 'read' }); // asked for before the tabs could reopen on another one
    expect(disk.writes).toEqual([`read|${TODAY}|done`]);
    expect(currentToast()).toBe('read!: hecha por hoy.');
    await mark('read');
    expect(disk.writes).toHaveLength(1);
    expect(currentToast()).toBe('read! ya tiene registro hoy: hecha. Nada cambia.');
    hideToast();
  });
  it("logs nothing for a shortcut left from a day it was due, and says today it isn't", async () => {
    const { currentToast, hideToast } = await start('android', [activity('later', { start: addDays(TODAY, 3) })]);
    await mark('later');
    expect(disk.writes).toEqual([]);
    expect(currentToast()).toBe('Hoy no toca later!. Nada cambia.');
    hideToast();
  });
});

describe('a build without the native module (the web, an older development build)', () => {
  it('starts nothing', async () => {
    native.linked = false;
    const { publishShortcuts } = await start('ios', [activity('read')]);
    expect(native.listeners.size).toBe(0);
    expect(() => publishShortcuts()).not.toThrow();
    expect(native.sheets).toEqual([]);
  });
});
