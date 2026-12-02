/**
 * Persistence behind the store. SQLite on iOS/Android, memory on web and in tests.
 * Every store mutation writes through; `load()` runs once at startup.
 */
import { Platform } from 'react-native';
import type { Activity, DateKey, Log, LogState } from '../engine';
import { withoutActivity, type Routine } from '../routines/routineModel';
import { migrate } from './driver';
import { ExpoSqliteDriver } from './sqliteDriver';
import type { DailyNote } from '../wellness/dailyNotes';
import { ActivityRepository, DailyNoteRepository, LogRepository, RoutineRepository, saveRoutines, SettingsRepository, writeImport, type ImportWrite } from './repositories';

export type { ImportWrite } from './repositories';

export interface Snapshot {
  activities: Activity[];
  logs: Log[];
  settings: Record<string, string>;
  /** The days' moods and hours of sleep (TR-95). Left out by a backup made before them: none. */
  dailyNotes?: DailyNote[];
  /** The routines, in the user's order (TR-94). Left out by whoever has none to give: a backup made before them. */
  routines?: readonly Routine[];
}

export interface Persister {
  load(): Promise<Snapshot>;
  saveActivity(a: Activity): Promise<void>;
  deleteActivity(id: string): Promise<void>;
  setLog(activityId: string, date: DateKey, state: LogState | null, extra?: Partial<Log>): Promise<void>;
  /** Saves a day's mood and hours of sleep whole, or removes the day when it has neither (TR-95). */
  setDailyNote(note: DailyNote): Promise<void>;
  setSetting(key: string, value: string): Promise<void>;
  /** Every routine there is now, in order, in place of the ones there were (TR-94): all of them written, or none. */
  saveRoutines(routines: readonly Routine[]): Promise<void>;
  clearAll(): Promise<void>;
  /** A backup's import, written all at once or, when any part of it is refused, not at all (TR-66). */
  importAll(w: ImportWrite): Promise<void>;
}

export function createMemoryPersister(): Persister {
  // What the memory holds: every list a snapshot can carry, the routines as a list it can put another in place of.
  type Held = Required<Snapshot> & { routines: Routine[] };
  const snap: Held = { activities: [], logs: [], settings: {}, dailyNotes: [], routines: [] };
  const saveActivity = (to: Snapshot, a: Activity) => { const i = to.activities.findIndex((x) => x.id === a.id); if (i >= 0) to.activities[i] = a; else to.activities.push(a); };
  const setLog = (to: Snapshot, activityId: string, date: DateKey, state: LogState | null, extra: Partial<Log> = {}) => {
    to.logs = to.logs.filter((l) => !(l.activityId === activityId && l.date === date));
    if (state) to.logs.push({ activityId, date, state, ...extra });
  };
  const setDailyNote = (to: Required<Snapshot>, note: DailyNote) => {
    to.dailyNotes = to.dailyNotes.filter((n) => n.date !== note.date);
    if (note.mood !== null || note.sleepHours !== null) to.dailyNotes.push(note);
  };
  return {
    async load() { return snap; },
    async saveActivity(a) { saveActivity(snap, a); },
    async deleteActivity(id) {
      snap.activities = snap.activities.filter((a) => a.id !== id);
      snap.logs = snap.logs.filter((l) => l.activityId !== id);
      snap.routines = [...withoutActivity(snap.routines, id)];
    },
    async setLog(activityId, date, state, extra) { setLog(snap, activityId, date, state, extra); },
    async setDailyNote(note) { setDailyNote(snap, note); },
    async setSetting(key, value) { snap.settings[key] = value; },
    async saveRoutines(routines) { snap.routines = [...routines]; },
    async clearAll() { snap.activities = []; snap.logs = []; snap.settings = {}; snap.dailyNotes = []; snap.routines = []; },
    async importAll(w) {
      // Built on a copy and put in place at the end, as SQLite commits it.
      const next: Held = w.wipe
        ? { activities: [], logs: [], settings: {}, dailyNotes: [], routines: [] }
        : { activities: [...snap.activities], logs: [...snap.logs], settings: { ...snap.settings }, dailyNotes: [...snap.dailyNotes], routines: snap.routines };
      Object.assign(next.settings, w.settings);
      for (const a of w.activities) saveActivity(next, a);
      for (const l of w.logs) setLog(next, l.activityId, l.date, l.state, l);
      for (const n of w.dailyNotes ?? []) setDailyNote(next, n);
      if (w.routines) next.routines = [...w.routines];
      Object.assign(snap, next);
    },
  };
}

export async function createSqlitePersister(): Promise<Persister> {
  const driver = await ExpoSqliteDriver.open();
  await migrate(driver);
  const activities = new ActivityRepository(driver);
  const logs = new LogRepository(driver);
  const settings = new SettingsRepository(driver);
  const dailyNotes = new DailyNoteRepository(driver);
  const routines = new RoutineRepository(driver);
  // One write at a time on the app's one connection (TR-66). A statement sent while an import's transaction is open
  // runs inside it, so a tick or a delete made during a failed import was rolled back with it, while the screen
  // still showed it. A write now waits until the one before it has finished: committed or rolled back.
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(write: () => Promise<T>): Promise<T> => {
    const done = queue.then(() => write());
    queue = done.catch(() => {});
    return done;
  };
  return {
    async load() {
      const rows = await driver.all<{ key: string; value: string }>('SELECT key, value FROM settings');
      return {
        activities: await activities.list({ includeArchived: true }),
        logs: await logs.range('0000-01-01', '9999-12-31'),
        settings: Object.fromEntries(rows.map((r) => [r.key, r.value])),
        dailyNotes: await dailyNotes.list(),
        routines: await routines.list(),
      };
    },
    saveActivity: (a) => inTurn(() => activities.save(a)),
    deleteActivity: (id) => inTurn(() => activities.delete(id)),
    setLog: (activityId, date, state, extra) => inTurn(() => logs.set(activityId, date, state, extra)),
    setDailyNote: (note) => inTurn(() => dailyNotes.set(note)),
    setSetting: (key, value) => inTurn(() => settings.set(key, value)),
    saveRoutines: (list) => inTurn(() => saveRoutines(driver, list)),
    clearAll: () => inTurn(() => settings.clearAll()),
    importAll: (w) => inTurn(() => writeImport(driver, w)),
  };
}

/** SQLite when available; falls back to memory (web, tests, or a failed open) without crashing. */
export async function createPersister(): Promise<Persister> {
  if (Platform.OS === 'web') return createMemoryPersister();
  try {
    return await createSqlitePersister();
  } catch (err) {
    console.warn('SQLite unavailable, using in-memory store', err);
    return createMemoryPersister();
  }
}
