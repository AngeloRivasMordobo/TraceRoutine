import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isAnalyticsOptedOut } from '../analytics';
import { addDays, isDue, pendingSince } from '../engine';
import type { Persister } from '../data/persistence';
import { getLang } from '../i18n';
import { newDraft } from '../ui/editor/editorModel';
import { appStore, bootstrapStore, ensureStore, logLookup } from './appStore';

// __DEV__ is a React Native global; tests run in node.
(globalThis as Record<string, unknown>).__DEV__ = false;

/** Let the store's write-through (fire-and-forget) finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const device = vi.hoisted(() => ({
  tags: ['en-US'] as string[],
  saved: {} as Record<string, string>,
  /** Each log write that reached the persister, as the database would get it. */
  logWrites: [] as { date: string; state: string | null; extra?: Record<string, unknown> }[],
  /** How many times the database was read, and whether the next read fails. */
  loads: 0,
  failNextLoad: false,
  /** Whether the next import fails, as SQLite fails one it refuses: nothing of it written. */
  failNextImport: false,
  /** The settings the last import wrote in its one transaction, and the key of each setting written on its own. */
  imported: undefined as Record<string, string> | undefined,
  settingWrites: [] as string[],
}));

vi.mock('../i18n/device', () => ({ deviceLocaleTags: () => device.tags }));
// The real persister opens SQLite. This one keeps the settings in `device.saved`, which outlives a
// launch the way the database does, so calling bootstrapStore() again is the next launch.
vi.mock('../data/persistence', () => {
  const disk = (): Persister => ({
    load: async () => {
      device.loads += 1;
      if (device.failNextLoad) {
        device.failNextLoad = false;
        throw new Error('database locked');
      }
      return { activities: [], logs: [], settings: { ...device.saved } };
    },
    saveActivity: async () => {},
    deleteActivity: async () => {},
    setLog: async (_id, date, state, extra) => { device.logWrites.push({ date, state, extra: extra as Record<string, unknown> | undefined }); },
    setSetting: async (key, value) => { device.settingWrites.push(key); device.saved[key] = value; },
    clearAll: async () => { device.saved = {}; },
    importAll: async ({ wipe, settings }) => {
      if (device.failNextImport) {
        device.failNextImport = false;
        throw new Error('NOT NULL constraint failed: activities.icon');
      }
      device.imported = { ...settings };
      if (wipe) device.saved = {};
      Object.assign(device.saved, settings);
    },
  });
  return { createMemoryPersister: disk, createPersister: async () => disk() };
});

describe('starting language', () => {
  beforeEach(() => { device.saved = {}; });

  it('starts a first launch in Spanish on a Spanish device', async () => {
    device.tags = ['es-MX'];
    await bootstrapStore(false);
    expect(appStore.getState().lang).toBe('es');
    expect(getLang()).toBe('es');
  });
  it('starts a first launch in English on an English device', async () => {
    device.tags = ['en-GB'];
    await bootstrapStore(false);
    expect(appStore.getState().lang).toBe('en');
    expect(getLang()).toBe('en');
  });
  it('falls back to English on a device language the app does not speak', async () => {
    device.tags = ['pt-BR'];
    await bootstrapStore(false);
    expect(appStore.getState().lang).toBe('en');
  });
  it('keeps the language the user picked over the device language', async () => {
    device.tags = ['es-ES'];
    device.saved = { lang: 'en' };
    await bootstrapStore(false);
    expect(appStore.getState().lang).toBe('en');
    expect(getLang()).toBe('en');
  });
});

describe('language on iOS, where Settings → TraceRoutine → Language exists', () => {
  beforeEach(() => { device.saved = {}; });

  it('follows a language changed in iOS Settings after the in-app pick', async () => {
    device.tags = ['en-US'];
    await bootstrapStore(false, 'ios');
    appStore.setLang('en'); // the onboarding toggle
    await settle();
    expect(device.saved).toMatchObject({ lang: 'en', deviceLang: 'en' });
    device.tags = ['es-ES']; // iOS Settings → TraceRoutine → Language → Español relaunches the app
    await bootstrapStore(false, 'ios');
    expect(appStore.getState().lang).toBe('es');
    expect(getLang()).toBe('es');
    expect(device.saved).toMatchObject({ lang: 'es', deviceLang: 'es' });
  });
  it('keeps the in-app pick while the iOS language stays the same', async () => {
    device.tags = ['es-MX'];
    await bootstrapStore(false, 'ios');
    appStore.setLang('en');
    await settle();
    await bootstrapStore(false, 'ios');
    expect(appStore.getState().lang).toBe('en');
  });
  it('starts noticing iOS changes for a pick saved before the device language was recorded', async () => {
    device.saved = { lang: 'en' };
    device.tags = ['es-ES'];
    await bootstrapStore(false, 'ios');
    expect(appStore.getState().lang).toBe('en');
    expect(device.saved.deviceLang).toBe('es');
    device.tags = ['en-GB'];
    await bootstrapStore(false, 'ios');
    expect(appStore.getState().lang).toBe('en');
    device.tags = ['es-ES'];
    await bootstrapStore(false, 'ios');
    expect(appStore.getState().lang).toBe('es');
  });
  it('still follows iOS Settings after Delete all data saved the language', async () => {
    device.tags = ['en-US'];
    await bootstrapStore(false, 'ios');
    await appStore.clearAll();
    device.tags = ['es-ES'];
    await bootstrapStore(false, 'ios');
    expect(appStore.getState().lang).toBe('es');
  });
  it('on Android keeps the in-app pick when the device language changes, as before', async () => {
    device.tags = ['en-US'];
    await bootstrapStore(false, 'android');
    appStore.setLang('en');
    await settle();
    expect(device.saved.deviceLang).toBeUndefined();
    device.tags = ['es-ES'];
    await bootstrapStore(false, 'android');
    expect(appStore.getState().lang).toBe('en');
  });
});

describe('settings that outlive Delete all data and a replace import', () => {
  beforeEach(() => { device.saved = {}; device.tags = ['en-US']; });

  it('keeps the analytics opt-out after Delete all data', async () => {
    await bootstrapStore(false);
    appStore.setAnalyticsOptOut(true);
    await settle();
    await appStore.clearAll();
    await bootstrapStore(false); // next launch
    expect(appStore.getState().analyticsOptOut).toBe(true);
    expect(isAnalyticsOptedOut()).toBe(true);
  });
  it('keeps the analytics opt-out and the morning summary after a backup restored with Replace', async () => {
    await bootstrapStore(false);
    appStore.setAnalyticsOptOut(true);
    appStore.setMorningSummary(false);
    await settle();
    await appStore.importSnapshot({ activities: [], logs: [], settings: {} }, 'replace');
    await bootstrapStore(false);
    expect(appStore.getState().analyticsOptOut).toBe(true);
    expect(appStore.getState().morningSummary).toBe(false);
  });
});

describe('a backup import the database refuses (TR-66)', () => {
  beforeEach(() => { device.saved = {}; device.tags = ['en-US']; });

  for (const mode of ['replace', 'merge'] as const) {
    it(`throws and changes nothing, on the phone or on screen (${mode})`, async () => {
      await bootstrapStore(false);
      const walk = { ...newDraft('walk', appStore.getState().today), name: 'Walk' };
      appStore.upsertActivity(walk);
      await appStore.setLog('walk', appStore.getState().today, 'done');
      appStore.setMorningSummary(false);
      await settle();
      const before = appStore.getState();
      const saved = { ...device.saved };
      device.failNextImport = true;
      await expect(appStore.importSnapshot({ activities: [{ ...walk, id: 'other' }], logs: [], settings: {} }, mode)).rejects.toThrow(/constraint/);
      expect(appStore.getState()).toBe(before); // not a single emit
      expect(device.saved).toEqual(saved); // the settings were not wiped
      await bootstrapStore(false); // next launch
      expect(appStore.getState().morningSummary).toBe(false);
    });
  }
  // A Replace's wipe and what it keeps, the language included (on iOS with the device language it was saved against),
  // go in the import's one write, never in a write of their own.
  for (const os of ['android', 'ios'] as const) {
    it(`writes the language with what it keeps after a Replace, in the same write (${os})`, async () => {
      device.tags = ['es-MX'];
      await bootstrapStore(false, os);
      device.imported = undefined;
      device.settingWrites = [];
      await appStore.importSnapshot({ activities: [], logs: [], settings: {} }, 'replace');
      expect(device.settingWrites).toEqual([]); // nothing written outside the import's transaction
      expect(device.imported).toMatchObject({ lang: 'es', ...(os === 'ios' ? { deviceLang: 'es' } : {}), onboarded: '1', seeded: '1' });
      expect(device.saved).toMatchObject({ lang: 'es', onboarded: '1', seeded: '1' });
    });
  }
});

describe('the tab the app reopens on (TR-146)', () => {
  beforeEach(async () => {
    device.saved = {};
    device.tags = ['en-US'];
    await bootstrapStore(false);
  });

  it('is the last tab the app showed, once the app is closed and opened again', async () => {
    expect(appStore.lastTab()).toBe('index'); // a first launch opens on Today
    appStore.setLastTab('stats');
    await settle();
    expect(device.saved.lastTab).toBe('stats');
    await bootstrapStore(false); // next launch
    expect(appStore.lastTab()).toBe('stats');
  });
  it('is Today for a value it does not know', async () => {
    for (const saved of ['new', 'editor', 'Stats', '']) {
      device.saved = { lastTab: saved };
      await bootstrapStore(false);
      expect(appStore.lastTab(), saved).toBe('index');
    }
  });
  it('is Today again after Delete all data', async () => {
    appStore.setLastTab('settings');
    await settle();
    await appStore.clearAll();
    expect(appStore.lastTab()).toBe('index');
    await bootstrapStore(false);
    expect(appStore.lastTab()).toBe('index');
  });
  it('stays through a backup restored with Replace', async () => {
    appStore.setLastTab('settings');
    await settle();
    await appStore.importSnapshot({ activities: [], logs: [], settings: {} }, 'replace');
    await bootstrapStore(false);
    expect(appStore.lastTab()).toBe('settings');
  });
  it('changes without telling the listeners, so a tab change reschedules no reminder', () => {
    const heard = vi.fn();
    const stop = appStore.subscribe(heard);
    appStore.setLastTab('month');
    appStore.setLastTab('stats');
    stop();
    expect(heard).not.toHaveBeenCalled();
    expect(appStore.lastTab()).toBe('stats');
  });
});

describe('bringing an activity back from the archive', () => {
  beforeEach(async () => {
    device.saved = {};
    await bootstrapStore(false);
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  const add = (id: string, archived = false) => appStore.upsertActivity({ ...newDraft(id, appStore.getState().today), name: id, archived });
  const archivedIds = () => appStore.getState().activities.filter((a) => a.archived).map((a) => a.id);

  it('is refused while 5 are active, and nothing changes', () => {
    ['a1', 'a2', 'a3', 'a4', 'a5'].forEach((id) => add(id));
    add('old', true);
    expect(appStore.setArchived('old', false)).toBe(false);
    expect(archivedIds()).toEqual(['old']);
    expect(appStore.activeCount()).toBe(5);
  });
  it('works below the limit', () => {
    ['a1', 'a2', 'a3', 'a4'].forEach((id) => add(id));
    add('old', true);
    expect(appStore.setArchived('old', false)).toBe(true);
    expect(archivedIds()).toEqual([]);
    expect(appStore.activeCount()).toBe(5);
  });
  it('never stops archiving', () => {
    ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'].forEach((id) => add(id));
    expect(appStore.setArchived('a6', true)).toBe(true);
    expect(appStore.activeCount()).toBe(5);
  });
});

describe('the day an activity is archived (TR-115)', () => {
  beforeEach(async () => {
    device.saved = {};
    await bootstrapStore(false);
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  const get = (id: string) => appStore.getState().activities.find((a) => a.id === id);

  it('is today when it is archived, and goes when it is brought back', () => {
    appStore.upsertActivity({ ...newDraft('run', '2026-10-01'), name: 'Run' });
    expect(appStore.setArchived('run', true)).toBe(true);
    expect(get('run')).toMatchObject({ archived: true, archivedOn: appStore.getState().today });
    expect(appStore.setArchived('run', false)).toBe(true);
    expect(get('run')).toMatchObject({ archived: false, archivedOn: null });
  });
  it('stays the day it was first archived when an archived activity is archived again', () => {
    appStore.upsertActivity({ ...newDraft('old', '2026-01-01'), name: 'Old', archived: true, archivedOn: '2026-02-01' });
    appStore.setArchived('old', true);
    expect(get('old')?.archivedOn).toBe('2026-02-01');
  });
});

describe('the log lookup the screens share (TR-78)', () => {
  beforeEach(async () => {
    device.saved = {};
    device.tags = ['en-US'];
    await bootstrapStore(false);
  });
  const lookup = () => logLookup(appStore.getState().logs);

  it('stays the same function until the logs change, so screens can memoise on it', () => {
    const before = lookup();
    appStore.setThemeMode('light');
    appStore.upsertActivity({ ...newDraft('water', appStore.getState().today), name: 'Water' });
    expect(lookup()).toBe(before);
    appStore.setLog('water', appStore.getState().today, 'done');
    expect(lookup()).not.toBe(before);
  });
  it('is a snapshot: a new log reaches the rules through the new lookup, never the old one', () => {
    const today = appStore.getState().today;
    const plants = { ...newDraft('plants', addDays(today, -10)), name: 'Plants', freq: { type: 'everyN' as const, n: 3, anchor: 'relative' as const } };
    appStore.upsertActivity(plants);
    const before = lookup();
    expect(isDue(plants, today, before)).toBe(true);
    expect(pendingSince(plants, today, before)).toBe(addDays(today, -10));
    appStore.setLog('plants', addDays(today, -1), 'done');
    expect(isDue(plants, today, lookup())).toBe(false);
    expect(pendingSince(plants, today, lookup())).toBeNull();
    // What the engine kept for the old lookup still matches the logs that lookup was made from.
    expect(before('plants', addDays(today, -1))).toBeNull();
    expect(isDue(plants, today, before)).toBe(true);
  });
});

describe("a day's note (TR-121)", () => {
  const day = '2026-10-05';
  const log = () => appStore.getState().logs[`run|${day}`];
  beforeEach(async () => {
    device.saved = {};
    device.tags = ['en-US'];
    await bootstrapStore(false);
    appStore.setLog('run', day, null);
    device.logWrites = [];
  });

  it('stays through done, the minimum and a skip, and goes when the day is emptied', () => {
    appStore.setLog('run', day, 'done', { value: 5, note: 'Knee felt fine' });
    appStore.setLog('run', day, 'min');
    expect(log()).toMatchObject({ state: 'min', note: 'Knee felt fine' });
    appStore.setLog('run', day, 'skip', { reason: 'sick' });
    expect(log()).toMatchObject({ state: 'skip', reason: 'sick', note: 'Knee felt fine' });
    appStore.setLog('run', day, null);
    expect(log()).toBeUndefined();
    appStore.setLog('run', day, 'done');
    expect(log().note).toBeUndefined();
  });
  it('is replaced by a new note and removed by `note: null`', () => {
    appStore.setLog('run', day, 'done', { note: 'Easy' });
    appStore.setLog('run', day, 'done', { note: 'Hard after all' });
    expect(log().note).toBe('Hard after all');
    appStore.setLog('run', day, 'done', { note: null });
    expect(log().note).toBeNull();
    appStore.setLog('run', day, 'min');
    expect(log().note ?? null).toBeNull();
  });
  it('reaches the database with each change of state, since a row is written whole', () => {
    appStore.setLog('run', day, 'done', { note: 'Knee felt fine' });
    appStore.setLog('run', day, 'min');
    appStore.setLog('run', day, null);
    expect(device.logWrites).toEqual([
      { date: day, state: 'done', extra: expect.objectContaining({ note: 'Knee felt fine' }) },
      { date: day, state: 'min', extra: expect.objectContaining({ state: 'min', note: 'Knee felt fine' }) },
      { date: day, state: null, extra: {} },
    ]);
  });
});

describe("a day's minutes or amount through a change of state (TR-44, TR-151)", () => {
  // Today and Month pass the value on themselves; a reminder's Done and Minimum pass nothing, and used to erase it.
  const day = '2026-10-05';
  const log = () => appStore.getState().logs[`run|${day}`];
  beforeEach(async () => {
    device.saved = {};
    device.tags = ['en-US'];
    await bootstrapStore(false);
    appStore.setLog('run', day, null);
    device.logWrites = [];
  });

  it('stays between done and the minimum when no value is named, down to the database', () => {
    appStore.setLog('run', day, 'min', { value: 10, note: 'Chapter 3' });
    appStore.setLog('run', day, 'done');
    expect(log()).toMatchObject({ state: 'done', value: 10, note: 'Chapter 3' });
    appStore.setLog('run', day, 'min');
    expect(log()).toMatchObject({ state: 'min', value: 10 });
    expect(device.logWrites.at(-1)).toEqual({ date: day, state: 'min', extra: expect.objectContaining({ value: 10, note: 'Chapter 3' }) });
  });
  it('is replaced by a value that is named and removed by `value: null`', () => {
    appStore.setLog('run', day, 'done', { value: 10 });
    appStore.setLog('run', day, 'min', { value: 4 });
    expect(log().value).toBe(4);
    appStore.setLog('run', day, 'done', { value: null });
    expect(log().value).toBeNull();
  });
  it('goes with a skip and with the day emptied', () => {
    appStore.setLog('run', day, 'done', { value: 10 });
    appStore.setLog('run', day, 'skip', { reason: 'sick' });
    expect(log().value).toBeUndefined();
    appStore.setLog('run', day, 'done');
    expect(log().value).toBeUndefined();
    appStore.setLog('run', day, 'min', { value: 10 });
    appStore.setLog('run', day, null);
    appStore.setLog('run', day, 'done');
    expect(log().value).toBeUndefined();
  });
});

describe('a tap on a Month cell (TR-44, TR-51)', () => {
  const day = '2026-10-05';
  const log = () => appStore.getState().logs[`run|${day}`];
  beforeEach(async () => {
    device.saved = {};
    await bootstrapStore(false);
    appStore.setLog('run', day, null);
  });

  it('cycles done → minimum → skipped → empty, keeping the value while the day is done or the minimum', () => {
    appStore.setLog('run', day, 'done', { value: 12, note: 'Hills' });
    expect(appStore.cycleLog('run', day)).toBe('min');
    expect(log()).toMatchObject({ state: 'min', value: 12, note: 'Hills' });
    expect(appStore.cycleLog('run', day)).toBe('skip');
    expect(log().value).toBeUndefined();
    expect(log().note).toBe('Hills');
    expect(appStore.cycleLog('run', day)).toBeNull();
    expect(log()).toBeUndefined();
    expect(appStore.cycleLog('run', day)).toBe('done');
    expect(log()).toEqual({ activityId: 'run', date: day, state: 'done' });
  });
  it('keeps a value of 0, which is not "no value"', () => {
    appStore.setLog('run', day, 'done', { value: 0 });
    appStore.cycleLog('run', day);
    expect(log()).toMatchObject({ state: 'min', value: 0 });
  });
});

describe('the first load, shared (TR-151)', () => {
  // A reminder's Done with the app closed can start the JavaScript before any screen, and opening the app then brings
  // the screens up in the same run: they get the load the task started rather than reading the database again.
  it('is read once for every caller, and tried again after a load that failed', async () => {
    device.loads = 0;
    device.failNextLoad = true;
    await expect(ensureStore(false)).rejects.toThrow('database locked');
    const [task, screens] = [ensureStore(false), ensureStore(false, 'android')];
    expect(screens).toBe(task);
    await screens;
    expect(appStore.getState().ready).toBe(true);
    await ensureStore(false);
    expect(device.loads).toBe(2);
  });
});
