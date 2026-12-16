/**
 * The schema, its migrations and the activity repository on a real SQLite: Node's own (node:sqlite, built in from
 * Node 22.13), in memory, with foreign keys on as the app opens it. The phone runs the same SQL through expo-sqlite.
 * Where Node has no SQLite, these are skipped.
 */
import { describe, expect, it } from 'vitest';
import type { Activity } from '../engine/types';
import { saveActivityAsBefore, saveLogAsBefore } from '../test/oldDatabase';
import { migrate, type Param, type Row, type SqlDriver } from './driver';
import { ActivityRepository, DailyNoteRepository, LogRepository, SettingsRepository, writeImport } from './repositories';
import { MIGRATIONS, SCHEMA_VERSION } from './schema';
import { templateActivities, TEMPLATES } from '../templates';

const sqlite = await import('node:sqlite').catch(() => null);

/**
 * A new database in memory, behind the driver the repositories take. A value left out is bound as NULL, as
 * expo-sqlite binds it on the phone (its normalizeParams), so SQLite answers with the error a phone would get.
 */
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
const columns = async (db: SqlDriver, table: string) => (await db.all<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name);
/** A database as build 1.0.0 left it: schema version 1, with an activity archived back then. */
async function databaseOf100(): Promise<SqlDriver> {
  const db = open();
  await migrate(db, MIGRATIONS.slice(0, 1));
  await db.run(`INSERT INTO activities (id, name, icon, color, record_type, start, archived) VALUES ('old', 'Old', 'run', 'sky', 'check', '2026-09-01', 1)`);
  await db.run(`INSERT INTO schedules (activity_id, type) VALUES ('old', 'daily')`);
  return db;
}

const run: Activity = { id: 'run', name: 'Run', icon: 'run', color: 'sky', record: 'check', unit: null, minimal: null, start: '2026-10-01', end: null, reminder: null, archived: false, archivedOn: null, freq: { type: 'daily' } };

describe.skipIf(!sqlite)('SQLite schema and activities', () => {
  it('creates a new database at the current version, with the archive day (TR-115)', async () => {
    const db = open();
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    // The archive day came with version 2. Later versions add to it (the days' mood and sleep, TR-95, as version 3,
    // and routines, TR-94, in src/data/routines.test.ts), each numbered one more than the last.
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(3);
    expect(SCHEMA_VERSION).toBe(MIGRATIONS.length);
    expect(await version(db)).toBe(SCHEMA_VERSION);
    expect(await columns(db, 'activities')).toContain('archived_on');
  });
  it("brings build 1.0.0's database to the current version, keeping what it had, and does it once", async () => {
    const db = await databaseOf100();
    expect(await columns(db, 'activities')).not.toContain('archived_on');
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    expect(await version(db)).toBe(SCHEMA_VERSION);
    const [old] = await new ActivityRepository(db).list({ includeArchived: true });
    // Archived before the app kept the day: none, and the stats end its history at its last log.
    expect(old).toMatchObject({ id: 'old', archived: true, archivedOn: null, start: '2026-09-01', freq: { type: 'daily' } });
    expect(await migrate(db)).toBe(SCHEMA_VERSION); // the next launch changes nothing
  });
  it('leaves the database as it was when a migration fails halfway, so the next launch can run it again', async () => {
    const db = await databaseOf100();
    const broken = [MIGRATIONS[0], { version: 2, statements: ['ALTER TABLE activities ADD COLUMN archived_on TEXT', 'NOT SQL'] }];
    await expect(migrate(db, broken)).rejects.toThrow();
    expect(await version(db)).toBe(1);
    expect(await columns(db, 'activities')).not.toContain('archived_on');
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    expect(await new ActivityRepository(db).get('old')).toMatchObject({ archived: true, archivedOn: null });
  });
  it('saves the archive day with the activity, when it is created and when it changes (TR-115)', async () => {
    const db = open();
    await migrate(db);
    const activities = new ActivityRepository(db);
    await activities.save({ ...run, archived: true, archivedOn: '2026-10-16' });
    expect(await activities.get('run')).toMatchObject({ archived: true, archivedOn: '2026-10-16' });
    await activities.save({ ...run, archived: false, archivedOn: null }); // brought back
    expect(await activities.get('run')).toMatchObject({ archived: false, archivedOn: null });
    await activities.setArchived('run', true, '2026-11-02');
    expect(await activities.get('run')).toMatchObject({ archived: true, archivedOn: '2026-11-02' });
    await activities.setArchived('run', false, '2026-11-03');
    expect(await activities.get('run')).toMatchObject({ archived: false, archivedOn: null });
  });
});

describe.skipIf(!sqlite)('a backup written into SQLite (TR-66)', () => {
  /** A phone's database: Run with one log, and a saved language. */
  async function phone(): Promise<SqlDriver> {
    const db = open();
    await migrate(db);
    await new ActivityRepository(db).save(run);
    await new LogRepository(db).set('run', '2026-10-02', 'done', { value: 5, note: 'easy' });
    await new SettingsRepository(db).set('lang', 'es');
    return db;
  }
  async function contents(db: SqlDriver) {
    return {
      activities: (await new ActivityRepository(db).list({ includeArchived: true })).map((a) => a.id),
      logs: (await new LogRepository(db).range('0000-01-01', '9999-12-31')).map((l) => `${l.activityId}|${l.date}|${l.state}|${l.value}|${l.note}`),
      settings: (await db.all<{ key: string; value: string }>('SELECT key, value FROM settings ORDER BY key')).map((r) => `${r.key}=${r.value}`),
    };
  }
  const walk: Activity = { ...run, id: 'walk', name: 'Walk' };
  // What SQLite refuses though the file looked like a backup: an activity with no icon, a rule it does not list.
  const noIcon = { ...run, id: 'noIcon', icon: undefined } as unknown as Activity;
  const monthly = { ...run, id: 'monthly', freq: { type: 'monthly' } } as unknown as Activity;

  it('replaces everything in one go, writing back the settings it keeps', async () => {
    const db = await phone();
    await writeImport(db, { wipe: true, settings: { lang: 'es', onboarded: '1' }, activities: [walk], logs: [{ activityId: 'walk', date: '2026-10-03', state: 'min', value: null, note: null }] });
    expect(await contents(db)).toEqual({ activities: ['walk'], logs: ['walk|2026-10-03|min|null|null'], settings: ['lang=es', 'onboarded=1'] });
  });
  it('leaves the database as it was when SQLite refuses an activity halfway through a Replace: nothing is wiped', async () => {
    for (const bad of [noIcon, monthly]) {
      const db = await phone();
      const before = await contents(db);
      await expect(writeImport(db, { wipe: true, settings: { onboarded: '1' }, activities: [walk, bad], logs: [] }), bad.id).rejects.toThrow(/constraint failed/i);
      expect(await contents(db), bad.id).toEqual(before);
    }
  });
  it('leaves it as it was when a Merge fails halfway, a log included, and takes the next import', async () => {
    const db = await phone();
    const before = await contents(db);
    await expect(writeImport(db, { wipe: false, settings: {}, activities: [walk, noIcon], logs: [] })).rejects.toThrow(/NOT NULL/);
    expect(await contents(db)).toEqual(before);
    await expect(writeImport(db, { wipe: false, settings: {}, activities: [walk], logs: [{ activityId: 'ghost', date: '2026-10-03', state: 'done' }] })).rejects.toThrow(/FOREIGN KEY/);
    expect(await contents(db)).toEqual(before);
    await writeImport(db, { wipe: false, settings: {}, activities: [walk], logs: [] }); // no transaction was left open
    expect((await contents(db)).activities).toEqual(['run', 'walk']);
  });
});

describe.skipIf(!sqlite)("a template's activities written into SQLite at once (TR-93)", () => {
  it('come back as they were created, each template in its order, after the activities the phone had', async () => {
    const db = open();
    await migrate(db);
    const activities = new ActivityRepository(db);
    await activities.save(run);
    let n = 0;
    const made = TEMPLATES.map((tpl) => templateActivities(tpl, { today: '2026-12-02', lang: 'es', newId: () => `t${++n}` }));
    // One write per template, as appStore.createActivities sends it: several rows in the same second.
    for (const list of made) await writeImport(db, { wipe: false, settings: {}, activities: list, logs: [] });
    const back = await activities.list();
    expect(back.map((a) => a.id)).toEqual(['run', ...made.flat().map((a) => a.id)]);
    for (const a of made.flat()) {
      const read = back.find((b) => b.id === a.id)!;
      expect(read, a.name).toMatchObject({ name: a.name, icon: a.icon, color: a.color, record: a.record, start: a.start, end: a.end, reminder: a.reminder, archived: false, archivedOn: null });
      expect(read.freq, a.name).toMatchObject({ type: a.freq.type, n: a.freq.n, times: a.freq.times, days: a.freq.days, anchor: a.freq.anchor });
      expect(read.freq.steps?.map((st) => [st.label, !!st.rest]), a.name).toEqual(a.freq.steps?.map((st) => [st.label, !!st.rest]));
    }
  });
});

describe.skipIf(!sqlite)("a day's mood and hours of sleep in SQLite (TR-95)", () => {
  /** The migration that adds the table, found by what it creates, whatever number it carries. */
  const adds = MIGRATIONS.find((m) => m.statements.some((sql) => sql.includes('daily_notes')))!;
  /** A database as the build before mood and sleep left it, with an activity and one of its logs. */
  async function databaseBefore(): Promise<SqlDriver> {
    const db = open();
    await migrate(db, MIGRATIONS.filter((m) => m.version < adds.version));
    await saveActivityAsBefore(db, run);
    await saveLogAsBefore(db, { activityId: 'run', date: '2026-10-02', state: 'done', value: 5, note: 'easy' });
    return db;
  }
  const tables = async (db: SqlDriver) => (await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")).map((t) => t.name);
  const day = (date: string, mood: 1 | 2 | 3 | 4 | 5 | null, sleepHours: number | null) => ({ date, mood, sleepHours });

  it('has a version of its own, each migration one after the one before it', () => {
    // Its number is free to change (it only creates its table), as long as the list stays in order with no gap.
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, i) => i + 1));
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(adds.version);
  });
  it('gives a new database the table, with a day, a mood and the hours of sleep', async () => {
    const db = open();
    await migrate(db);
    expect(await columns(db, 'daily_notes')).toEqual(['date', 'mood', 'sleep_hours']);
    expect(await new DailyNoteRepository(db).list()).toEqual([]);
  });
  it('brings the database of the build before to it once, keeping what it had', async () => {
    const db = await databaseBefore();
    expect(await tables(db)).not.toContain('daily_notes');
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    expect(await tables(db)).toContain('daily_notes');
    expect(await new ActivityRepository(db).get('run')).toMatchObject({ id: 'run', start: '2026-10-01' });
    expect(await new LogRepository(db).range('2026-10-01', '2026-10-31')).toMatchObject([{ activityId: 'run', date: '2026-10-02', state: 'done', value: 5, note: 'easy' }]);
    await new DailyNoteRepository(db).set(day('2026-10-02', 4, 7.5));
    expect(await migrate(db)).toBe(SCHEMA_VERSION); // the next launch changes nothing
    expect(await new DailyNoteRepository(db).list()).toEqual([day('2026-10-02', 4, 7.5)]);
  });
  it("brings build 1.0.0's database all the way, in one launch", async () => {
    const db = await databaseOf100();
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    expect(await tables(db)).toContain('daily_notes');
    expect(await new ActivityRepository(db).get('old')).toMatchObject({ archived: true, archivedOn: null });
  });
  it('leaves the database as it was when the migration fails halfway, so the next launch can run it again', async () => {
    const db = await databaseBefore();
    const broken = [...MIGRATIONS.filter((m) => m.version < adds.version), { version: adds.version, statements: [...adds.statements, 'NOT SQL'] }];
    await expect(migrate(db, broken)).rejects.toThrow();
    expect(await version(db)).toBe(adds.version - 1);
    expect(await tables(db)).not.toContain('daily_notes');
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    expect(await tables(db)).toContain('daily_notes');
  });
  it('keeps one row per day, written whole, and no row for a day with neither', async () => {
    const db = open();
    await migrate(db);
    const notes = new DailyNoteRepository(db);
    await notes.set(day('2026-10-03', 5, null));
    await notes.set(day('2026-10-01', null, 6.5));
    await notes.set(day('2026-10-03', 5, 8)); // the hours of sleep, logged after the mood
    expect(await notes.list()).toEqual([day('2026-10-01', null, 6.5), day('2026-10-03', 5, 8)]);
    await notes.set(day('2026-10-03', null, 8)); // the mood cleared
    expect(await notes.list()).toEqual([day('2026-10-01', null, 6.5), day('2026-10-03', null, 8)]);
    await notes.set(day('2026-10-03', null, null));
    expect(await notes.list()).toEqual([day('2026-10-01', null, 6.5)]);
  });
  it('refuses a mood that is not one of the five faces and hours no day has', async () => {
    const db = open();
    await migrate(db);
    const notes = new DailyNoteRepository(db);
    for (const bad of [{ date: '2026-10-01', mood: 6, sleepHours: null }, { date: '2026-10-01', mood: 0, sleepHours: null }, { date: '2026-10-01', mood: null, sleepHours: 25 }, { date: '2026-10-01', mood: null, sleepHours: -1 }]) {
      await expect(notes.set(bad as never), JSON.stringify(bad)).rejects.toThrow(/CHECK constraint failed/);
    }
    expect(await notes.list()).toEqual([]);
  });
  it('goes with Delete all data, and has nothing to do with an activity being deleted', async () => {
    const db = open();
    await migrate(db);
    await new ActivityRepository(db).save(run);
    const notes = new DailyNoteRepository(db);
    await notes.set(day('2026-10-02', 3, 7));
    await new ActivityRepository(db).delete('run');
    expect(await notes.list()).toEqual([day('2026-10-02', 3, 7)]);
    await new SettingsRepository(db).clearAll();
    expect(await notes.list()).toEqual([]);
  });

  describe('in a backup', () => {
    async function phone(): Promise<SqlDriver> {
      const db = open();
      await migrate(db);
      await new ActivityRepository(db).save(run);
      await new DailyNoteRepository(db).set(day('2026-10-01', 2, 6));
      return db;
    }
    const noIcon = { ...run, id: 'noIcon', icon: undefined } as unknown as Activity;

    it('is written in the same transaction as the rest: a Replace takes the days on the phone away and writes the backup\'s', async () => {
      const db = await phone();
      await writeImport(db, { wipe: true, settings: {}, activities: [run], logs: [], dailyNotes: [day('2026-10-05', 4, null), day('2026-10-06', null, 9)] });
      expect(await new DailyNoteRepository(db).list()).toEqual([day('2026-10-05', 4, null), day('2026-10-06', null, 9)]);
    });
    it('a Merge writes its days over the same days and leaves the others', async () => {
      const db = await phone();
      await writeImport(db, { wipe: false, settings: {}, activities: [], logs: [], dailyNotes: [day('2026-10-01', 5, 6), day('2026-10-02', 1, null)] });
      expect(await new DailyNoteRepository(db).list()).toEqual([day('2026-10-01', 5, 6), day('2026-10-02', 1, null)]);
    });
    it('an import with none, as a backup made before them, still goes in: a Merge leaves the days, a Replace wipes them', async () => {
      const db = await phone();
      await writeImport(db, { wipe: false, settings: {}, activities: [], logs: [] });
      expect(await new DailyNoteRepository(db).list()).toEqual([day('2026-10-01', 2, 6)]);
      await writeImport(db, { wipe: true, settings: {}, activities: [], logs: [] });
      expect(await new DailyNoteRepository(db).list()).toEqual([]);
    });
    it('is rolled back with the rest when SQLite refuses any part: the days on the phone stay, none of the backup\'s is written', async () => {
      const db = await phone();
      // The days are written last, after an activity SQLite refuses.
      await expect(writeImport(db, { wipe: true, settings: {}, activities: [noIcon], logs: [], dailyNotes: [day('2026-10-05', 4, null)] })).rejects.toThrow(/NOT NULL/);
      expect(await new DailyNoteRepository(db).list()).toEqual([day('2026-10-01', 2, 6)]);
      // And a day SQLite refuses takes the wipe and the activities back with it.
      await expect(writeImport(db, { wipe: true, settings: {}, activities: [{ ...run, id: 'walk' }], logs: [], dailyNotes: [day('2026-10-05', 4, null), { date: '2026-10-06', mood: 9, sleepHours: null } as never] })).rejects.toThrow(/CHECK constraint failed/);
      expect(await new DailyNoteRepository(db).list()).toEqual([day('2026-10-01', 2, 6)]);
      expect((await new ActivityRepository(db).list()).map((a) => a.id)).toEqual(['run']);
    });
  });
});
