/**
 * The days the user emptied on an activity linked to the phone's health store (TR-101), by `logDay`, so a check never
 * fills in again what they undid. Kept in the settings as a JSON list, only for the days a check covers.
 */
import { isBefore, type DateKey } from '../engine';
import { checkedDays } from './health';

/** The days a setting holds; anything that is no list of texts is none. */
export function readUndone(value: string | undefined): ReadonlySet<string> {
  try {
    const raw: unknown = JSON.parse(value ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

/** `undone` with one more day, without those too old for a check to reach. */
export function withUndone(undone: ReadonlySet<string>, day: string, today: DateKey): ReadonlySet<string> {
  const first = checkedDays(today)[0];
  return new Set([...undone, day].filter((x) => !isBefore(x.slice(x.lastIndexOf('|') + 1), first)));
}
