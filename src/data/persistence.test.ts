/**
 * The SQLite persister the phone runs, on Node's own SQLite (node:sqlite), in memory, with foreign keys on as the
 * app opens it. Each call is answered on a later turn, as expo-sqlite answers from native code, so a write the
 * screens make can come in while a backup's import is being written (TR-66). Where Node has no SQLite, skipped.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Activity } from '../engine/types';
import type { Param, Row, SqlDriver } from './driver';
import { createSqlitePersister } from './persistence';

const sqlite = await import('node:sqlite').catch(() => null);

/** The database `ExpoSqliteDriver.open()` hands the persister, and a hook on the next BEGIN. */
const phone = vi.hoisted(() => ({ driver: null as unknown as SqlDriver, onBegin: () => {} }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('./sqliteDriver', () => ({ ExpoSqliteDriver: { open: async () => phone.driver } }));

/** A new phone database: a value left out bound as NULL (expo-sqlite's normalizeParams), every answer a turn later. */
function newPhone(): void {
  const db = new sqlite!.DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const bind = (params: Param[]) => params.map((p) => p ?? null);
  const later = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  phone.onBegin = () => {};
  phone.driver = {
    async run(sql: string, params: Param[] = []) { await later(); db.prepare(sql).run(...bind(params)); },
    async all<T extends Row = Row>(sql: string, params: Param[] = []) { await later(); return db.prepare(sql).all(...bind(params)) as T[]; },
    async exec(sql: string) {
      await later();
      db.exec(sql);
      if (sql === 'BEGIN') phone.onBegin();
    },
  };
}
/** Resolves once the next transaction has begun: the import's, from then on, until it commits or rolls back. */
const nextBegin = () => new Promise<void>((resolve) => { phone.onBegin = resolve; });

const run: Activity = { id: 'run', name: 'Run', icon: 'run', color: 'sky', record: 'check', unit: null, minimal: null, start: '2026-10-01', end: null, reminder: null, archived: false, archivedOn: null, freq: { type: 'daily' } };
const walk: Activity = { ...run, id: 'walk', name: 'Walk' };
// SQLite refuses it (NOT NULL constraint failed: activities.icon), after the wipe and Walk are written.
const noIcon = { ...run, id: 'noIcon', icon: undefined } as unknown as Activity;

describe.skipIf(!sqlite)('what the screens write while a backup is being imported (TR-66)', () => {
  async function phoneWithRun() {
    newPhone();
    const persister = await createSqlitePersister();
    await persister.saveActivity(run);
    return persister;
  }
  const contents = async (persister: Awaited<ReturnType<typeof phoneWithRun>>) => {
    const snap = await persister.load();
    return { activities: snap.activities.map((a) => a.id), logs: snap.logs.map((l) => `${l.activityId}|${l.date}|${l.state}`), lastTab: snap.settings.lastTab };
  };

  it('stays when a Replace fails and is rolled back, a tick and a tab change, and nothing of the backup is written', async () => {
    const persister = await phoneWithRun();
    const begun = nextBegin();
    const importing = persister.importAll({ wipe: true, settings: { onboarded: '1' }, activities: [walk, noIcon], logs: [] });
    await begun;
    // Today's tick and a tab change, while the import's transaction is open.
    const writes = [persister.setLog('run', '2026-11-21', 'done', {}), persister.setSetting('lastTab', 'month')];
    await expect(importing).rejects.toThrow(/NOT NULL/);
    await Promise.all(writes);
    expect(await contents(persister)).toEqual({ activities: ['run'], logs: ['run|2026-11-21|done'], lastTab: 'month' });
  });
  it("stays when a Replace fails, a day's mood and hours of sleep too, and they are read back at the next launch (TR-95)", async () => {
    const persister = await phoneWithRun();
    await persister.setDailyNote({ date: '2026-11-20', mood: 2, sleepHours: null });
    const begun = nextBegin();
    const importing = persister.importAll({ wipe: true, settings: {}, activities: [walk, noIcon], logs: [], dailyNotes: [{ date: '2026-11-01', mood: 5, sleepHours: 9 }] });
    await begun;
    // Today's taps on a face and on the hours of sleep, while the import's transaction is open.
    const writes = [persister.setDailyNote({ date: '2026-11-21', mood: 4, sleepHours: null }), persister.setDailyNote({ date: '2026-11-21', mood: 4, sleepHours: 7.5 })];
    await expect(importing).rejects.toThrow(/NOT NULL/);
    await Promise.all(writes);
    expect((await persister.load()).dailyNotes).toEqual([{ date: '2026-11-20', mood: 2, sleepHours: null }, { date: '2026-11-21', mood: 4, sleepHours: 7.5 }]);
    await persister.setDailyNote({ date: '2026-11-20', mood: null, sleepHours: null }); // cleared: the day goes
    await persister.clearAll();
    expect((await persister.load()).dailyNotes).toEqual([]);
  });
  it('stays when a Merge fails, an activity deleted meanwhile not coming back, and the next write still goes through', async () => {
    const persister = await phoneWithRun();
    await persister.saveActivity(walk);
    const begun = nextBegin();
    const importing = persister.importAll({ wipe: false, settings: {}, activities: [noIcon], logs: [{ activityId: 'walk', date: '2026-11-20', state: 'done' }] });
    await begun;
    const deleting = persister.deleteActivity('walk');
    await expect(importing).rejects.toThrow(/NOT NULL/);
    await deleting;
    await persister.setLog('run', '2026-11-21', 'min', {});
    expect(await contents(persister)).toEqual({ activities: ['run'], logs: ['run|2026-11-21|min'], lastTab: undefined });
  });
});
