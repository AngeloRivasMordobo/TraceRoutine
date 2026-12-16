/**
 * The hour an activity is usually logged at (TR-171), to offer moving a reminder that comes far from it. Nothing moves
 * on its own: Today asks, and "Not now" keeps that offer away.
 *
 * Only the last `KEPT` times are kept, on the phone alone: a setting, never in a backup nor in an event. They start
 * again when the reminder is changed, so a time just picked by hand is not questioned with what came before it.
 * Pure TypeScript: the clock and the store's settings are passed in.
 */
import type { Activity, DateKey } from '../engine';
import type { Routine } from '../routines/routineModel';
import { readTime } from './planner';

export interface LearnedHours {
  /** The local "HH:MM" each of the last days was logged at, by its date. */
  at: Readonly<Record<DateKey, string>>;
  /** The time offered last and turned down. */
  declined?: string;
}
export type Hours = Readonly<Record<string, LearnedHours>>;

/** How many times are kept, how many it takes to speak of a usual hour, and how far is far, in minutes. */
export const KEPT = 10;
export const ENOUGH = 7;
export const FAR = 45;
/** The offered time is on a quarter of an hour, at or before the usual one: a reminder after the fact reminds of nothing. */
const STEP = 15;

const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const clockTime = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** `hours` with that day's time noted: the first one it was logged at, since a later change of it says nothing new. */
export function withTime(hours: Hours, activityId: string, date: DateKey, time: string): Hours {
  const own = hours[activityId] ?? { at: {} };
  if (own.at[date]) return hours;
  const kept = Object.entries({ ...own.at, [date]: time }).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-KEPT);
  return { ...hours, [activityId]: { ...own, at: Object.fromEntries(kept) } };
}

/** `hours` without that day, emptied or skipped after all. */
export function withoutTime(hours: Hours, activityId: string, date: DateKey): Hours {
  const own = hours[activityId];
  if (!own?.at[date]) return hours;
  const { [date]: _gone, ...at } = own.at;
  return { ...hours, [activityId]: { ...own, at } };
}

/** `hours` with nothing known of that activity: it was deleted, or its reminder changed. */
export function forgotten(hours: Hours, activityId: string): Hours {
  if (!hours[activityId]) return hours;
  const { [activityId]: _gone, ...rest } = hours;
  return rest;
}

export function declinedAt(hours: Hours, activityId: string, time: string): Hours {
  return { ...hours, [activityId]: { ...(hours[activityId] ?? { at: {} }), declined: time } };
}

/** The setting as it was saved, or nothing known for text that is not one. */
export function readHours(raw: string | undefined): Hours {
  try {
    const v: unknown = JSON.parse(raw ?? '');
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const kept: Record<string, LearnedHours> = {};
    for (const [id, own] of Object.entries(v as Record<string, Partial<LearnedHours> | null>)) {
      const at = Object.entries(own?.at ?? {}).filter(([, time]) => typeof time === 'string' && readTime(time) === time);
      const declined = typeof own?.declined === 'string' && readTime(own.declined) === own.declined ? own.declined : null;
      kept[id] = { at: Object.fromEntries(at), ...(declined ? { declined } : {}) };
    }
    return kept;
  } catch {
    return {};
  }
}

/** The usual hour in minutes of the day: the middle of the times, or null with too few of them or too far apart. */
export function usualMinutes(times: readonly string[]): number | null {
  if (times.length < ENOUGH) return null;
  const sorted = times.map(minutesOf).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  const near = sorted.filter((m) => Math.abs(m - median) <= FAR).length;
  return near * 10 >= sorted.length * 7 ? median : null;
}

export interface HourOffer {
  activity: Activity;
  /** When it is usually logged, when its reminder comes now, and the time offered, each "HH:MM". */
  usual: string;
  from: string;
  to: string;
}

/**
 * The reminder to offer to move, or null: the first activity whose own reminder comes `FAR` or more from its usual hour
 * and that the offer would bring near it. The times are the ones the reminder really comes at: with the morning summary
 * on, the summary's for any set before it. One that a routine reminds of has no reminder of its own (TR-170).
 */
export function hourOffer(activities: readonly Activity[], hours: Hours, opts: { morningSummary: boolean; morningTime: string; routines: readonly Routine[] }): HourOffer | null {
  const grouped = new Set(opts.routines.filter((r) => readTime(r.reminder)).flatMap((r) => r.activityIds));
  const comesAt = (time: string) => (opts.morningSummary && time <= opts.morningTime ? opts.morningTime : time);
  for (const activity of activities) {
    const reminder = readTime(activity.reminder);
    const own = hours[activity.id];
    if (!reminder || !own || activity.archived || grouped.has(activity.id)) continue;
    const usual = usualMinutes(Object.values(own.at));
    if (usual === null) continue;
    const from = comesAt(reminder);
    const to = comesAt(clockTime(Math.floor(usual / STEP) * STEP));
    const far = (a: number, time: string) => Math.abs(a - minutesOf(time)) >= FAR;
    if (!far(usual, from) || far(usual, to)) continue;
    if (own.declined && !far(minutesOf(to), own.declined)) continue;
    return { activity, usual: clockTime(usual), from, to };
  }
  return null;
}
