/**
 * A row of `activities`, or of `logs`, as a build from before a migration wrote it: the repository writes the columns of today, which
 * a database of that time does not have yet. For the tests of the migrations (src/data/*.test.ts).
 */
import type { SqlDriver } from '../data/driver';
import type { Activity, Log } from '../engine/types';

export async function saveActivityAsBefore(db: SqlDriver, a: Activity): Promise<void> {
  await db.run('INSERT INTO activities (id, name, icon, color, record_type, unit, minimal, start, end, reminder, archived) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [a.id, a.name, a.icon, a.color, a.record, a.unit ?? null, a.minimal ?? null, a.start, a.end ?? null, a.reminder ?? null, a.archived ? 1 : 0]);
  await db.run('INSERT INTO schedules (activity_id, type, n, days, times, anchor) VALUES (?,?,?,?,?,?)', [a.id, a.freq.type, a.freq.n ?? null, a.freq.days ? JSON.stringify(a.freq.days) : null, a.freq.times ?? null, a.freq.anchor ?? 'calendar']);
}

/** A log without its `origin`, which came with the health link (TR-101). */
export const saveLogAsBefore = (db: SqlDriver, l: Log): Promise<void> =>
  db.run('INSERT INTO logs (activity_id, date, state, value, note, reason) VALUES (?,?,?,?,?,?)', [l.activityId, l.date, l.state, l.value ?? null, l.note ?? null, l.reason ?? null]);
