/**
 * The schema, its migrations and the activity repository on a real SQLite: Node's own (node:sqlite, built in from
 * Node 22.13), in memory, with foreign keys on as the app opens it. The phone runs the same SQL through expo-sqlite.
 * Where Node has no SQLite, these are skipped.
 */
import { describe, expect, it } from 'vitest';
import type { Activity } from '../engine/types';
import { migrate, type Param, type Row, type SqlDriver } from './driver';
import { ActivityRepository, LogRepository, SettingsRepository, writeImport } from './repositories';
import { MIGRATIONS, SCHEMA_VERSION } from './schema';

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
  it('creates a new database at the current version, with the archive day (TR-115) and the family links', async () => {
    const db = open();
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(3);
    expect(await version(db)).toBe(3);
    expect(await columns(db, 'activities')).toContain('archived_on');
    expect(await columns(db, 'family_links')).toEqual(['activity_id', 'app', 'ref', 'scheme']);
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

describe.skipIf(!sqlite)('the Trace app an activity was created for (docs/trace-family-v1.md §2)', () => {
  const fromObjective = { app: 'objective', ref: 'to:g1:a1', scheme: 'traceobjective-qa' };
  /** A database as build 1.0.1 leaves it: schema version 2, with an activity archived on a day. */
  async function databaseOf101(): Promise<SqlDriver> {
    const db = open();
    await migrate(db, MIGRATIONS.slice(0, 2));
    await db.run(`INSERT INTO activities (id, name, icon, color, record_type, start, archived, archived_on) VALUES ('run', 'Run', 'run', 'sky', 'check', '2026-10-01', 1, '2026-11-02')`);
    await db.run(`INSERT INTO schedules (activity_id, type) VALUES ('run', 'daily')`);
    return db;
  }

  it("brings build 1.0.1's database to version 3, keeping its activities, with no origin on any, once", async () => {
    const db = await databaseOf101();
    expect(await version(db)).toBe(2);
    expect(await migrate(db)).toBe(3);
    const [kept] = await new ActivityRepository(db).list({ includeArchived: true });
    expect(kept).toEqual({ ...run, archived: true, archivedOn: '2026-11-02', freq: { type: 'daily', n: undefined, times: undefined, anchor: 'calendar', days: undefined, steps: [] } });
    expect(kept).not.toHaveProperty('family');
    expect(await migrate(db)).toBe(3); // the next launch changes nothing
  });
  it('saves the origin with its activity and reads it back, by list and by id; an edit keeps it', async () => {
    const db = open();
    await migrate(db);
    const activities = new ActivityRepository(db);
    await activities.save({ ...run, family: fromObjective });
    await activities.save({ ...run, id: 'walk', name: 'Walk' });
    expect((await activities.get('run'))?.family).toEqual(fromObjective);
    expect((await activities.list()).map((a) => a.family ?? null)).toEqual([fromObjective, null]);
    await activities.save({ ...run, name: 'Run 5 km', family: fromObjective });
    expect(await activities.get('run')).toMatchObject({ name: 'Run 5 km', family: fromObjective });
    // TraceMastery's skill ref, from its production build.
    await activities.save({ ...run, family: { app: 'mastery', ref: 'tm:sk_42', scheme: 'tracemastery' } });
    expect((await activities.get('run'))?.family).toEqual({ app: 'mastery', ref: 'tm:sk_42', scheme: 'tracemastery' });
  });
  it('never writes an origin the catalogue does not hold, and a save without one leaves none', async () => {
    const db = open();
    await migrate(db);
    const activities = new ActivityRepository(db);
    for (const bad of [
      { app: 'objective', ref: 'to:g1:a1', scheme: 'evil' },
      { app: 'objective', ref: 'to:g1:a1', scheme: 'tracemastery' }, // a scheme of another app
      { app: 'routine', ref: 'x', scheme: 'traceroutine' }, // TraceRoutine itself
      { app: 'objective', ref: 'to g1', scheme: 'traceobjective' },
    ]) {
      await activities.save({ ...run, family: bad });
      expect(await db.all('SELECT * FROM family_links'), bad.scheme).toEqual([]);
    }
    await activities.save({ ...run, family: fromObjective });
    await activities.save({ ...run, family: null });
    expect(await db.all('SELECT * FROM family_links')).toEqual([]);
    expect(await activities.get('run')).not.toHaveProperty('family');
  });
  it('reads back no origin from a row the catalogue does not hold', async () => {
    const db = open();
    await migrate(db);
    await new ActivityRepository(db).save(run);
    await db.run("INSERT INTO family_links (activity_id, app, ref, scheme) VALUES ('run', 'objective', 'to:g1:a1', 'https')");
    expect(await new ActivityRepository(db).get('run')).not.toHaveProperty('family');
  });
  it('goes with its activity: deleted with it, and wiped with everything by Delete all data and a Replace', async () => {
    const db = open();
    await migrate(db);
    const activities = new ActivityRepository(db);
    await activities.save({ ...run, family: fromObjective });
    await activities.delete('run');
    expect(await db.all('SELECT * FROM family_links')).toEqual([]);
    await activities.save({ ...run, family: fromObjective });
    await new SettingsRepository(db).clearAll();
    expect(await db.all('SELECT * FROM family_links')).toEqual([]);
    await activities.save({ ...run, family: fromObjective });
    await writeImport(db, { wipe: true, settings: {}, activities: [{ ...run, id: 'walk', family: { app: 'mastery', ref: 'tm:s1', scheme: 'tracemastery-dev' } }], logs: [] });
    expect(await db.all('SELECT activity_id, app, ref, scheme FROM family_links')).toEqual([{ activity_id: 'walk', app: 'mastery', ref: 'tm:s1', scheme: 'tracemastery-dev' }]);
  });
});
