/**
 * Repositories (TR-16): typed access to activities, logs, the days' mood and sleep (TR-95), routines (TR-94) and
 * settings. The engine reads logs through `LogLookup`; `loadLogLookup` builds one from a date range.
 */
import { isArea } from '../areas/areas';
import { tidyPauses } from '../engine/pauses';
import type { Activity, DateKey, HealthLink, Log, LogLookup, LogState, Pause } from '../engine/types';
import { readOrigin } from '../family/links';
import { tidyHealthLink } from '../health/link';
import type { Routine } from '../routines/routineModel';
import type { DailyNote, Mood } from '../wellness/dailyNotes';
import type { Param, Row, SqlDriver } from './driver';

interface ActivityRow extends Row {
  id: string; name: string; icon: string; color: string; record_type: Activity['record'];
  unit: string | null; minimal: string | null; start: string; end: string | null; reminder: string | null; archived: number; archived_on: string | null; pauses: string | null; area: string | null; health: string | null;
  type: Activity['freq']['type']; n: number | null; days: string | null; times: number | null; anchor: 'calendar' | 'relative';
}
interface StepRow extends Row { activity_id: string; position: number; label: string; rest: number }
interface LogRow extends Row { activity_id: string; date: string; state: LogState; value: number | null; note: string | null; reason: string | null; origin: string | null }
interface RoutineRow extends Row { id: string; name: string; reminder: string | null }
interface RoutineStepRow extends Row { routine_id: string; activity_id: string; minutes: number | null }
interface FamilyRow extends Row { activity_id: string; app: string; ref: string; scheme: string }

const ACTIVITY_SELECT = `SELECT a.*, s.type, s.n, s.days, s.times, s.anchor
  FROM activities a JOIN schedules s ON s.activity_id = a.id`;

/** An activity's pauses as its row holds them (TR-167). Text that is no list of them is none. */
function pausesOf(json: string | null): Pause[] {
  if (!json) return [];
  try { return tidyPauses(JSON.parse(json)); } catch { return []; }
}

/** The health goal in an activity's row (TR-101). Text that is no link is none. */
function healthOf(json: string | null): HealthLink | null {
  if (!json) return null;
  try { return tidyHealthLink(JSON.parse(json)); } catch { return null; }
}

/**
 * An activity as the screens take it. Its family origin is read back through `readOrigin`, so a row the catalogue
 * does not hold (written by hand, or by a later build with more apps) is no origin; an activity with none has no
 * `family` key at all, as before the table existed.
 */
function toActivity(r: ActivityRow, steps: StepRow[], families: ReadonlyMap<string, FamilyRow>): Activity {
  const pauses = pausesOf(r.pauses);
  const health = healthOf(r.health);
  const family = readOrigin(families.get(r.id));
  return {
    id: r.id, name: r.name, icon: r.icon, color: r.color, record: r.record_type,
    unit: r.unit, minimal: r.minimal, start: r.start, end: r.end, reminder: r.reminder, archived: !!r.archived, archivedOn: r.archived_on ?? null,
    ...(pauses.length ? { pauses } : {}),
    ...(isArea(r.area) ? { area: r.area } : {}),
    ...(health ? { health } : {}),
    freq: {
      type: r.type, n: r.n ?? undefined, times: r.times ?? undefined, anchor: r.anchor,
      days: r.days ? (JSON.parse(r.days) as number[]) : undefined,
      steps: steps.filter((s) => s.activity_id === r.id).sort((a, b) => a.position - b.position).map((s) => ({ label: s.label, rest: !!s.rest })),
    },
    ...(family ? { family } : {}),
  };
}

const byActivity = (rows: FamilyRow[]) => new Map(rows.map((r) => [r.activity_id, r] as const));

export class ActivityRepository {
  constructor(private readonly db: SqlDriver) {}

  async list(opts: { includeArchived?: boolean } = {}): Promise<Activity[]> {
    const rows = await this.db.all<ActivityRow>(`${ACTIVITY_SELECT} ${opts.includeArchived ? '' : 'WHERE a.archived = 0'} ORDER BY a.created_at`);
    const steps = await this.db.all<StepRow>('SELECT * FROM cycle_steps');
    const families = byActivity(await this.db.all<FamilyRow>('SELECT * FROM family_links'));
    return rows.map((r) => toActivity(r, steps, families));
  }

  async get(id: string): Promise<Activity | null> {
    const rows = await this.db.all<ActivityRow>(`${ACTIVITY_SELECT} WHERE a.id = ?`, [id]);
    if (!rows.length) return null;
    const steps = await this.db.all<StepRow>('SELECT * FROM cycle_steps WHERE activity_id = ?', [id]);
    const families = byActivity(await this.db.all<FamilyRow>('SELECT * FROM family_links WHERE activity_id = ?', [id]));
    return toActivity(rows[0], steps, families);
  }

  async save(a: Activity): Promise<void> {
    const f = a.freq;
    await this.db.run(
      `INSERT INTO activities (id, name, icon, color, record_type, unit, minimal, start, end, reminder, archived, archived_on, pauses, area, health)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, icon=excluded.icon, color=excluded.color, record_type=excluded.record_type,
         unit=excluded.unit, minimal=excluded.minimal, start=excluded.start, end=excluded.end, reminder=excluded.reminder, archived=excluded.archived,
         archived_on=excluded.archived_on, pauses=excluded.pauses, area=excluded.area, health=excluded.health`,
      [a.id, a.name, a.icon, a.color, a.record, a.unit ?? null, a.minimal ?? null, a.start, a.end ?? null, a.reminder ?? null, a.archived ? 1 : 0, a.archivedOn ?? null, a.pauses?.length ? JSON.stringify(a.pauses) : null, a.area ?? null, a.health ? JSON.stringify(a.health) : null],
    );
    await this.db.run(
      `INSERT INTO schedules (activity_id, type, n, days, times, anchor) VALUES (?,?,?,?,?,?)
       ON CONFLICT(activity_id) DO UPDATE SET type=excluded.type, n=excluded.n, days=excluded.days, times=excluded.times, anchor=excluded.anchor`,
      [a.id, f.type, f.n ?? null, f.days ? JSON.stringify(f.days) : null, f.times ?? null, f.anchor ?? 'calendar'],
    );
    await this.db.run('DELETE FROM cycle_steps WHERE activity_id = ?', [a.id]);
    for (const [i, s] of (f.steps ?? []).entries()) {
      await this.db.run('INSERT INTO cycle_steps (activity_id, position, label, rest) VALUES (?,?,?,?)', [a.id, i, s.label, s.rest ? 1 : 0]);
    }
    // The family origin goes with the activity (docs/trace-family-v1.md §2): kept when it is a catalogue one, and an
    // activity saved without one has none, so an origin that fails the check is never written.
    const family = readOrigin(a.family);
    if (family) {
      await this.db.run(
        `INSERT INTO family_links (activity_id, app, ref, scheme) VALUES (?,?,?,?)
         ON CONFLICT(activity_id) DO UPDATE SET app=excluded.app, ref=excluded.ref, scheme=excluded.scheme`,
        [a.id, family.app, family.ref, family.scheme],
      );
    } else {
      await this.db.run('DELETE FROM family_links WHERE activity_id = ?', [a.id]);
    }
  }

  /** Archives on `on` (the archive day, TR-115) or brings it back, which clears that day. */
  setArchived(id: string, archived: boolean, on: DateKey | null = null): Promise<void> {
    return this.db.run('UPDATE activities SET archived = ?, archived_on = ? WHERE id = ?', [archived ? 1 : 0, archived ? on : null, id]);
  }

  /**
   * Deletes the activity and, through ON DELETE CASCADE, its schedule, steps and logs, and its step in each routine
   * that had it. A routine left with no step is deleted too (TR-94).
   */
  async delete(id: string): Promise<void> {
    await this.db.run('DELETE FROM activities WHERE id = ?', [id]);
    await this.db.run('DELETE FROM routines WHERE id NOT IN (SELECT routine_id FROM routine_steps)');
  }

  async countActive(): Promise<number> {
    const rows = await this.db.all<{ c: number }>('SELECT COUNT(*) AS c FROM activities WHERE archived = 0');
    return rows[0]?.c ?? 0;
  }
}

export class LogRepository {
  constructor(private readonly db: SqlDriver) {}

  async upsert(log: Log): Promise<void> {
    await this.db.run(
      `INSERT INTO logs (activity_id, date, state, value, note, reason, origin, updated_at) VALUES (?,?,?,?,?,?,?, datetime('now'))
       ON CONFLICT(activity_id, date) DO UPDATE SET state=excluded.state, value=excluded.value, note=excluded.note, reason=excluded.reason, origin=excluded.origin, updated_at=excluded.updated_at`,
      [log.activityId, log.date, log.state, log.value ?? null, log.note ?? null, log.reason ?? null, log.origin ?? null],
    );
  }

  /** Sets a state or clears the log when `state` is null (the "empty" step of the tap cycle). */
  async set(activityId: string, date: DateKey, state: LogState | null, extra: Partial<Log> = {}): Promise<void> {
    if (state === null) return this.db.run('DELETE FROM logs WHERE activity_id = ? AND date = ?', [activityId, date]);
    return this.upsert({ activityId, date, state, ...extra });
  }

  async range(from: DateKey, to: DateKey, activityId?: string): Promise<Log[]> {
    const params: Param[] = [from, to];
    let sql = 'SELECT * FROM logs WHERE date BETWEEN ? AND ?';
    if (activityId) { sql += ' AND activity_id = ?'; params.push(activityId); }
    const rows = await this.db.all<LogRow>(sql, params);
    return rows.map((r) => ({ activityId: r.activity_id, date: r.date, state: r.state, value: r.value, note: r.note, reason: r.reason, ...(r.origin === 'health' ? { origin: 'health' as const } : {}) }));
  }

  /** Builds the engine's `LogLookup` from every log up to `to` (relative rules need history). */
  async lookup(to: DateKey): Promise<LogLookup> {
    const rows = await this.db.all<LogRow>('SELECT activity_id, date, state FROM logs WHERE date <= ?', [to]);
    const map = new Map<string, LogState>();
    for (const r of rows) map.set(`${r.activity_id}|${r.date}`, r.state);
    return (id, date) => map.get(`${id}|${date}`) ?? null;
  }
}

interface DailyNoteRow extends Row { date: string; mood: number | null; sleep_hours: number | null }

/** A day's mood and hours of sleep (TR-95): one row per day that has either. */
export class DailyNoteRepository {
  constructor(private readonly db: SqlDriver) {}

  /** Saves the day's note whole, or removes the day when it is left with neither a mood nor hours of sleep. */
  set(note: DailyNote): Promise<void> {
    if (note.mood === null && note.sleepHours === null) return this.db.run('DELETE FROM daily_notes WHERE date = ?', [note.date]);
    return this.db.run(
      `INSERT INTO daily_notes (date, mood, sleep_hours) VALUES (?,?,?)
       ON CONFLICT(date) DO UPDATE SET mood=excluded.mood, sleep_hours=excluded.sleep_hours`,
      [note.date, note.mood, note.sleepHours],
    );
  }

  async list(): Promise<DailyNote[]> {
    const rows = await this.db.all<DailyNoteRow>('SELECT date, mood, sleep_hours FROM daily_notes ORDER BY date');
    return rows.map((r) => ({ date: r.date, mood: r.mood as Mood | null, sleepHours: r.sleep_hours }));
  }
}

/**
 * Routines (TR-94). The app has a handful of them and changes them one at a time, so they are written as a whole:
 * `replaceAll` puts the list in place of what the tables held, in the list's order.
 */
export class RoutineRepository {
  constructor(private readonly db: SqlDriver) {}

  /** Every routine with at least one step, in the user's order, its steps in theirs. */
  async list(): Promise<Routine[]> {
    const rows = await this.db.all<RoutineRow>('SELECT id, name, reminder FROM routines ORDER BY position, id');
    const steps = await this.db.all<RoutineStepRow>('SELECT routine_id, activity_id, minutes FROM routine_steps ORDER BY position, activity_id');
    const routines: Routine[] = [];
    for (const r of rows) {
      const own = steps.filter((s) => s.routine_id === r.id);
      if (!own.length) continue;
      const stepMinutes: Record<string, number> = {};
      for (const s of own) if (s.minutes != null) stepMinutes[s.activity_id] = s.minutes;
      routines.push({ id: r.id, name: r.name, activityIds: own.map((s) => s.activity_id), stepMinutes, ...(r.reminder ? { reminder: r.reminder } : {}) });
    }
    return routines;
  }

  /**
   * Puts `routines` in place of every routine there was. Several statements and no transaction of its own: its
   * callers open one (`saveRoutines`, `writeImport`), so a list SQLite refuses halfway leaves the routines as they were.
   */
  async replaceAll(routines: readonly Routine[]): Promise<void> {
    await this.db.run('DELETE FROM routine_steps');
    await this.db.run('DELETE FROM routines');
    for (const [position, r] of routines.entries()) {
      await this.db.run('INSERT INTO routines (id, name, position, reminder) VALUES (?,?,?,?)', [r.id, r.name, position, r.reminder ?? null]);
      for (const [i, activityId] of r.activityIds.entries()) {
        await this.db.run('INSERT INTO routine_steps (routine_id, activity_id, position, minutes) VALUES (?,?,?,?)', [r.id, activityId, i, r.stepMinutes?.[activityId] ?? null]);
      }
    }
  }
}

/** Writes the routines as a whole, in one transaction: all of them, or the ones there were (TR-94). */
export async function saveRoutines(db: SqlDriver, routines: readonly Routine[]): Promise<void> {
  await db.exec('BEGIN');
  try {
    await new RoutineRepository(db).replaceAll(routines);
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK').catch(() => {});
    throw err;
  }
}

export class SettingsRepository {
  constructor(private readonly db: SqlDriver) {}
  async get(key: string): Promise<string | null> {
    const rows = await this.db.all<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    return rows[0]?.value ?? null;
  }
  set(key: string, value: string): Promise<void> {
    return this.db.run('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
  }
  async clearAll(): Promise<void> {
    for (const t of ['routine_steps', 'routines', 'logs', 'cycle_steps', 'schedules', 'family_links', 'activities', 'daily_notes', 'settings']) await this.db.run(`DELETE FROM ${t}`);
  }
}

/** What a backup's import writes (TR-66). */
export interface ImportWrite {
  /** A Replace: delete everything first, the settings too, then write `settings` back. */
  wipe: boolean;
  settings: Record<string, string>;
  activities: Activity[];
  logs: Log[];
  /** The days' moods and hours of sleep to write (TR-95), each day whole. Left out: none. */
  dailyNotes?: DailyNote[];
  /**
   * Every routine there is once the import is in, in order: they take the place of the ones there were (TR-94). Left
   * out, the routines stay as they are, or, on a Replace, as the wipe leaves them: none.
   */
  routines?: readonly Routine[];
}

/**
 * Writes an import in one transaction (TR-66): all of it, or none of it when the database refuses any part, the
 * wipe included. A file `parseBackup` took that SQLite still turns down leaves the database as it was.
 */
export async function writeImport(db: SqlDriver, w: ImportWrite): Promise<void> {
  const activities = new ActivityRepository(db);
  const logs = new LogRepository(db);
  const settings = new SettingsRepository(db);
  const dailyNotes = new DailyNoteRepository(db);
  await db.exec('BEGIN');
  try {
    if (w.wipe) await settings.clearAll();
    for (const [key, value] of Object.entries(w.settings)) await settings.set(key, value);
    for (const a of w.activities) await activities.save(a);
    for (const l of w.logs) await logs.set(l.activityId, l.date, l.state, l);
    for (const n of w.dailyNotes ?? []) await dailyNotes.set(n);
    if (w.routines) await new RoutineRepository(db).replaceAll(w.routines);
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK').catch(() => {});
    throw err;
  }
}
