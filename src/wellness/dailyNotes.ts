/**
 * A day's mood and hours of sleep (TR-95): what is kept, and what the app offers to log. Pure TypeScript, as the
 * engine is. Neither is an activity: they never enter what is due, the count of what is done, or consistency.
 * Optional, behind Settings' "Mood and sleep" switch, off by default; nothing of them is ever sent to analytics.
 */
import { daysInMonth, isBefore, isValidKey, makeKey } from '../engine/dates';
import type { DateKey } from '../engine/types';

/** The five faces, from the lowest mood to the highest. */
export const MOODS = [1, 2, 3, 4, 5] as const;
export type Mood = (typeof MOODS)[number];

/** The hours of sleep the picker offers: from 4 to 10, in half hours. */
export const SLEEP_MIN = 4;
export const SLEEP_MAX = 10;
export const SLEEP_STEP = 0.5;
export const SLEEP_OPTIONS: readonly number[] = Array.from({ length: (SLEEP_MAX - SLEEP_MIN) / SLEEP_STEP + 1 }, (_, i) => SLEEP_MIN + i * SLEEP_STEP);

/** What one day holds. A day with neither a mood nor hours of sleep has no note at all. */
export interface DailyNote {
  date: DateKey;
  mood: Mood | null;
  sleepHours: number | null;
}

export const isMood = (v: unknown): v is Mood => (MOODS as readonly unknown[]).includes(v);
export const isSleepHours = (v: unknown): v is number => typeof v === 'number' && SLEEP_OPTIONS.includes(v);

/**
 * A note the app can keep and draw, as a backup may carry it: a real day, with a mood that is one of the five faces
 * or none, hours of sleep the picker offers or none, and at least one of the two.
 */
export function isDailyNote(v: unknown): v is DailyNote {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const n = v as Record<string, unknown>;
  const mood = n.mood ?? null;
  const sleep = n.sleepHours ?? null;
  return typeof n.date === 'string' && isValidKey(n.date) && (mood === null || isMood(mood)) && (sleep === null || isSleepHours(sleep)) && (mood !== null || sleep !== null);
}

/** What a tap changes: the mood, the hours of sleep, or both. Null clears one. */
export type NoteChange = Partial<Pick<DailyNote, 'mood' | 'sleepHours'>>;

/** The day's note after `change`, the rest kept; null when the day is left with neither a mood nor hours of sleep. */
export function changeNote(prev: DailyNote | null | undefined, date: DateKey, change: NoteChange): DailyNote | null {
  const next: DailyNote = {
    date,
    mood: change.mood !== undefined ? change.mood : (prev?.mood ?? null),
    sleepHours: change.sleepHours !== undefined ? change.sleepHours : (prev?.sleepHours ?? null),
  };
  return next.mood === null && next.sleepHours === null ? null : next;
}

/** One tap on an option: it is logged, and a second tap on the chosen one clears it. */
export const tapped = <T,>(chosen: T | null, option: T): T | null => (chosen === option ? null : option);

/**
 * A backup's notes over the ones on the phone, for a Merge: a value the backup has wins, and one only the phone has
 * stays, so a day logged with a mood here and hours of sleep there keeps both. Returns every day after the merge and,
 * apart, the days the backup touched, which are the ones to write.
 */
export function mergeNotes(here: Readonly<Record<DateKey, DailyNote>>, incoming: readonly DailyNote[]): { notes: Record<DateKey, DailyNote>; written: DailyNote[] } {
  const notes = { ...here };
  const written = new Map<DateKey, DailyNote>();
  for (const n of incoming) {
    const prev = notes[n.date];
    const merged: DailyNote = { date: n.date, mood: n.mood ?? prev?.mood ?? null, sleepHours: n.sleepHours ?? prev?.sleepHours ?? null };
    notes[n.date] = merged;
    written.set(n.date, merged);
  }
  return { notes, written: [...written.values()] };
}

/** A day of Month's "Mood and sleep" row: what it holds, and whether it can be changed (today and the days before it). */
export interface NoteDay {
  date: DateKey;
  day: number;
  mood: Mood | null;
  sleepHours: number | null;
  /** The day has a mood or hours of sleep. */
  marked: boolean;
  /** A day to come cannot be edited. */
  editable: boolean;
  isToday: boolean;
}

/** The month's days for Month's "Mood and sleep" row, one per day, in order. */
export function monthNotes(notes: Readonly<Record<DateKey, DailyNote>>, y: number, m: number, today: DateKey): NoteDay[] {
  return Array.from({ length: daysInMonth(y, m) }, (_, i) => {
    const date = makeKey(y, m, i + 1);
    const note = notes[date];
    const mood = note?.mood ?? null;
    const sleepHours = note?.sleepHours ?? null;
    return { date, day: i + 1, mood, sleepHours, marked: mood !== null || sleepHours !== null, editable: !isBefore(today, date), isToday: date === today };
  });
}
