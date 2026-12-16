/**
 * The health link in the database and in a backup (TR-101): the goal an activity is linked to, and where a log came
 * from. The database is Node's own SQLite, as in repositories.test.ts; on a Node without it those tests are skipped.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Activity, Log } from '../engine/types';
import { saveActivityAsBefore, saveLogAsBefore } from '../test/oldDatabase';
import { parseBackup, toBackup, BACKUP_VERSION } from './backup';
import { migrate, type Param, type Row, type SqlDriver } from './driver';
import { createMemoryPersister, createSqlitePersister, type Persister } from './persistence';
import { ActivityRepository, LogRepository } from './repositories';
import { HEALTH_SCHEMA_VERSION, MIGRATIONS, SCHEMA_VERSION } from './schema';

const sqlite = await import('node:sqlite').catch(() => null);
const phone = vi.hoisted(() => ({ driver: null as unknown as SqlDriver }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('./sqliteDriver', () => ({ ExpoSqliteDriver: { open: async () => phone.driver } }));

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
const walk: Activity = { id: 'walk', name: 'Walk', icon: 'star', color: 'sky', record: 'check', unit: null, minimal: null, start: '2026-12-01', end: null, reminder: null, archived: false, archivedOn: null, freq: { type: 'daily', steps: [], anchor: 'calendar' } };
const linked: Activity = { ...walk, health: { metric: 'steps', goal: 8000 } };
const auto: Log = { activityId: 'walk', date: '2026-12-14', state: 'done', value: 30, note: null, reason: null, origin: 'health' };
const own: Log = { activityId: 'walk', date: '2026-12-15', state: 'done', value: null, note: 'cold', reason: null };
const ALL = ['0000-01-01', '9999-12-31'] as const;

describe.skipIf(!sqlite)('the health link in SQLite (TR-101)', () => {
  it('brings the database of the version before up once, with no link and every log the user\'s', async () => {
    const db = open();
    await migrate(db, MIGRATIONS.filter((m) => m.version < HEALTH_SCHEMA_VERSION));
    await saveActivityAsBefore(db, walk);
    await saveLogAsBefore(db, own);
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    expect((await new ActivityRepository(db).get('walk'))?.health).toBeUndefined();
    expect(await new LogRepository(db).range(...ALL)).toEqual([own]);
    await new ActivityRepository(db).save(linked);
    expect(await migrate(db)).toBe(SCHEMA_VERSION); // the next launch changes nothing
    expect((await new ActivityRepository(db).get('walk'))?.health).toEqual({ metric: 'steps', goal: 8000 });
  });
  it('keeps the link and the origin through a write, and drops each when it goes', async () => {
    const db = open();
    await migrate(db);
    await new ActivityRepository(db).save(linked);
    const logs = new LogRepository(db);
    await logs.upsert(auto);
    expect(await logs.range(...ALL)).toEqual([auto]);
    // The user taps the day: the same row, theirs from now on. Unlinking leaves the logs alone.
    await logs.set('walk', '2026-12-14', 'min', { value: 30 });
    await new ActivityRepository(db).save({ ...linked, health: null });
    expect(await logs.range(...ALL)).toEqual([{ activityId: 'walk', date: '2026-12-14', state: 'min', value: 30, note: null, reason: null }]);
    expect((await new ActivityRepository(db).get('walk'))?.health).toBeUndefined();
  });
  it('reads text that is no link as none, and the activity is kept', async () => {
    const db = open();
    await migrate(db);
    await new ActivityRepository(db).save(linked);
    for (const text of ['soon', '{"metric":"mood","goal":3}', '[]']) {
      await db.run('UPDATE activities SET health = ?', [text]);
      const [a] = await new ActivityRepository(db).list();
      expect([a.id, a.health], text).toEqual(['walk', undefined]);
    }
  });
});

describe('what Health logs, written by both persisters (TR-101)', () => {
  async function check(persister: Persister) {
    await persister.saveActivity(linked);
    await persister.setLog('walk', own.date, own.state, own);
    await persister.importAll({ wipe: false, settings: {}, activities: [], logs: [auto] });
    const snap = await persister.load();
    expect(snap.logs.map((l) => [l.date, l.origin ?? null]).sort()).toEqual([['2026-12-14', 'health'], ['2026-12-15', null]]);
    expect(snap.activities[0].health).toEqual(linked.health);
  }
  it('in memory', () => check(createMemoryPersister()));
  it.skipIf(!sqlite)('in SQLite', async () => {
    phone.driver = open();
    await check(await createSqlitePersister());
  });
});

describe('the health link in a backup (TR-101)', () => {
  it('goes and comes back with its activity, and a log with its origin', () => {
    const back = parseBackup(toBackup([linked, { ...walk, id: 'read' }], [auto, own], {}));
    expect(back.ok && back.backup.activities).toEqual([linked, { ...walk, id: 'read' }]);
    expect(back.ok && back.backup.logs).toEqual([auto, own]);
  });
  it('is left out when it is no link the app knows, and the activity and the log are kept', () => {
    const file = (health: unknown, origin: unknown, state = 'done') => {
      const r = parseBackup(JSON.stringify({ version: BACKUP_VERSION, activities: [{ ...walk, health }], logs: [{ ...own, state, origin }] }));
      return r.ok ? [r.backup.activities[0].health, r.backup.logs[0].origin] : r.error;
    };
    for (const bad of [undefined, null, 'steps', { metric: 'mood', goal: 3 }, { metric: 'steps' }, { metric: 'steps', goal: 'many' }, { metric: 'steps', goal: -1 }]) expect(file(bad, 'watch'), JSON.stringify(bad)).toEqual([undefined, undefined]);
    // A goal out of the editor's range is brought into it; a skip is always the user's own.
    expect(file({ metric: 'sleep', goal: 40 }, 'health')).toEqual([{ metric: 'sleep', goal: 12 }, 'health']);
    expect(file({ metric: 'sleep', goal: 7.5, extra: 1 }, 'health', 'skip')).toEqual([{ metric: 'sleep', goal: 7.5 }, undefined]);
  });
});
