import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAnalyticsOptedOut } from '../analytics';
import { addDays, isDue, pendingSince, type Activity, type Log } from '../engine';
import type { Persister } from '../data/persistence';
import { getLang } from '../i18n';
import { newDraft } from '../ui/editor/editorModel';
import { ITEM_ID } from '../family/links';
import type { DailyNote } from '../wellness/dailyNotes';
import { appStore, bootstrapStore, ensureStore, logLookup, newId } from './appStore';
import { isActive } from './limits';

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
  /** The activities the last import wrote in its one transaction, and the id of each activity written on its own. */
  importedActivities: undefined as Activity[] | undefined,
  activityWrites: [] as string[],
  /** The days' moods and hours of sleep in the database (TR-95), each one written on its own, and the last import's. */
  notes: [] as DailyNote[],
  noteWrites: [] as DailyNote[],
  importedNotes: undefined as DailyNote[] | undefined,
}));
/** Whether this is a QA build (src/qa.ts): a store build unless a test says so. */
const qa = vi.hoisted(() => ({ build: false }));

vi.mock('../i18n/device', () => ({ deviceLocaleTags: () => device.tags }));
vi.mock('../qa', () => ({
  get QA_BUILD() {
    return qa.build;
  },
}));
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
      return { activities: [], logs: [], settings: { ...device.saved }, dailyNotes: [...device.notes] };
    },
    saveActivity: async (a) => { device.activityWrites.push(a.id); },
    deleteActivity: async () => {},
    setLog: async (_id, date, state, extra) => { device.logWrites.push({ date, state, extra: extra as Record<string, unknown> | undefined }); },
    setDailyNote: async (note) => {
      device.noteWrites.push(note);
      device.notes = device.notes.filter((n) => n.date !== note.date);
      if (note.mood !== null || note.sleepHours !== null) device.notes.push(note);
    },
    setSetting: async (key, value) => { device.settingWrites.push(key); device.saved[key] = value; },
    saveRoutines: async () => {},
    clearAll: async () => { device.saved = {}; device.notes = []; },
    importAll: async ({ wipe, settings, activities, dailyNotes = [] }) => {
      if (device.failNextImport) {
        device.failNextImport = false;
        throw new Error('NOT NULL constraint failed: activities.icon');
      }
      device.imported = { ...settings };
      device.importedActivities = activities;
      device.importedNotes = dailyNotes;
      if (wipe) { device.saved = {}; device.notes = []; }
      Object.assign(device.saved, settings);
      device.notes = [...device.notes.filter((n) => !dailyNotes.some((d) => d.date === n.date)), ...dailyNotes];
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

describe('a backup import and the limit of 5 active activities (TR-161)', () => {
  // Every other path that makes an activity active applies the limit; an import skipped it, so a Merge of a backup
  // with 5 active activities into 5 left 10.
  const today = () => appStore.getState().today;
  const make = (id: string, extra: Partial<Activity> = {}): Activity => ({ ...newDraft(id, '2026-01-05'), name: id, ...extra });
  const file = (activities: Activity[], logs: Log[] = []) => ({ activities, logs, settings: {} });
  const get = (id: string) => appStore.getState().activities.find((a) => a.id === id);
  const activeIds = () => appStore.getState().activities.filter((a) => isActive(a, today())).map((a) => a.id);
  /** Each archived activity with the day it was archived. */
  const archivedOn = () => Object.fromEntries(appStore.getState().activities.filter((a) => a.archived).map((a) => [a.id, a.archivedOn ?? null]));
  /** The activities on the phone before the import. */
  const onPhone = (...activities: Activity[]) => {
    for (const a of activities) appStore.upsertActivity(a);
    device.activityWrites = [];
  };

  beforeEach(async () => {
    device.saved = {};
    device.tags = ['en-US'];
    qa.build = false;
    await bootstrapStore(false); // a phone with no activities
    device.importedActivities = undefined;
    device.activityWrites = [];
  });
  afterAll(() => { qa.build = false; });

  it('Replace: the first 5 active ones in the file stay active, the rest come in archived on the import day with their whole history', async () => {
    const order = ['g', 'c', 'a', 'f', 'b', 'e', 'd'];
    const logs: Log[] = [...order.map((id) => ({ activityId: id, date: '2026-01-10', state: 'done' as const })), { activityId: 'd', date: '2026-01-11', state: 'min', value: 10, note: 'Knee' }];
    const snap = file(order.map((id) => make(id)), logs);
    expect(appStore.archivedByImport(snap, 'replace')).toBe(2);
    expect(await appStore.importSnapshot(snap, 'replace')).toBe(2);
    expect(activeIds()).toEqual(['g', 'c', 'a', 'f', 'b']);
    expect(archivedOn()).toEqual({ e: today(), d: today() });
    expect(Object.values(appStore.getState().logs)).toEqual(logs); // nothing of their history is left out
    // The archived flags go in the import's one write (TR-66): no activity is written on its own.
    expect(device.importedActivities?.filter((a) => a.archived).map((a) => [a.id, a.archivedOn])).toEqual([['e', today()], ['d', today()]]);
    expect(device.activityWrites).toEqual([]);
  });
  it('Replace at the limit: 5 active ones all stay active', async () => {
    const snap = file(['a1', 'a2', 'a3', 'a4', 'a5'].map((id) => make(id)));
    expect(appStore.archivedByImport(snap, 'replace')).toBe(0);
    expect(await appStore.importSnapshot(snap, 'replace')).toBe(0);
    expect(activeIds()).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
    expect(archivedOn()).toEqual({});
  });
  it("Merge: what is active on the phone stays active, and the backup's active ones fill the places left, in the file's order", async () => {
    onPhone(make('h1'), make('h2'), make('h3'), make('h4', { archived: true, archivedOn: '2026-02-01' }));
    const snap = file(['b3', 'b1', 'b2', 'b4'].map((id) => make(id)));
    expect(appStore.archivedByImport(snap, 'merge')).toBe(2);
    expect(await appStore.importSnapshot(snap, 'merge')).toBe(2);
    expect(activeIds()).toEqual(['h1', 'h2', 'h3', 'b3', 'b1']);
    expect(archivedOn()).toEqual({ h4: '2026-02-01', b2: today(), b4: today() });
  });
  it('Merge at the limit: with 5 active on the phone, each active one of the backup comes in archived, and one it has archived or ended comes in as it is', async () => {
    onPhone(...['h1', 'h2', 'h3', 'h4', 'h5'].map((id) => make(id)));
    const old = make('old', { archived: true, archivedOn: '2026-02-01' });
    const ended = make('ended', { end: '2026-03-01' });
    const snap = file([make('b1'), old, ended]);
    expect(appStore.archivedByImport(snap, 'merge')).toBe(1);
    expect(await appStore.importSnapshot(snap, 'merge')).toBe(1);
    expect(activeIds()).toEqual(['h1', 'h2', 'h3', 'h4', 'h5']);
    expect(get('b1')).toMatchObject({ archived: true, archivedOn: today() });
    expect(get('old')).toEqual(old);
    expect(get('ended')).toEqual(ended);
  });
  it('Merge: one active on the phone and in the backup takes one place, as the backup has it', async () => {
    onPhone(...['h1', 'h2', 'h3', 'h4'].map((id) => make(id)));
    const snap = file([make('h1', { name: 'Walk' }), make('b1'), make('b2')]);
    expect(await appStore.importSnapshot(snap, 'merge')).toBe(1);
    expect(activeIds()).toEqual(['h1', 'h2', 'h3', 'h4', 'b1']);
    expect(get('h1')?.name).toBe('Walk');
    expect(archivedOn()).toEqual({ b2: today() });
  });
  it('Merge: one archived on the phone that the backup has active needs a place, like a new one, and with none keeps the day it was archived', async () => {
    // As archiving it again does (setArchived): the stats end its history on that day (TR-115). On the import day, Stats
    // listed it at 0 % in every month since, months it spent archived and that the backup knows nothing of.
    onPhone(...['h1', 'h2', 'h3', 'h4', 'h5'].map((id) => make(id)), make('old', { archived: true, archivedOn: '2026-03-01' }), make('older', { archived: true }));
    const snap = file([make('old'), make('older')]);
    expect(appStore.archivedByImport(snap, 'merge')).toBe(2);
    expect(await appStore.importSnapshot(snap, 'merge')).toBe(2);
    expect(get('old')).toMatchObject({ archived: true, archivedOn: '2026-03-01' });
    expect(get('older')).toMatchObject({ archived: true, archivedOn: null }); // archived before the app kept the day: still none
    expect(device.importedActivities?.filter((a) => a.archived).map((a) => [a.id, a.archivedOn])).toEqual([['old', '2026-03-01'], ['older', null]]);
    expect(activeIds()).toEqual(['h1', 'h2', 'h3', 'h4', 'h5']);
  });
  it('Replace: one archived on the phone that the file has active and the limit leaves no place for comes in on the import day, like the rest', async () => {
    // A Replace takes the phone's data away, the day it archived that activity with it.
    onPhone(make('old', { archived: true, archivedOn: '2026-03-01' }));
    const snap = file([...['b1', 'b2', 'b3', 'b4', 'b5'].map((id) => make(id)), make('old')]);
    expect(appStore.archivedByImport(snap, 'replace')).toBe(1);
    expect(await appStore.importSnapshot(snap, 'replace')).toBe(1);
    expect(get('old')).toMatchObject({ archived: true, archivedOn: today() });
    expect(activeIds()).toEqual(['b1', 'b2', 'b3', 'b4', 'b5']);
  });
  it('Merge into a phone already over the limit (an import of build 1.0.0) archives nothing there and brings nothing more in active', async () => {
    onPhone(...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((id) => make(id)));
    expect(await appStore.importSnapshot(file([make('b1')]), 'merge')).toBe(1);
    expect(activeIds()).toEqual(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
    expect(archivedOn()).toEqual({ b1: today() });
  });
  it('brings an activity the backup has archived in as it is, its day kept, even with places left', async () => {
    const old = make('old', { archived: true, archivedOn: '2026-02-01' });
    const older = make('older', { archived: true }); // archived before the app kept the day (TR-115)
    expect(await appStore.importSnapshot(file([old, older, make('a1')]), 'replace')).toBe(0);
    expect(get('old')).toEqual(old);
    expect(get('older')).toEqual(older);
    expect(activeIds()).toEqual(['a1']);
  });
  it("counts for the preview without changing anything, on the phone or on screen", () => {
    onPhone(...['h1', 'h2', 'h3', 'h4', 'h5'].map((id) => make(id)));
    const before = appStore.getState();
    expect(appStore.archivedByImport(file([make('b1'), make('b2')]), 'merge')).toBe(2);
    expect(appStore.archivedByImport(file([make('b1'), make('b2')]), 'replace')).toBe(0);
    expect(appStore.getState()).toBe(before);
    expect(device.importedActivities).toBeUndefined();
    expect(device.activityWrites).toEqual([]);
  });
  it('in a QA build keeps every activity of the backup active, so docs/performance.md can load 7 and 10', async () => {
    qa.build = true;
    const seven = file(['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'].map((id) => make(id)));
    expect(appStore.archivedByImport(seven, 'replace')).toBe(0);
    expect(await appStore.importSnapshot(seven, 'replace')).toBe(0);
    expect(activeIds()).toHaveLength(7);
    expect(await appStore.importSnapshot(file([make('b1'), make('b2'), make('b3')]), 'merge')).toBe(0);
    expect(activeIds()).toHaveLength(10);
    expect(archivedOn()).toEqual({});
  });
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

describe('the appearance choices of Settings (TR-98)', () => {
  beforeEach(async () => {
    device.saved = {};
    device.tags = ['en-US'];
    await bootstrapStore(false);
  });
  const chosen = { cellStyle: 'dots', todayLayout: 'blocks', accentMode: 'mono' } as const;
  const defaults = { cellStyle: 'filled', todayLayout: 'list', accentMode: 'activity' } as const;
  const choose = async () => {
    appStore.setCellStyle(chosen.cellStyle);
    appStore.setTodayLayout(chosen.todayLayout);
    appStore.setAccentMode(chosen.accentMode);
    await settle();
  };

  it('start as the app drew before they existed: filled cells, the list, a colour per activity', () => {
    expect(appStore.getState()).toMatchObject(defaults);
    expect(device.saved).not.toHaveProperty('cellStyle'); // nothing is saved until someone chooses
  });
  it('are saved as they change, each under its own key, and are there at the next launch', async () => {
    device.settingWrites = [];
    await choose();
    expect(appStore.getState()).toMatchObject(chosen);
    expect(device.settingWrites).toEqual(['cellStyle', 'todayLayout', 'accentMode']);
    expect(device.saved).toMatchObject(chosen);
    await bootstrapStore(false); // next launch
    expect(appStore.getState()).toMatchObject(chosen);
  });
  it('tell the screens, and change no activity, log or other setting', async () => {
    const walk = { ...newDraft('walk', appStore.getState().today), name: 'Walk' };
    appStore.upsertActivity(walk);
    await appStore.setLog('walk', appStore.getState().today, 'min', { value: 3, note: 'slow' });
    const before = appStore.getState();
    const heard = vi.fn();
    const stop = appStore.subscribe(heard);
    await choose();
    stop();
    expect(heard).toHaveBeenCalledTimes(3);
    const after = appStore.getState();
    expect(after).toMatchObject(chosen);
    /** Everything the store holds but the three choices. */
    const others = (s: object) => Object.fromEntries(Object.entries(s).filter(([key]) => !(key in chosen)));
    expect(others(after)).toEqual(others(before));
    expect(after.activities).toBe(before.activities); // the very same data, never rewritten
    expect(after.logs).toBe(before.logs);
  });
  it('start as the default for a saved value this build does not know', async () => {
    device.saved = { cellStyle: 'hexagons', todayLayout: 'blocks', accentMode: 'rainbow' };
    await bootstrapStore(false);
    expect(appStore.getState()).toMatchObject({ cellStyle: 'filled', todayLayout: 'blocks', accentMode: 'activity' });
  });
  it('go in a backup, as the theme does', async () => {
    expect(appStore.snapshot().settings).toMatchObject({ themeMode: 'dark', ...defaults }); // an install that never chose
    await choose();
    appStore.setThemeMode('light');
    expect(appStore.snapshot().settings).toMatchObject({ themeMode: 'light', ...chosen });
  });
  it("stay as this phone has them through a backup restored with Replace, whatever the backup holds, as the theme does", async () => {
    await choose();
    appStore.setThemeMode('light');
    await settle();
    device.imported = undefined;
    // A backup made with other choices: an import brings activities and logs, never settings.
    await appStore.importSnapshot({ activities: [], logs: [], settings: { themeMode: 'dark', cellStyle: 'outlined', todayLayout: 'list', accentMode: 'activity' } }, 'replace');
    expect(device.imported).toMatchObject({ themeMode: 'light', ...chosen }); // written back in the import's one write, after its wipe
    expect(appStore.getState()).toMatchObject({ themeMode: 'light', ...chosen });
    await bootstrapStore(false); // next launch
    expect(appStore.getState()).toMatchObject({ themeMode: 'light', ...chosen });
  });
  it('stay through a Merge, which writes no setting', async () => {
    await choose();
    await appStore.importSnapshot({ activities: [], logs: [], settings: { cellStyle: 'outlined' } }, 'merge');
    expect(device.imported).toEqual({});
    await bootstrapStore(false);
    expect(appStore.getState()).toMatchObject(chosen);
  });
  it('go with Delete all data as the theme goes: on screen until the app is closed, the defaults from the next launch', async () => {
    await choose();
    appStore.setThemeMode('light');
    await settle();
    await appStore.clearAll();
    // "Activities, logs and settings will be deleted": the settings table is emptied, the theme's row and these with it.
    for (const key of ['themeMode', 'cellStyle', 'todayLayout', 'accentMode']) expect(device.saved, key).not.toHaveProperty(key);
    expect(appStore.getState()).toMatchObject({ themeMode: 'light', ...chosen });
    await bootstrapStore(false); // next launch
    expect(appStore.getState()).toMatchObject({ themeMode: 'dark', ...defaults });
  });
});

describe('optional streaks in the settings (TR-97)', () => {
  beforeEach(async () => {
    device.saved = {};
    device.tags = ['en-US'];
    await bootstrapStore(false);
  });
  const streaks = () => ({ streaks: appStore.getState().streaks, streakGrace: appStore.getState().streakGrace });

  it('are off on a new install, with one grace day', () => {
    expect(streaks()).toEqual({ streaks: false, streakGrace: 1 });
  });
  it('stay as chosen once the app is closed and opened again', async () => {
    appStore.setStreaks(true);
    appStore.setStreakGrace(2);
    await settle();
    expect(device.saved).toMatchObject({ streaks: '1', streakGrace: '2' });
    await bootstrapStore(false); // next launch
    expect(streaks()).toEqual({ streaks: true, streakGrace: 2 });
    appStore.setStreakGrace(0);
    appStore.setStreaks(false);
    await settle();
    await bootstrapStore(false);
    expect(streaks()).toEqual({ streaks: false, streakGrace: 0 });
  });
  it('take 0, 1 or 2 grace days and nothing else, from the app or from the database', async () => {
    for (const days of [3, -1, 1.5, NaN]) appStore.setStreakGrace(days);
    expect(appStore.getState().streakGrace).toBe(1);
    for (const saved of ['3', '', 'two', '-1']) {
      device.saved = { streaks: '1', streakGrace: saved };
      await bootstrapStore(false);
      expect(streaks(), saved).toEqual({ streaks: true, streakGrace: 1 });
    }
  });
  it("are in a backup's settings, stay through a Replace in its one write, and go back to off with Delete all data", async () => {
    appStore.setStreaks(true);
    appStore.setStreakGrace(2);
    await settle();
    expect(appStore.snapshot().settings).toMatchObject({ streaks: '1', streakGrace: '2' });
    device.settingWrites = [];
    await appStore.importSnapshot({ activities: [], logs: [], settings: {} }, 'replace');
    expect(device.settingWrites).toEqual([]);
    expect(device.imported).toMatchObject({ streaks: '1', streakGrace: '2' });
    await bootstrapStore(false);
    expect(streaks()).toEqual({ streaks: true, streakGrace: 2 });
    // A backup made before streaks existed, or by another phone, changes nothing: its settings are not read.
    await appStore.importSnapshot({ activities: [], logs: [], settings: { streaks: '0', streakGrace: '0' } }, 'merge');
    expect(streaks()).toEqual({ streaks: true, streakGrace: 2 });
    await appStore.clearAll();
    expect(streaks()).toEqual({ streaks: false, streakGrace: 1 });
    await bootstrapStore(false);
    expect(streaks()).toEqual({ streaks: false, streakGrace: 1 });
  });
});

describe("the month's one share without Pro (TR-92)", () => {
  beforeEach(async () => {
    device.saved = {};
    device.tags = ['en-US'];
    await bootstrapStore(false);
  });
  const thisMonth = () => appStore.getState().today.slice(0, 7);

  it('keeps the month of the last share, once the app is closed and opened again', async () => {
    expect(appStore.lastShareMonth()).toBeNull();
    appStore.markShared();
    await settle();
    expect(appStore.lastShareMonth()).toBe(thisMonth());
    expect(device.saved.lastShareMonth).toBe(thisMonth());
    await bootstrapStore(false); // next launch
    expect(appStore.lastShareMonth()).toBe(thisMonth());
  });
  it('reads a value that is no month as no share', async () => {
    device.saved = { lastShareMonth: 'yesterday' };
    await bootstrapStore(false);
    expect(appStore.lastShareMonth()).toBeNull();
  });
  it('writes it once a month, and tells no listener, so a share reschedules no reminder', async () => {
    const heard = vi.fn();
    const stop = appStore.subscribe(heard);
    device.settingWrites = [];
    appStore.markShared();
    appStore.markShared();
    await settle();
    stop();
    expect(device.settingWrites).toEqual(['lastShareMonth']);
    expect(heard).not.toHaveBeenCalled();
  });
  it('stays through a backup restored with Replace, in the import\'s one write, and through Delete all data', async () => {
    appStore.markShared();
    await settle();
    device.settingWrites = [];
    await appStore.importSnapshot({ activities: [], logs: [], settings: {} }, 'replace');
    expect(device.settingWrites).toEqual([]);
    expect(device.imported).toMatchObject({ lastShareMonth: thisMonth() });
    await appStore.clearAll();
    expect(device.saved.lastShareMonth).toBe(thisMonth());
    await bootstrapStore(false);
    expect(appStore.lastShareMonth()).toBe(thisMonth());
  });
  it('writes no month where none was shared', async () => {
    await appStore.importSnapshot({ activities: [], logs: [], settings: {} }, 'replace');
    expect(device.imported).not.toHaveProperty('lastShareMonth');
    await appStore.clearAll();
    expect(device.saved).not.toHaveProperty('lastShareMonth');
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

describe('several activities created at once, as a template creates them (TR-93)', () => {
  beforeEach(async () => {
    device.saved = {};
    await bootstrapStore(false);
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    device.importedActivities = undefined;
    device.imported = undefined;
    device.activityWrites = [];
  });
  const make = (id: string, extra: Partial<Activity> = {}): Activity => ({ ...newDraft(id, appStore.getState().today), name: id, ...extra });
  const ids = () => appStore.getState().activities.map((a) => a.id);

  it('come in together: one change on screen, and one write that takes them all or none, in their order', async () => {
    appStore.upsertActivity(make('here'));
    device.activityWrites = [];
    let changes = 0;
    const stop = appStore.subscribe(() => { changes += 1; });
    expect(appStore.createActivities([make('water'), make('stretch'), make('read')])).toBe(true);
    stop();
    expect(changes).toBe(1); // so the reminders are planned once
    expect(ids()).toEqual(['here', 'water', 'stretch', 'read']);
    await settle();
    expect(device.importedActivities?.map((a) => a.id)).toEqual(['water', 'stretch', 'read']);
    expect(device.imported).toEqual({}); // no setting written, and nothing wiped
    expect(device.activityWrites).toEqual([]); // not one write each, which could leave a template half saved
  });
  it('are all refused when the limit of 5 active ones has no place for every one, and nothing changes', async () => {
    ['a1', 'a2', 'a3'].forEach((id) => appStore.upsertActivity(make(id)));
    const before = appStore.getState();
    expect(appStore.createActivities([make('water'), make('stretch'), make('read')])).toBe(false);
    expect(appStore.getState()).toBe(before);
    await settle();
    expect(device.importedActivities).toBeUndefined();
    expect(appStore.createActivities([make('water'), make('stretch')])).toBe(true); // two places, two activities
    expect(appStore.activeCount()).toBe(5);
    expect(appStore.createActivities([make('read')])).toBe(false);
    expect(appStore.activeCount()).toBe(5);
  });
  it('count only the active ones against the limit: one that has ended already takes no place', () => {
    ['a1', 'a2', 'a3', 'a4'].forEach((id) => appStore.upsertActivity(make(id)));
    const today = appStore.getState().today;
    expect(appStore.createActivities([make('ended', { start: addDays(today, -9), end: addDays(today, -1) }), make('water')])).toBe(true);
    expect(appStore.activeCount()).toBe(5);
    expect(ids()).toContain('ended');
  });
  it('create nothing from an empty list', async () => {
    const before = appStore.getState();
    expect(appStore.createActivities([])).toBe(false);
    expect(appStore.getState()).toBe(before);
    await settle();
    expect(device.importedActivities).toBeUndefined();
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

describe('mood and sleep (TR-95)', () => {
  // Optional, behind Settings' switch, off by default. A day keeps a mood (one of five faces), hours of sleep, or
  // both; neither is an activity's log, so nothing that is due, done or counted reads them.
  const today = () => appStore.getState().today;
  const notes = () => appStore.getState().dailyNotes;
  const day = '2026-10-05';
  beforeEach(async () => {
    device.saved = {};
    device.notes = [];
    device.tags = ['en-US'];
    await bootstrapStore(false);
    device.noteWrites = [];
    device.importedNotes = undefined;
  });
  afterAll(() => { device.notes = []; });

  it('is off until Settings turns it on, and stays as it was left at the next launch', async () => {
    expect(appStore.getState().wellness).toBe(false);
    appStore.setWellness(true);
    await settle();
    expect(device.saved.wellness).toBe('1');
    await bootstrapStore(false); // next launch
    expect(appStore.getState().wellness).toBe(true);
    appStore.setWellness(false);
    await settle();
    await bootstrapStore(false);
    expect(appStore.getState().wellness).toBe(false);
  });
  it('logs a mood and the hours of sleep one at a time, each kept with the other, down to the database', async () => {
    await appStore.setDailyNote(day, { mood: 4 });
    expect(notes()[day]).toEqual({ date: day, mood: 4, sleepHours: null });
    await appStore.setDailyNote(day, { sleepHours: 7.5 });
    expect(notes()[day]).toEqual({ date: day, mood: 4, sleepHours: 7.5 });
    await appStore.setDailyNote(day, { mood: 2 });
    expect(notes()[day]).toEqual({ date: day, mood: 2, sleepHours: 7.5 });
    // The row is written whole each time.
    expect(device.noteWrites).toEqual([{ date: day, mood: 4, sleepHours: null }, { date: day, mood: 4, sleepHours: 7.5 }, { date: day, mood: 2, sleepHours: 7.5 }]);
    await bootstrapStore(false); // next launch
    expect(notes()).toEqual({ [day]: { date: day, mood: 2, sleepHours: 7.5 } });
  });
  it('clears one and keeps the other, and a day left with neither has no note at all', async () => {
    await appStore.setDailyNote(day, { mood: 5, sleepHours: 8 });
    await appStore.setDailyNote(day, { mood: null });
    expect(notes()[day]).toEqual({ date: day, mood: null, sleepHours: 8 });
    await appStore.setDailyNote(day, { sleepHours: null });
    expect(notes()).toEqual({});
    expect(device.noteWrites.at(-1)).toEqual({ date: day, mood: null, sleepHours: null }); // the database removes the day
    expect(device.notes).toEqual([]);
    const before = appStore.getState();
    await appStore.setDailyNote(day, { mood: null }); // nothing there to clear
    expect(appStore.getState()).toBe(before);
  });
  it('logs today and the days before it, never a day to come', async () => {
    await appStore.setDailyNote(today(), { mood: 3 });
    await appStore.setDailyNote(addDays(today(), 1), { mood: 3, sleepHours: 8 });
    expect(Object.keys(notes())).toEqual([today()]);
    expect(device.noteWrites).toHaveLength(1);
  });
  it('never touches the logs: the lookup the rules read stays the same, and so does what is active', async () => {
    appStore.upsertActivity({ ...newDraft('walk', today()), name: 'Walk' });
    await appStore.setLog('walk', today(), 'done');
    const [logs, lookup, activities] = [appStore.getState().logs, logLookup(appStore.getState().logs), appStore.getState().activities];
    await appStore.setDailyNote(today(), { mood: 1, sleepHours: 4 });
    expect(appStore.getState().logs).toBe(logs);
    expect(logLookup(appStore.getState().logs)).toBe(lookup);
    expect(appStore.getState().activities).toBe(activities);
    expect(appStore.activeCount()).toBe(1);
    appStore.deleteActivity('walk');
  });
  it('stays stored while the switch is off', async () => {
    appStore.setWellness(true);
    await appStore.setDailyNote(day, { mood: 4 });
    appStore.setWellness(false);
    expect(notes()[day]).toEqual({ date: day, mood: 4, sleepHours: null });
    await settle();
    await bootstrapStore(false);
    expect(notes()[day]).toEqual({ date: day, mood: 4, sleepHours: null });
  });
  it('goes with Delete all data, and the switch is off again, on screen and at the next launch', async () => {
    appStore.setWellness(true);
    await appStore.setDailyNote(day, { mood: 4, sleepHours: 6.5 });
    await appStore.clearAll();
    expect(notes()).toEqual({});
    expect(appStore.getState().wellness).toBe(false);
    await bootstrapStore(false);
    expect(notes()).toEqual({});
    expect(appStore.getState().wellness).toBe(false);
  });

  describe('in a backup', () => {
    const file = (dailyNotes?: DailyNote[]) => ({ activities: [], logs: [], settings: {}, ...(dailyNotes ? { dailyNotes } : {}) });
    const onPhone = async () => {
      await appStore.setDailyNote('2026-10-01', { mood: 2, sleepHours: 6 });
      await appStore.setDailyNote('2026-10-02', { mood: 5 });
      device.noteWrites = [];
    };

    it('is saved with the rest', async () => {
      await onPhone();
      expect(appStore.snapshot().dailyNotes).toEqual([{ date: '2026-10-01', mood: 2, sleepHours: 6 }, { date: '2026-10-02', mood: 5, sleepHours: null }]);
    });
    it("Replace: the backup's days take the place of the phone's, in the import's one write, and the switch stays as it was", async () => {
      appStore.setWellness(true);
      await onPhone();
      await appStore.importSnapshot(file([{ date: '2026-10-02', mood: null, sleepHours: 9 }, { date: '2026-10-03', mood: 1, sleepHours: null }]), 'replace');
      expect(notes()).toEqual({ '2026-10-02': { date: '2026-10-02', mood: null, sleepHours: 9 }, '2026-10-03': { date: '2026-10-03', mood: 1, sleepHours: null } });
      expect(device.importedNotes).toEqual(Object.values(notes()));
      expect(device.noteWrites).toEqual([]); // no day written outside the import's transaction
      expect(device.imported).toMatchObject({ wellness: '1' });
      await bootstrapStore(false); // next launch
      expect(appStore.getState().wellness).toBe(true);
      expect(Object.keys(notes())).toEqual(['2026-10-02', '2026-10-03']);
    });
    it('Merge: a value the backup has wins, one only the phone has stays, and the other days are left alone', async () => {
      await onPhone();
      await appStore.importSnapshot(file([{ date: '2026-10-01', mood: 4, sleepHours: null }, { date: '2026-10-02', mood: null, sleepHours: 7 }, { date: '2026-10-03', mood: 3, sleepHours: 8 }]), 'merge');
      expect(notes()).toEqual({
        '2026-10-01': { date: '2026-10-01', mood: 4, sleepHours: 6 },
        '2026-10-02': { date: '2026-10-02', mood: 5, sleepHours: 7 },
        '2026-10-03': { date: '2026-10-03', mood: 3, sleepHours: 8 },
      });
      // Each day the backup touched is written whole, as merged.
      expect(device.importedNotes).toEqual(Object.values(notes()));
      expect(device.noteWrites).toEqual([]);
    });
    it('a backup made before mood and sleep still imports: a Merge leaves the days on the phone, a Replace takes them with the rest', async () => {
      await onPhone();
      const before = notes();
      await appStore.importSnapshot(file(), 'merge');
      expect(notes()).toEqual(before);
      expect(device.importedNotes).toEqual([]);
      await appStore.importSnapshot(file(), 'replace');
      expect(notes()).toEqual({});
      await bootstrapStore(false);
      expect(notes()).toEqual({});
    });
    it('an import the database refuses leaves the days as they were', async () => {
      await onPhone();
      const before = appStore.getState();
      device.failNextImport = true;
      await expect(appStore.importSnapshot(file([{ date: '2026-10-09', mood: 1, sleepHours: 4 }]), 'replace')).rejects.toThrow(/constraint/);
      expect(appStore.getState()).toBe(before);
      expect(device.notes.map((n) => n.date)).toEqual(['2026-10-01', '2026-10-02']);
    });
  });
});

describe('activity ids (docs/trace-family-v1.md §2)', () => {
  it('always travel in a family link: newId() matches the contract’s item id pattern, so the way back is never held', () => {
    for (let i = 0; i < 200; i++) expect(newId()).toMatch(ITEM_ID);
  });
});
