/**
 * Routines in the store (TR-94), over the persister the phone runs, on Node's own SQLite (node:sqlite) in memory:
 * each change is written through, and a second `bootstrapStore()` is the next launch, which reads the same database.
 * Creating, renaming, reordering and deleting; what deleting or archiving an activity does to a routine; Delete all
 * data; a backup's export and import. Where Node has no SQLite, skipped.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseBackup, toBackup } from '../data/backup';
import type { Param, Row, SqlDriver } from '../data/driver';
import type { Activity } from '../engine';
import { todayEntries, type Routine } from '../routines/routineModel';
import { appStore, bootstrapStore, logLookup } from './appStore';

(globalThis as Record<string, unknown>).__DEV__ = false;

const sqlite = await import('node:sqlite').catch(() => null);

/** The phone's database, which outlives a launch. */
const phone = vi.hoisted(() => ({ driver: null as unknown as SqlDriver }));
/** Whether this is a QA build (src/qa.ts): a store build unless a test says so. */
const qa = vi.hoisted(() => ({ build: false }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('../data/sqliteDriver', () => ({ ExpoSqliteDriver: { open: async () => phone.driver } }));
vi.mock('../i18n/device', () => ({ deviceLocaleTags: () => ['en-US'] }));
vi.mock('../qa', () => ({
  get QA_BUILD() {
    return qa.build;
  },
}));

function newPhone(): void {
  const db = new sqlite!.DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const bind = (params: Param[]) => params.map((p) => p ?? null);
  phone.driver = {
    async run(sql: string, params: Param[] = []) { db.prepare(sql).run(...bind(params)); },
    async all<T extends Row = Row>(sql: string, params: Param[] = []) { return db.prepare(sql).all(...bind(params)) as T[]; },
    async exec(sql: string) { db.exec(sql); },
  };
}
/** The next launch: the store reads the database again. */
const launch = () => bootstrapStore(false, 'android');
/** Let the store's write-through (fire-and-forget) reach the database. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const routines = () => appStore.getState().routines;
const names = () => routines().map((r) => r.name);
/** What the database holds, read by a new launch. */
async function afterRelaunch(): Promise<readonly Routine[]> {
  await settle();
  await launch();
  return routines();
}

const make = (id: string, more: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'star', color: 'sky', record: 'check', unit: null, minimal: null, start: '2026-10-01', end: null, reminder: null, archived: false, archivedOn: null, freq: { type: 'daily' }, ...more });
const morning: Routine = { id: 'r1', name: 'Morning', activityIds: ['water', 'stretch', 'read'], stepMinutes: { stretch: 5, read: 20 } };
const evening: Routine = { id: 'r2', name: 'Evening', activityIds: ['read'], stepMinutes: {} };

describe.skipIf(!sqlite)('routines in the store (TR-94)', () => {
  beforeEach(async () => {
    qa.build = false;
    newPhone();
    await launch();
    for (const id of ['water', 'stretch', 'read']) appStore.upsertActivity(make(id));
  });

  it('starts with none, on a new install and on the next launch', async () => {
    expect(routines()).toEqual([]);
    expect(await afterRelaunch()).toEqual([]);
  });
  it('keeps a new routine, last in the list, through the next launch', async () => {
    expect(appStore.upsertRoutine(morning)).toBe(true);
    expect(appStore.upsertRoutine(evening)).toBe(true);
    expect(routines()).toEqual([morning, evening]);
    expect(await afterRelaunch()).toEqual([morning, evening]);
  });
  it('renames one, reorders its steps and changes a timer, in its place in the list', async () => {
    appStore.upsertRoutine(morning);
    appStore.upsertRoutine(evening);
    const changed = { ...morning, name: 'Early', activityIds: ['read', 'water', 'stretch'], stepMinutes: { stretch: 5, water: 2 } };
    appStore.upsertRoutine(changed);
    expect(routines()).toEqual([changed, evening]);
    expect(await afterRelaunch()).toEqual([changed, evening]);
  });
  it('saves a routine as the app can keep it: its name trimmed, each step an activity that exists, once', async () => {
    expect(appStore.upsertRoutine({ id: 'r', name: '  Noon ', activityIds: ['read', 'ghost', 'read', 'water'], stepMinutes: { ghost: 3, water: 1.2 } })).toBe(true);
    const kept = { id: 'r', name: 'Noon', activityIds: ['read', 'water'], stepMinutes: { water: 1 } };
    expect(routines()).toEqual([kept]);
    expect(await afterRelaunch()).toEqual([kept]);
  });
  it('saves nothing for a routine with no name or no step', async () => {
    appStore.upsertRoutine(morning);
    expect(appStore.upsertRoutine({ ...evening, name: '  ' })).toBe(false);
    expect(appStore.upsertRoutine({ ...evening, activityIds: [] })).toBe(false);
    expect(appStore.upsertRoutine({ ...morning, activityIds: ['ghost'] })).toBe(false); // and the one there stays as it was
    expect(routines()).toEqual([morning]);
    expect(await afterRelaunch()).toEqual([morning]);
  });
  it('moves a routine earlier or later in the list', async () => {
    for (const r of [morning, evening, { id: 'r3', name: 'Night', activityIds: ['water'] }]) appStore.upsertRoutine(r);
    appStore.moveRoutine(2, 0);
    expect(names()).toEqual(['Night', 'Morning', 'Evening']);
    const list = routines();
    appStore.moveRoutine(1, 1); // nowhere: the same list, and no listener told
    expect(routines()).toBe(list);
    expect((await afterRelaunch()).map((r) => r.name)).toEqual(['Night', 'Morning', 'Evening']);
  });
  it('deletes a routine and leaves its activities and their history', async () => {
    appStore.upsertRoutine(morning);
    appStore.upsertRoutine(evening);
    void appStore.setLog('read', '2026-10-05', 'done', { value: 12 });
    appStore.deleteRoutine('r1');
    expect(names()).toEqual(['Evening']);
    expect(await afterRelaunch()).toEqual([evening]);
    expect(appStore.getState().activities.map((a) => a.id)).toEqual(['water', 'stretch', 'read']);
    expect(Object.values(appStore.getState().logs)).toMatchObject([{ activityId: 'read', date: '2026-10-05', state: 'done', value: 12 }]);
  });

  it('takes a deleted activity out of every routine, and deletes a routine left with no step', async () => {
    appStore.upsertRoutine(morning);
    appStore.upsertRoutine(evening);
    appStore.deleteActivity('read');
    const left = [{ ...morning, activityIds: ['water', 'stretch'], stepMinutes: { stretch: 5 } }];
    expect(routines()).toEqual(left);
    expect(await afterRelaunch()).toEqual(left); // the database did the same
  });
  it('keeps an archived activity in its routine, passed over while it is archived', async () => {
    appStore.upsertRoutine(morning);
    const entry = () => {
      const s = appStore.getState();
      return todayEntries(s.routines, s.activities, s.today, logLookup(s.logs)).map((e) => [e.routine.name, e.steps, e.minutes]);
    };
    expect(entry()).toEqual([['Morning', 3, 25]]);
    expect(appStore.setArchived('stretch', true)).toBe(true);
    expect(routines()).toEqual([morning]);
    expect(entry()).toEqual([['Morning', 2, 20]]);
    expect(await afterRelaunch()).toEqual([morning]);
    expect(appStore.setArchived('stretch', false)).toBe(true);
    expect(entry()).toEqual([['Morning', 3, 25]]);
  });
  it('has none after Delete all data, now and on the next launch', async () => {
    appStore.upsertRoutine(morning);
    await settle();
    await appStore.clearAll();
    expect(routines()).toEqual([]);
    expect(await afterRelaunch()).toEqual([]);
  });

  describe('in a backup', () => {
    /** The backup the app would save now, as its import reads it. */
    const backupNow = () => {
      const snap = appStore.snapshot();
      const parsed = parseBackup(toBackup(snap.activities, snap.logs, snap.settings, snap.dailyNotes, snap.routines));
      if (!parsed.ok) throw new Error(parsed.error);
      return parsed.backup;
    };
    it('are exported, and a Replace on another phone brings them back', async () => {
      appStore.upsertRoutine(morning);
      appStore.upsertRoutine(evening);
      const backup = backupNow();
      expect(backup.routines).toEqual([morning, evening]);
      newPhone(); // another phone, with a routine of its own
      await launch();
      appStore.upsertActivity(make('walk'));
      appStore.upsertRoutine({ id: 'w', name: 'Walks', activityIds: ['walk'] });
      await settle();
      await appStore.importSnapshot(backup, 'replace');
      expect(routines()).toEqual([morning, evening]);
      expect(await afterRelaunch()).toEqual([morning, evening]);
    });
    it("come in next to the phone's on a Merge, one with the id of a routine here taking its place", async () => {
      appStore.upsertRoutine(morning);
      appStore.upsertRoutine(evening);
      const backup = backupNow();
      appStore.upsertRoutine({ ...morning, name: 'Morning, changed since', activityIds: ['water'] });
      appStore.upsertRoutine({ id: 'mine', name: 'Only here', activityIds: ['stretch'] });
      appStore.deleteRoutine('r2');
      await settle();
      await appStore.importSnapshot(backup, 'merge');
      expect(names()).toEqual(['Morning', 'Only here', 'Evening']);
      expect((await afterRelaunch()).map((r) => r.name)).toEqual(['Morning', 'Only here', 'Evening']);
    });
    it('a backup made before routines brings none: a Merge leaves the phone its own, a Replace none', async () => {
      appStore.upsertRoutine(morning);
      await settle();
      const old = { activities: [make('walk')], logs: [], settings: {} };
      await appStore.importSnapshot(old, 'merge');
      expect(routines()).toEqual([morning]);
      expect(await afterRelaunch()).toEqual([morning]);
      await appStore.importSnapshot(old, 'replace');
      expect(routines()).toEqual([]);
      expect(await afterRelaunch()).toEqual([]);
    });
    it('lose a step of an activity the import does not bring', async () => {
      const snap = { activities: [make('walk')], logs: [], settings: {}, routines: [{ id: 'x', name: 'Mixed', activityIds: ['walk', 'water', 'ghost'], stepMinutes: { ghost: 4, walk: 30 } }] };
      await appStore.importSnapshot(snap, 'merge'); // the phone has water
      expect(routines()).toEqual([{ id: 'x', name: 'Mixed', activityIds: ['walk', 'water'], stepMinutes: { walk: 30 } }]);
      await appStore.importSnapshot(snap, 'replace'); // now it has not
      expect(routines()).toEqual([{ id: 'x', name: 'Mixed', activityIds: ['walk'], stepMinutes: { walk: 30 } }]);
      expect(await afterRelaunch()).toEqual([{ id: 'x', name: 'Mixed', activityIds: ['walk'], stepMinutes: { walk: 30 } }]);
    });
    it('keep an activity the limit of 5 brought in archived in its routine (TR-161)', async () => {
      const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => make(id));
      const snap = { activities: six, logs: [], settings: {}, routines: [{ id: 'all', name: 'All six', activityIds: six.map((a) => a.id) }] };
      expect(await appStore.importSnapshot(snap, 'replace')).toBe(1);
      expect(routines()[0].activityIds).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
      expect(appStore.getState().activities.find((a) => a.id === 'f')).toMatchObject({ archived: true });
      const s = appStore.getState();
      expect(todayEntries(s.routines, s.activities, s.today, logLookup(s.logs))[0].steps).toBe(5);
    });
    it('are as they were, on screen and in the database, when the import is refused', async () => {
      appStore.upsertRoutine(morning);
      await settle();
      const noIcon = { ...make('noIcon'), icon: undefined } as unknown as Activity;
      for (const mode of ['replace', 'merge'] as const) {
        await expect(appStore.importSnapshot({ activities: [make('walk'), noIcon], logs: [], settings: {}, routines: [{ id: 'w', name: 'Walks', activityIds: ['walk'] }] }, mode)).rejects.toThrow(/NOT NULL/);
        expect(routines(), mode).toEqual([morning]);
      }
      expect(await afterRelaunch()).toEqual([morning]);
    });
  });

  // Last: the seed pins the store's day until the app is relaunched, which this file's launches are not.
  it("has none after a QA build's seed, which replaces everything", async () => {
    qa.build = true;
    appStore.upsertRoutine(morning);
    await settle();
    await appStore.seedForQa({ today: '2026-08-26', lang: 'en', data: 'sample', pro: false });
    expect(routines()).toEqual([]);
    expect(await afterRelaunch()).toEqual([]);
  });
});
