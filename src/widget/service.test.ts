/**
 * The home-screen widget is handed its sheet after each change that shows on it, and the days marked on it reach the
 * store, once (TR-91). Only the native modules and the database are replaced: the store, the rules and the texts are
 * the app's own.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays, todayKey, type Activity, type Log } from '../engine';
import type { Persister } from '../data/persistence';
import type { WidgetSheet } from './model';

(globalThis as Record<string, unknown>).__DEV__ = false;

const TODAY = todayKey();
const activity = (id: string, extra: Partial<Activity> = {}): Activity => ({ id, name: `${id}!`, icon: 'star', color: 'sky', record: 'check', start: addDays(TODAY, -30), freq: { type: 'daily' }, ...extra });

/** The native module: the marks it holds, the sheets the app wrote, and what listens to it. */
const native = vi.hoisted(() => ({
  linked: true,
  canPin: true,
  marks: [] as { activityId: string; date?: string }[],
  sheets: [] as string[],
  pinned: [] as string[],
  cleared: 0,
  /** What the app asked of it, in order: "write", "drop 2". */
  calls: [] as string[],
  /** The phone refuses the sheet's file. */
  refuses: false,
  listeners: new Set<() => void>(),
}));
const disk = vi.hoisted(() => ({ activities: [] as Activity[], logs: [] as Log[], writes: [] as string[], fails: false, plans: 0 }));
const device = vi.hoisted(() => ({ os: 'ios', states: new Set<(state: string) => void>() }));
const sent = vi.hoisted(() => [] as [string, unknown][]);

vi.mock('./native', () => ({
  get widgetNative() {
    if (!native.linked) return null;
    return {
      addListener: (_: string, l: () => void) => {
        native.listeners.add(l);
        return { remove: () => native.listeners.delete(l) };
      },
      write: (sheet: string) => {
        if (native.refuses) throw new Error('no room left');
        native.calls.push('write');
        native.sheets.push(sheet);
      },
      marks: () => JSON.stringify(native.marks),
      drop: (count: number) => {
        native.calls.push(`drop ${count}`);
        native.marks.splice(0, count);
      },
      clear: () => { native.marks = []; native.cleared += 1; },
      ...(device.os === 'android' ? { canPin: () => native.canPin, pin: (size: string) => (native.canPin ? (native.pinned.push(size), true) : false) } : {}),
    };
  },
}));
vi.mock('../shortcuts/native', () => ({ shortcutsNative: null }));
vi.mock('../analytics', async (original) => ({ ...(await original<typeof import('../analytics')>()), track: (event: string, props: unknown) => { sent.push([event, props]); } }));
vi.mock('react-native', () => ({
  Platform: { get OS() { return device.os; }, select: (o: Record<string, unknown>) => o[device.os] ?? o.default },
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
/** The app left for the home screen, which hands over what a change left waiting; then back. */
const leave = async () => {
  device.states.forEach((l) => l('background'));
  await settle();
};
let stop: () => void = () => {};
let PUBLISH_WAIT_MS = 0;

/** A build with no store key: it sells nothing on either platform. */
const NO_KEYS = { ios: '', android: '' };

/**
 * The app's JavaScript starting on `os` as app/_layout.tsx starts it. `keys` are the store keys of the build: the
 * repository's own (both stores', since 2026-12-24) unless a test names others.
 */
async function start(os: 'ios' | 'android', activities: Activity[], logs: Log[] = [], keys: { ios: string; android: string } | null = null) {
  stop();
  Object.assign(device, { os });
  Object.assign(disk, { activities, logs, writes: [], fails: false, plans: 0 });
  Object.assign(native, { sheets: [], pinned: [], cleared: 0, calls: [] });
  sent.length = 0;
  vi.resetModules();
  (await import('../purchases/config')).setKeysForTests(keys);
  const { appStore, ensureStore } = await import('../store/appStore');
  const entitlements = await import('../store/entitlements');
  const service = await import('./service');
  await ensureStore(false, os);
  stop = service.startWidget();
  await settle();
  PUBLISH_WAIT_MS = service.PUBLISH_WAIT_MS;
  return { appStore, entitlements, ...service };
}
/** A check tapped on the widget while the app runs: the native side keeps the mark, then says so. */
const mark = async (activityId: string, date: string) => {
  native.marks.push({ activityId, date });
  native.listeners.forEach((l) => l());
  await settle();
};
const sheet = () => JSON.parse(native.sheets.at(-1) ?? 'null') as WidgetSheet;
const todays = (id: string) => {
  const day = sheet().days[0]!;
  return day.rows.find((r) => r.id === id)!.week[day.weekToday];
};

afterEach(() => {
  stop();
  stop = () => {};
  Object.assign(native, { linked: true, canPin: true, marks: [], refuses: false });
});

describe("the widget's sheet, kept up to date (TR-91)", () => {
  it('is written at launch and after each change that shows on the widget, once', async () => {
    const { appStore } = await start('ios', [activity('read'), activity('gym')]);
    expect(native.sheets).toHaveLength(1);
    expect(sheet()).toMatchObject({ v: 1, lang: 'es', scheme: 'dark' });
    expect(sheet().days[0]).toMatchObject({ date: TODAY, due: ['read', 'gym'] });
    void appStore.setLog('read', TODAY, 'done');
    void appStore.setLog('gym', TODAY, 'min');
    await settle();
    expect(native.sheets, 'not inside the tap').toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, PUBLISH_WAIT_MS));
    expect(native.sheets).toHaveLength(2); // two changes made together, handed over once
    expect([todays('read'), todays('gym'), sheet().days[0]!.due]).toEqual(['d', 'm', []]);
    appStore.setThemeMode('light');
    await leave();
    expect(sheet().scheme, 'at once when the app is left').toBe('light');
    appStore.setCellStyle('dots');
    await leave();
    expect(sheet().themes.dark.hues.sky!.d).toMatchObject({ r: true });
    appStore.setLang('en');
    await leave();
    expect(sheet().days[0]!.left[0]).toBe('Done for today');
    const written = native.sheets.length;
    appStore.setMorningSummary(true); // nothing the widget shows
    appStore.setStreaks(true);
    await leave();
    expect(native.sheets).toHaveLength(written);
    appStore.setArchived('gym', true);
    await leave();
    expect(sheet().days[0]!.rows.map((r) => r.id)).toEqual(['read']);
    await new Promise((resolve) => setTimeout(resolve, PUBLISH_WAIT_MS + 20));
    expect(native.sheets, 'nothing written twice').toHaveLength(written + 1);
  });
  it('says who may see it: the days with Pro, the preview without, and no word about Pro on an iPhone that sells nothing', async () => {
    await start('ios', [activity('read')], [], NO_KEYS);
    expect(sheet()).toMatchObject({ access: 'hidden', texts: { locked: '' } });
    await start('android', [activity('read')], [], NO_KEYS);
    expect(sheet()).toMatchObject({ access: 'locked', texts: { locked: 'Con TraceRoutine Pro' } });
    // The repository's own build sells Pro on both platforms, so an iPhone without Pro gets the preview too.
    for (const os of ['ios', 'android'] as const) {
      await start(os, [activity('read')]);
      expect(sheet(), os).toMatchObject({ access: 'locked', texts: { locked: 'Con TraceRoutine Pro' } });
    }
  });
  it('opens the moment Pro is bought and goes back to its preview when Pro ends, with no other change (TR-96)', async () => {
    const { appStore } = await start('android', [activity('read')]);
    const { setKeysForTests } = await import('../purchases/config');
    setKeysForTests({ ios: 'appl_TestKeyForTheAppStore', android: 'goog_TestKeyForGooglePlay' });
    try {
      expect(sheet().access).toBe('locked');
      const written = native.sheets.length;
      appStore.setBoughtPro(true);
      await new Promise((resolve) => setTimeout(resolve, PUBLISH_WAIT_MS + 20));
      expect(native.sheets).toHaveLength(written + 1);
      expect(sheet()).toMatchObject({ access: 'open' });
      appStore.setBoughtPro(false);
      await new Promise((resolve) => setTimeout(resolve, PUBLISH_WAIT_MS + 20));
      expect(sheet()).toMatchObject({ access: 'locked', texts: { locked: 'Con TraceRoutine Pro' } });
    } finally {
      appStore.setBoughtPro(false);
      setKeysForTests(null);
    }
  });
  it('goes with Delete all data, and so do the marks waiting', async () => {
    const { appStore } = await start('ios', [activity('read')]);
    native.marks.push({ activityId: 'read', date: TODAY });
    await appStore.clearAll();
    await leave();
    expect(native.cleared).toBe(1);
    expect(native.marks).toEqual([]);
    expect(sheet().days[0]!.rows).toEqual([]);
  });
});

describe('a day marked on the widget (TR-91)', () => {
  it('with the app closed, is logged as the app starts, its reminder planned no more, and forgotten', async () => {
    native.marks = [{ activityId: 'read', date: addDays(TODAY, -1) }, { activityId: 'gym', date: TODAY }];
    const { appStore } = await start('ios', [activity('read'), activity('gym')]);
    expect(disk.writes).toEqual([`read|${addDays(TODAY, -1)}|done`, `gym|${TODAY}|done`]);
    expect(appStore.getState().logs[`gym|${TODAY}`]).toEqual({ activityId: 'gym', date: TODAY, state: 'done' });
    expect(native.marks).toEqual([]);
    expect(disk.plans).toBe(1);
    expect(todays('gym')).toBe('d');
    expect(sent).toEqual([['complete', { source: 'widget' }], ['complete', { source: 'widget' }]]);
  });
  it('with the app running, is logged at once', async () => {
    await start('android', [activity('read')]);
    await mark('read', TODAY);
    expect(disk.writes).toEqual([`read|${TODAY}|done`]);
    expect(native.marks).toEqual([]);
    expect(todays('read')).toBe('d');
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
  it('is logged once, never over what the day already has, and has the widget drawn again either way', async () => {
    native.marks = [{ activityId: 'read', date: TODAY }, { activityId: 'read', date: TODAY }, { activityId: 'gym', date: TODAY }, { activityId: 'deleted', date: TODAY }, { activityId: 'read' }];
    const { appStore } = await start('ios', [activity('read'), activity('gym')], [{ activityId: 'gym', date: TODAY, state: 'min', value: 10 }]);
    expect(disk.writes).toEqual([`read|${TODAY}|done`]);
    expect(appStore.getState().logs[`gym|${TODAY}`]).toMatchObject({ state: 'min', value: 10 });
    expect(native.marks).toEqual([]);
    // The day's sheet first, then the marks: the old sheet without them would show the day not done in between.
    expect(native.calls.slice(-2)).toEqual(['write', 'drop 5']);
    const written = native.sheets.length;
    await mark('gym', TODAY); // already logged: no sheet to write, but the mark drawn on the widget has to go
    expect(disk.writes).toHaveLength(1);
    expect(native.sheets).toHaveLength(written);
    expect(native.calls.at(-1)).toBe('drop 1'); // which has the widget drawn again
    expect(native.marks).toEqual([]);
    expect(disk.plans).toBe(1);
  });
  it('stops nothing when the phone refuses the sheet, and hands it over the next time', async () => {
    native.refuses = true;
    const { appStore } = await start('ios', [activity('read')]);
    expect(native.sheets).toEqual([]);
    void appStore.setLog('read', TODAY, 'done');
    await leave();
    expect(native.sheets).toEqual([]);
    native.refuses = false;
    appStore.setThemeMode('light');
    await leave();
    expect(native.sheets).toHaveLength(1);
    expect(sheet()).toMatchObject({ scheme: 'light' });
    expect(todays('read')).toBe('d');
  });
  it('is not forgotten when the database refuses it', async () => {
    await start('ios', [activity('read')]);
    disk.fails = true;
    await mark('read', TODAY);
    expect(native.marks).toEqual([{ activityId: 'read', date: TODAY }]);
  });
});

describe("Android's home screen asked for the widget (TR-91)", () => {
  it('is asked for the size picked, and says when it cannot be asked', async () => {
    const { canPinWidget, pinWidget } = await start('android', []);
    expect(canPinWidget()).toBe(true);
    expect(pinWidget('month')).toBe(true);
    expect(native.pinned).toEqual(['month']);
    native.canPin = false;
    expect([canPinWidget(), pinWidget('week')]).toEqual([false, false]);
  });
  it('is never asked on an iPhone, which has no way to', async () => {
    const { canPinWidget, pinWidget } = await start('ios', []);
    expect([canPinWidget(), pinWidget('week')]).toEqual([false, false]);
  });
});

describe('a build without the native module (the web, an older build, an iPhone build without the widget)', () => {
  it('starts nothing and writes nothing', async () => {
    native.linked = false;
    const { publishWidget } = await start('ios', [activity('read')]);
    expect(native.listeners.size).toBe(0);
    expect(() => publishWidget()).not.toThrow();
    expect(native.sheets).toEqual([]);
  });
});
