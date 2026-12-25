/**
 * Routines where they are kept (TR-94): the migration that adds them and the repository, on Node's own SQLite
 * (node:sqlite), in memory, with foreign keys on as the app opens it; the persister the phone runs and the one of
 * the web; a backup's import, written in its one transaction; and the JSON backup, with routines and without.
 * Where Node has no SQLite, the SQLite parts are skipped.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Activity } from '../engine/types';
import type { Routine } from '../routines/routineModel';
import { saveActivityAsBefore, saveLogAsBefore } from '../test/oldDatabase';
import { parseBackup, toBackup, BACKUP_VERSION } from './backup';
import { migrate, type Param, type Row, type SqlDriver } from './driver';
import { createMemoryPersister, createSqlitePersister, type Persister } from './persistence';
import { ActivityRepository, LogRepository, RoutineRepository, saveRoutines, SettingsRepository, writeImport } from './repositories';
import { MIGRATIONS, ROUTINES_SCHEMA_VERSION, SCHEMA_VERSION } from './schema';

const sqlite = await import('node:sqlite').catch(() => null);

/** The database `ExpoSqliteDriver.open()` hands the SQLite persister. */
const phone = vi.hoisted(() => ({ driver: null as unknown as SqlDriver }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('./sqliteDriver', () => ({ ExpoSqliteDriver: { open: async () => phone.driver } }));

/** A new database in memory. A value left out is bound as NULL, as expo-sqlite binds it on the phone. */
function open(): SqlDriver {
  const db = new sqlite!.DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const bind = (params: Param[]) => params.map((p) => p ?? null);
  return {
    async run(sql: string, params: Param[] = []) { db.prepare(sql).run(...bind(params)); },
    async all<T extends Row = Row>(sql: string, params: Param[] = []) { return db.prepare(sql).all(...bind(params)) as T[]; },
    async exec(sql: string) { db.exec(sql); },
  };
}
const version = async (db: SqlDriver) => (await db.all<{ version: number }>('SELECT version FROM schema_version'))[0]?.version;
const tables = async (db: SqlDriver) => (await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")).map((t) => t.name);

const make = (id: string): Activity => ({ id, name: id, icon: 'star', color: 'sky', record: 'check', unit: null, minimal: null, start: '2026-10-01', end: null, reminder: null, archived: false, archivedOn: null, freq: { type: 'daily' } });
const morning: Routine = { id: 'r1', name: 'Morning', activityIds: ['water', 'stretch', 'read'], stepMinutes: { stretch: 5, read: 20 } };
const evening: Routine = { id: 'r2', name: 'Evening', activityIds: ['read'], stepMinutes: {} };
const short: Routine = { id: 'r3', name: 'Short', activityIds: ['stretch', 'water'], stepMinutes: { water: 1 } };

/** The migrations before the one that adds routines: the database of the version before. */
const BEFORE = MIGRATIONS.filter((m) => m.version < ROUTINES_SCHEMA_VERSION);
const ADDS = MIGRATIONS.find((m) => m.version === ROUTINES_SCHEMA_VERSION)!;

/** A database as the version before routines left it, with an activity and a log. */
async function databaseBefore(): Promise<SqlDriver> {
  const db = open();
  await migrate(db, BEFORE);
  await saveActivityAsBefore(db, make('water'));
  await saveLogAsBefore(db, { activityId: 'water', date: '2026-10-02', state: 'done', note: 'cold' });
  return db;
}
/** A phone's database at the current version, with three activities. */
async function phoneDatabase(): Promise<SqlDriver> {
  const db = open();
  await migrate(db);
  for (const id of ['water', 'stretch', 'read']) await new ActivityRepository(db).save(make(id));
  return db;
}

describe('the schema versions', () => {
  it('are numbered 1, 2, 3… in the order they run, with no gap and no repeat', () => {
    // Version 1.1 gains more than one migration, each built on its own branch: two that took the same number, or one
    // run before a lower one, would leave a phone's database half migrated.
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, i) => i + 1));
    expect(SCHEMA_VERSION).toBe(MIGRATIONS.length);
    expect(MIGRATIONS.map((m) => m.version)).toContain(ROUTINES_SCHEMA_VERSION);
  });
});

describe.skipIf(!sqlite)('the migration that adds routines (TR-94)', () => {
  it('gives a new database the routines and their steps, at the current version', async () => {
    const db = open();
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    expect(await version(db)).toBe(SCHEMA_VERSION);
    expect(await tables(db)).toEqual(expect.arrayContaining(['routines', 'routine_steps']));
    expect(await new RoutineRepository(db).list()).toEqual([]);
  });
  it('brings the database of the version before up, keeping what it had, and does it once', async () => {
    const db = await databaseBefore();
    expect(await version(db)).toBe(ROUTINES_SCHEMA_VERSION - 1);
    expect(await tables(db)).not.toContain('routines');
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    expect((await new ActivityRepository(db).list()).map((a) => a.id)).toEqual(['water']);
    expect(await new LogRepository(db).range('0000-01-01', '9999-12-31')).toMatchObject([{ activityId: 'water', date: '2026-10-02', state: 'done', note: 'cold' }]);
    await saveRoutines(db, [{ id: 'r', name: 'Water', activityIds: ['water'] }]);
    expect(await migrate(db)).toBe(SCHEMA_VERSION); // the next launch changes nothing
    expect((await new RoutineRepository(db).list()).map((r) => r.name)).toEqual(['Water']);
  });
  it('leaves the database as it was when it fails halfway, so the next launch can run it again', async () => {
    const db = await databaseBefore();
    const broken = [...BEFORE, { version: ROUTINES_SCHEMA_VERSION, statements: [ADDS.statements[0], 'NOT SQL'] }];
    await expect(migrate(db, broken)).rejects.toThrow();
    expect(await version(db)).toBe(ROUTINES_SCHEMA_VERSION - 1);
    expect(await tables(db)).not.toContain('routines');
    // Read from the table itself: the repository reads a database that has run every migration (the family links'
    // table too, TR-166), which this one has not yet.
    expect((await db.all<{ id: string }>('SELECT id FROM activities')).map((a) => a.id)).toEqual(['water']);
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    expect(await tables(db)).toEqual(expect.arrayContaining(['routines', 'routine_steps']));
  });
});

describe.skipIf(!sqlite)('routines in SQLite (TR-94)', () => {
  it('reads back what was written: each routine in its place, its steps in order, a timer where a step has one', async () => {
    const db = await phoneDatabase();
    await saveRoutines(db, [morning, evening, short]);
    expect(await new RoutineRepository(db).list()).toEqual([morning, evening, short]);
  });
  it('writes the list as a whole: a rename, a new order, a step taken out and a routine deleted', async () => {
    const db = await phoneDatabase();
    await saveRoutines(db, [morning, evening, short]);
    const renamed = { ...morning, name: 'Early', activityIds: ['read', 'water'], stepMinutes: { water: 2 } };
    await saveRoutines(db, [short, renamed]);
    expect(await new RoutineRepository(db).list()).toEqual([short, renamed]);
  });
  it('keeps the routines there were when the list is refused halfway', async () => {
    const db = await phoneDatabase();
    await saveRoutines(db, [morning]);
    // A step of an activity that does not exist, and minutes that are none.
    await expect(saveRoutines(db, [evening, { id: 'bad', name: 'Bad', activityIds: ['ghost'] }])).rejects.toThrow(/FOREIGN KEY/);
    await expect(saveRoutines(db, [evening, { ...short, stepMinutes: { water: 0 } }])).rejects.toThrow(/CHECK/);
    expect(await new RoutineRepository(db).list()).toEqual([morning]);
    await saveRoutines(db, [evening]); // no transaction was left open
    expect(await new RoutineRepository(db).list()).toEqual([evening]);
  });
  it('takes a deleted activity out of every routine, and deletes a routine left with no step', async () => {
    const db = await phoneDatabase();
    await saveRoutines(db, [morning, evening, short]);
    await new ActivityRepository(db).delete('read');
    expect(await new RoutineRepository(db).list()).toEqual([{ ...morning, activityIds: ['water', 'stretch'], stepMinutes: { stretch: 5 } }, short]);
    expect((await db.all('SELECT id FROM routines')).map((r) => r.id)).toEqual(['r1', 'r3']); // Evening's row is gone too
  });
  it('keeps an archived activity in its routine', async () => {
    const db = await phoneDatabase();
    await saveRoutines(db, [morning]);
    await new ActivityRepository(db).setArchived('stretch', true, '2026-11-02');
    expect(await new RoutineRepository(db).list()).toEqual([morning]);
  });
  it('is cleared by Delete all data', async () => {
    const db = await phoneDatabase();
    await saveRoutines(db, [morning, evening]);
    await new SettingsRepository(db).clearAll();
    expect(await new RoutineRepository(db).list()).toEqual([]);
    // Their rows too: the steps would go with the activities anyway, the routines themselves would not.
    expect(await db.all('SELECT * FROM routines')).toEqual([]);
    expect(await db.all('SELECT * FROM routine_steps')).toEqual([]);
  });
});

describe.skipIf(!sqlite)("a backup's routines written into SQLite (TR-94, TR-66)", () => {
  const walk = make('walk');
  it('come in with a Replace, in its one transaction, in place of the ones there were', async () => {
    const db = await phoneDatabase();
    await saveRoutines(db, [morning]);
    await writeImport(db, { wipe: true, settings: {}, activities: [walk, make('read')], logs: [], routines: [{ id: 'n', name: 'New', activityIds: ['walk', 'read'], stepMinutes: { walk: 30 } }] });
    expect(await new RoutineRepository(db).list()).toEqual([{ id: 'n', name: 'New', activityIds: ['walk', 'read'], stepMinutes: { walk: 30 } }]);
  });
  it('leave none after a Replace of a backup that has none', async () => {
    const db = await phoneDatabase();
    await saveRoutines(db, [morning]);
    await writeImport(db, { wipe: true, settings: {}, activities: [walk], logs: [] });
    expect(await new RoutineRepository(db).list()).toEqual([]);
  });
  it('take the place of the list on a Merge, and the routines stay as they are when the import names none', async () => {
    const db = await phoneDatabase();
    await saveRoutines(db, [morning]);
    await writeImport(db, { wipe: false, settings: {}, activities: [walk], logs: [] });
    expect(await new RoutineRepository(db).list()).toEqual([morning]);
    const walking = { id: 'w', name: 'Walking', activityIds: ['walk', 'water'], stepMinutes: {} };
    await writeImport(db, { wipe: false, settings: {}, activities: [walk], logs: [], routines: [morning, walking] });
    expect(await new RoutineRepository(db).list()).toEqual([morning, walking]);
  });
  it('leave the database as it was, routines included, when the import is refused', async () => {
    const db = await phoneDatabase();
    await saveRoutines(db, [morning]);
    const noIcon = { ...make('noIcon'), icon: undefined } as unknown as Activity;
    // A Replace that fails on an activity, after the wipe; and one that fails on a routine, last of all.
    await expect(writeImport(db, { wipe: true, settings: {}, activities: [walk, noIcon], logs: [], routines: [] })).rejects.toThrow(/NOT NULL/);
    await expect(writeImport(db, { wipe: true, settings: {}, activities: [walk], logs: [], routines: [{ id: 'g', name: 'Ghost', activityIds: ['ghost'] }] })).rejects.toThrow(/FOREIGN KEY/);
    expect(await new RoutineRepository(db).list()).toEqual([morning]);
    expect((await new ActivityRepository(db).list()).map((a) => a.id)).toEqual(['water', 'stretch', 'read']);
  });
});

describe('routines behind the store', () => {
  /** A persister with three activities and two routines saved. */
  async function withRoutines(persister: Persister): Promise<Persister> {
    for (const id of ['water', 'stretch', 'read']) await persister.saveActivity(make(id));
    await persister.saveRoutines([morning, evening]);
    return persister;
  }
  const sqlitePersister = async () => {
    phone.driver = open();
    return createSqlitePersister();
  };
  const kinds: [string, () => Promise<Persister>, boolean][] = [['the phone (SQLite)', sqlitePersister, !sqlite], ['the web (memory)', async () => createMemoryPersister(), false]];

  for (const [name, create, skip] of kinds) {
    describe.skipIf(skip)(`on ${name}`, () => {
      it('loads the routines it saved, in order', async () => {
        const persister = await withRoutines(await create());
        expect((await persister.load()).routines).toEqual([morning, evening]);
        await persister.saveRoutines([evening]);
        expect((await persister.load()).routines).toEqual([evening]);
      });
      it('takes a deleted activity out of every routine, and a routine left with no step with it', async () => {
        const persister = await withRoutines(await create());
        await persister.deleteActivity('read');
        expect((await persister.load()).routines).toEqual([{ ...morning, activityIds: ['water', 'stretch'], stepMinutes: { stretch: 5 } }]);
      });
      it('clears them with Delete all data', async () => {
        const persister = await withRoutines(await create());
        await persister.clearAll();
        expect((await persister.load()).routines).toEqual([]);
      });
      it("writes an import's routines with it: in place of the list, none after a Replace that has none, untouched when it names none", async () => {
        const persister = await withRoutines(await create());
        await persister.importAll({ wipe: false, settings: {}, activities: [make('walk')], logs: [] });
        expect((await persister.load()).routines).toEqual([morning, evening]);
        await persister.importAll({ wipe: false, settings: {}, activities: [], logs: [], routines: [short] });
        expect((await persister.load()).routines).toEqual([short]);
        await persister.importAll({ wipe: true, settings: {}, activities: [make('walk')], logs: [] });
        expect((await persister.load()).routines).toEqual([]);
      });
    });
  }
});

describe('routines in the JSON backup (TR-94)', () => {
  const activities = ['water', 'stretch', 'read'].map(make);
  const file = (more: object) => JSON.stringify({ version: 1, exportedAt: '', activities, logs: [], settings: {}, ...more });

  it('are exported with the rest and read back as they were', () => {
    const parsed = parseBackup(toBackup(activities, [], {}, [], [morning, evening]));
    expect(parsed.ok && parsed.backup.routines).toEqual([morning, evening]);
  });
  it('carry their reminder, read as the time it says, and none when it says no time (TR-170)', () => {
    const at = (reminder: string | null) => {
      const parsed = parseBackup(toBackup(activities, [], {}, [], [{ ...morning, reminder }]));
      return parsed.ok ? parsed.backup.routines[0].reminder : 'refused';
    };
    expect([at('07:30'), at('7:30'), at('soon'), at(null)]).toEqual(['07:30', '07:30', undefined, undefined]);
  });
  it('keep the backup at version 1, which a build that knows no routines still takes', () => {
    expect(BACKUP_VERSION).toBe(1);
    expect(JSON.parse(toBackup(activities, [], {}, [], [morning]))).toMatchObject({ version: 1, routines: [morning] });
  });
  it('are none in a backup made before routines, which still imports', () => {
    const { routines: _none, ...old } = JSON.parse(toBackup(activities, [{ activityId: 'water', date: '2026-10-02', state: 'done' }], {}));
    const parsed = parseBackup(JSON.stringify(old));
    expect(parsed.ok && [parsed.backup.activities.length, parsed.backup.logs.length, parsed.backup.routines]).toEqual([3, 1, []]);
    expect(parseBackup(toBackup(activities, [], {})).ok).toBe(true); // and the app's own, with no routine
  });
  it('lose a step that names an activity the file does not have, and a routine left with no step', () => {
    const parsed = parseBackup(file({ routines: [{ ...morning, activityIds: ['water', 'ghost', 'read'], stepMinutes: { ghost: 9, read: 20 } }, { id: 'g', name: 'Ghosts', activityIds: ['ghost'] }] }));
    expect(parsed.ok && parsed.backup.routines).toEqual([{ id: 'r1', name: 'Morning', activityIds: ['water', 'read'], stepMinutes: { read: 20 } }]);
  });
  it('leave out what is no routine, and minutes that are none, and take the rest of the file', () => {
    const parsed = parseBackup(file({ routines: [null, 'Morning', { id: 'x' }, { id: 'n', name: '', activityIds: ['water'] }, { ...evening, stepMinutes: { read: '30' } }, { ...short, stepMinutes: { water: -1, stretch: 2.4 } }] }));
    expect(parsed.ok && parsed.backup.routines).toEqual([evening, { ...short, stepMinutes: { stretch: 2 } }]);
    expect(parsed.ok && parsed.backup.activities.length).toBe(3);
    for (const routines of ['Morning', { r1: morning }, 7, null]) {
      const odd = parseBackup(file({ routines }));
      expect(odd.ok && odd.backup.routines, JSON.stringify(routines)).toEqual([]);
    }
  });
});

describe.skipIf(!sqlite)('pauses in SQLite (TR-167)', () => {
  const trip = { from: '2026-10-10', to: '2026-10-16' };
  const open_ = { from: '2026-11-01', to: null };
  const adds = MIGRATIONS.find((m) => m.statements.some((sql) => sql.includes('pauses')))!;
  it('brings the database of the version before up once, its activities with no pause', async () => {
    const db = open();
    await migrate(db, MIGRATIONS.filter((m) => m.version < adds.version));
    await saveActivityAsBefore(db, make('water'));
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    const [water] = await new ActivityRepository(db).list();
    expect(water.pauses).toBeUndefined();
    await new ActivityRepository(db).save({ ...water, pauses: [trip, open_] });
    expect(await migrate(db)).toBe(SCHEMA_VERSION); // the next launch changes nothing
    expect((await new ActivityRepository(db).get('water'))?.pauses).toEqual([trip, open_]);
    await new ActivityRepository(db).save({ ...water, pauses: [] });
    expect((await new ActivityRepository(db).get('water'))?.pauses).toBeUndefined();
  });
  it('reads text that is no list of pauses as none', async () => {
    const db = await phoneDatabase();
    await db.run("UPDATE activities SET pauses = 'soon' WHERE id = 'read'");
    expect((await new ActivityRepository(db).list()).map((a) => a.pauses)).toEqual([undefined, undefined, undefined]);
  });
});

describe('pauses in a backup (TR-167)', () => {
  it('go and come back with their activity; one with no real dates is left out, and the activity is kept', () => {
    const away = { ...make('water'), pauses: [{ from: '2026-10-10', to: '2026-10-16' }, { from: '2026-11-01', to: null }] };
    const back = parseBackup(toBackup([away, make('read')], [], {}));
    expect(back.ok && back.backup.activities).toEqual([away, make('read')]);
    const edited = parseBackup(JSON.stringify({ version: BACKUP_VERSION, activities: [{ ...away, pauses: [{ from: 'soon', to: null }, { from: '2026-11-01', to: null }] }, { ...make('read'), pauses: 'all' }], logs: [] }));
    expect(edited.ok && edited.backup.activities.map((a) => a.pauses)).toEqual([[{ from: '2026-11-01', to: null }], undefined]);
  });
});

describe.skipIf(!sqlite)('an area of life in SQLite (TR-169)', () => {
  it('is kept with its activity, taken away, and none for one the app does not have', async () => {
    const db = await phoneDatabase();
    const repo = new ActivityRepository(db);
    await repo.save({ ...make('water'), area: 'health' });
    expect((await repo.get('water'))?.area).toBe('health');
    await repo.save(make('water'));
    expect((await repo.get('water'))?.area).toBeUndefined();
    await db.run("UPDATE activities SET area = 'garden' WHERE id = 'read'");
    expect((await repo.get('read'))?.area).toBeUndefined();
  });
});

describe.skipIf(!sqlite)("a routine's reminder in SQLite (TR-170)", () => {
  it('is kept with its routine, and none for a routine without one', async () => {
    const db = await phoneDatabase();
    await saveRoutines(db, [{ ...morning, reminder: '07:30' }, evening]);
    expect((await new RoutineRepository(db).list()).map((r) => r.reminder)).toEqual(['07:30', undefined]);
  });
});
