/**
 * Export/import formats (TR-65, TR-66): CSV for spreadsheets, JSON for backups. Pure functions.
 */
import { isValidKey } from '../engine/dates';
import type { Activity, Log } from '../engine/types';
import { isDailyNote, type DailyNote } from '../wellness/dailyNotes';

/**
 * Still 1 with the days' moods and hours of sleep (TR-95): they are a field more, which a backup made before them
 * lacks and a build from before them leaves aside, so each still takes the other's file.
 */
export const BACKUP_VERSION = 1;

export interface Backup {
  version: number;
  exportedAt: string;
  activities: Activity[];
  logs: Log[];
  settings: Record<string, string>;
  /** The days' moods and hours of sleep (TR-95); none in a backup made before them. */
  dailyNotes: DailyNote[];
}

const cell = (v: unknown): string => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const BOM = '\uFEFF';

export function activitiesCsv(activities: Activity[], freqLabel: (a: Activity) => string): string {
  const head = ['id', 'name', 'frequency', 'record', 'unit', 'minimal', 'start', 'end', 'reminder', 'archived'];
  const rows = activities.map((a) => [a.id, a.name, freqLabel(a), a.record, a.unit ?? '', a.minimal ?? '', a.start, a.end ?? '', a.reminder ?? '', a.archived ? 1 : 0]);
  return BOM + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function logsCsv(logs: Log[], nameOf: (id: string) => string): string {
  const head = ['date', 'activity', 'state', 'value', 'reason', 'note'];
  const rows = [...logs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((l) => [l.date, nameOf(l.activityId), l.state, l.value ?? '', l.reason ?? '', l.note ?? '']);
  return BOM + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function toBackup(activities: Activity[], logs: Log[], settings: Record<string, string>, dailyNotes: DailyNote[] = [], now = new Date()): string {
  const b: Backup = { version: BACKUP_VERSION, exportedAt: now.toISOString(), activities, logs, settings, dailyNotes };
  return JSON.stringify(b, null, 2);
}

export type BackupError = 'invalid_json' | 'not_a_backup' | 'newer_version';

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string';
const isDate = (v: unknown): boolean => isText(v) && isValidKey(v);
const isNumber = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);
const isFlag = (v: unknown): boolean => typeof v === 'boolean';
/** Left out, null, or what `ok` takes. */
const maybe = (v: unknown, ok: (v: unknown) => boolean): boolean => v === undefined || v === null || ok(v);
const RECORDS: readonly unknown[] = ['check', 'minutes', 'amount'];
const FREQUENCIES: readonly unknown[] = ['daily', 'everyN', 'weekdays', 'perWeek', 'cycle'];
const ANCHORS: readonly unknown[] = ['calendar', 'relative'];
const STATES: readonly unknown[] = ['done', 'min', 'skip'];

/**
 * An activity as the app writes one (TR-66): each field the database requires, and each one the screens read, of
 * the type it holds. The reminder may be any text: every build writes "HH:MM" (build 1.0.0's text field refused
 * anything else on save), but a file edited by hand may carry "7:30", and the reminder plan reads it (`readTime`).
 */
function isActivity(v: unknown): v is Activity {
  if (!isObject(v) || !isObject(v.freq)) return false;
  const f = v.freq;
  return isText(v.id) && isText(v.name) && isText(v.icon) && isText(v.color) && RECORDS.includes(v.record)
    && isDate(v.start) && maybe(v.end, isDate) && maybe(v.archivedOn, isDate) && maybe(v.archived, isFlag)
    && maybe(v.unit, isText) && maybe(v.minimal, isText) && maybe(v.reminder, isText)
    && FREQUENCIES.includes(f.type) && maybe(f.anchor, (x) => ANCHORS.includes(x)) && maybe(f.n, isNumber) && maybe(f.times, isNumber)
    && maybe(f.days, (d) => Array.isArray(d) && d.every(isNumber))
    && maybe(f.steps, (s) => Array.isArray(s) && s.every((step) => isObject(step) && isText(step.label) && maybe(step.rest, isFlag)));
}

/** A log the app can keep: of an activity in the same file, on a real day, with its value, note and reason of their types. */
function isLog(v: unknown, ids: ReadonlySet<string>): v is Log {
  return isObject(v) && isText(v.activityId) && ids.has(v.activityId) && isDate(v.date) && STATES.includes(v.state)
    && maybe(v.value, isNumber) && maybe(v.note, isText) && maybe(v.reason, isText);
}

export function parseBackup(text: string): { ok: true; backup: Backup } | { ok: false; error: BackupError } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: 'invalid_json' }; }
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'not_a_backup' };
  const b = raw as Partial<Backup>;
  if (typeof b.version !== 'number' || !Array.isArray(b.activities) || !Array.isArray(b.logs)) return { ok: false, error: 'not_a_backup' };
  if (b.version > BACKUP_VERSION) return { ok: false, error: 'newer_version' };
  // A file with an activity the app could not keep is not taken at all: leaving that one out would lose it and its
  // history without a word, and a Replace deletes what is on the phone first (TR-66). A log that does not fit is
  // only left out, as before, since what it would show cannot be drawn anyway.
  if (!b.activities.every(isActivity)) return { ok: false, error: 'not_a_backup' };
  const activities = b.activities;
  const ids = new Set(activities.map((a) => a.id));
  const logs = b.logs.filter((l) => isLog(l, ids));
  return { ok: true, backup: { version: b.version, exportedAt: b.exportedAt ?? '', activities, logs, settings: b.settings ?? {}, dailyNotes: dailyNotesOf(b.dailyNotes) } };
}

/**
 * A backup's moods and hours of sleep (TR-95): none in a file made before them. A day that does not fit (no real
 * day, a mood that is not one of the five faces, hours the picker does not offer, or neither of the two) is only left
 * out, as a log is, and a day the file lists twice keeps its last copy.
 */
function dailyNotesOf(raw: unknown): DailyNote[] {
  if (!Array.isArray(raw)) return [];
  const byDay = new Map<string, DailyNote>();
  for (const n of raw) if (isDailyNote(n)) byDay.set(n.date, { date: n.date, mood: n.mood ?? null, sleepHours: n.sleepHours ?? null });
  return [...byDay.values()];
}

/** Summary line for the import preview: dates span and counts. */
export function backupSummary(b: Backup): { activities: number; logs: number; from: string | null; to: string | null } {
  const dates = b.logs.map((l) => l.date).sort();
  return { activities: b.activities.length, logs: b.logs.length, from: dates[0] ?? null, to: dates[dates.length - 1] ?? null };
}
