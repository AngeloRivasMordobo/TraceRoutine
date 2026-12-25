/**
 * TraceRoutine's side of the links of `trace-family/v1` (docs/trace-family-v1.md §2; TR-166), as pure functions:
 *
 *  · `traceroutine://new?name=…&ref=…&v=1&days=…&time=…&from=…` — a habit another Trace app asks for. The editor opens
 *    with the name, the weekdays and the reminder filled in, and the person creates it or not: the link saves nothing.
 *    TraceObjective sends `ref=to:<goalId>:<actionId>` and `from=traceobjective` (-qa, -dev); TraceMastery
 *    `ref=tm:<skillId>` and `from=tracemastery` (-qa, -dev).
 *  · `<from>://family/linked?app=traceroutine&ref=…&id=…&v=1` — the way back, once the habit is created.
 *  · `traceroutine://item/<id>?v=1` — one habit TraceRoutine handed back earlier.
 *  · `<scheme>://family/open?ref=…&v=1` — «Abrir en <app>» on a habit made from a link: what `ref` names, in the app
 *    that made it.
 *
 * Validation is the contract's (§2): `v` must be 1, or every contract parameter is ignored and only what TraceRoutine
 * took before (`name`, TR-144) is used; `from` must be a catalogue scheme, and the way back goes only there; `ref` and
 * an id must match their patterns; a value out of range is dropped, never clamped into one the caller did not send.
 * Nothing here opens anything: src/family/client.ts does, through an adapter.
 */
import type { FamilyOrigin } from '../engine/types';
import { appOfScheme, FAMILY, OWN_KEY, OWN_SCHEME, VARIANTS, type FamilyKey } from './catalogue';

/** The contract version every link carries (F8). */
export const CONTRACT_VERSION = '1';

/** `ref`: opaque to TraceRoutine, kept with the habit and handed back unchanged. */
export const REF = /^[A-Za-z0-9_:-]{1,256}$/;

/** An item id that may travel in a link. TraceRoutine's own ids (`newId`, `a_` and base 36) always match it. */
export const ITEM_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** The editor's Name field holds 30 characters (`maxLength` in app/editor.tsx): a longer name is cut there. */
export const NAME_MAX = 30;

/** A clock time as TraceRoutine keeps a reminder: "HH:MM", 24 h. */
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Route params as expo-router hands them over: a value, a list when the key came twice, or nothing. */
export type LinkParams = Readonly<Record<string, string | readonly string[] | undefined>>;

/** The first value of a param: a key sent twice counts once, as the first one. */
const first = (value: string | readonly string[] | undefined): string | undefined => (typeof value === 'string' ? value : value?.[0]);

/**
 * A name as the editor takes it from a link: plain text, control characters (a line break, a tab) turned into a space,
 * trimmed and cut to the field's 30 characters without splitting a character in two. Null when nothing is left.
 */
export function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const plain = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  let out = '';
  for (const ch of plain) {
    if (out.length + ch.length > NAME_MAX) break;
    out += ch;
  }
  return out.trim() || null;
}

/**
 * `days`: weekdays as a comma-separated list, 0 = Sunday … 6 = Saturday (TraceRoutine's `freq.days`), sorted and each
 * once. One value that is not a weekday drops the whole field, so the editor asks for the frequency as it does for a
 * new activity, rather than keeping the part of a list the caller got wrong.
 */
export function readDays(value: unknown): number[] | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parts = value.split(',').map((p) => p.trim());
  if (!parts.every((p) => /^[0-6]$/.test(p))) return null;
  return [...new Set(parts.map(Number))].sort((a, b) => a - b);
}

/** `time`: "HH:MM", 24 h, or null: "7:30", "24:00" and "18:60" are dropped, not read as something close. */
export function readClockTime(value: unknown): string | null {
  return typeof value === 'string' && CLOCK.test(value) ? value : null;
}

/** What a `new` link brings the editor. */
export interface HabitLink {
  /** The name to fill in (TR-144's `name`, with or without the contract). */
  name: string | null;
  /** The weekdays, with `v=1` only. */
  days: number[] | null;
  /** The reminder's time, with `v=1` only. */
  time: string | null;
  /** Who asked, to keep on the habit and call back: with `v=1`, a valid `ref` and a catalogue `from` only. */
  origin: FamilyOrigin | null;
}

/**
 * The habit a `traceroutine://new` link asks for, from its params. Without `v=1` only the name is read, as before the
 * contract (TR-144); `icon`, `color`, `preset` and `end` are the editor's own and stay with it.
 */
export function readHabitLink(params: LinkParams): HabitLink {
  const name = cleanName(first(params.name));
  if (first(params.v) !== CONTRACT_VERSION) return { name, days: null, time: null, origin: null };
  const scheme = first(params.from);
  const app = appOfScheme(scheme);
  const ref = first(params.ref);
  // A habit never comes from TraceRoutine itself: `from=traceroutine` would only call the app back into itself.
  const origin = app && app !== OWN_KEY && scheme && typeof ref === 'string' && REF.test(ref) ? { app, ref, scheme } : null;
  return { name, days: readDays(first(params.days)), time: readClockTime(first(params.time)), origin };
}

/**
 * A family origin as it is kept on a habit, read back from the database or a backup file: an app of the catalogue
 * other than TraceRoutine, a `ref` of the contract's pattern and a scheme of that app (any variant). Anything else is
 * no origin, so a habit never opens or calls back a scheme the catalogue does not hold.
 */
export function readOrigin(value: unknown): FamilyOrigin | null {
  if (!value || typeof value !== 'object') return null;
  const { app, ref, scheme } = value as Record<string, unknown>;
  if (typeof ref !== 'string' || !REF.test(ref) || typeof scheme !== 'string') return null;
  const of = appOfScheme(scheme);
  return of && of === app && of !== OWN_KEY ? { app: of, ref, scheme } : null;
}

/** The app of a valid origin: the key its name and store page are read from. */
export const originApp = (origin: FamilyOrigin): FamilyKey => origin.app as FamilyKey;

/** `key=value&…` in the order given, every value URI-encoded. */
function queryOf(params: readonly (readonly [string, string])[]): string {
  return params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

/**
 * The way back (§2): `<from>://family/linked?app=traceroutine&ref=<ref>&id=<id>&v=1`. Null when the origin is not a
 * catalogue one or the id is not an item id: TraceRoutine's ids always are (`newId`), and one that is not is never
 * sent, so the caller never gets an id it would have to refuse (it checks the same pattern).
 */
export function linkedUrl(origin: FamilyOrigin | null | undefined, id: string): string | null {
  const o = readOrigin(origin);
  if (!o || !ITEM_ID.test(id)) return null;
  return `${o.scheme}://family/linked?${queryOf([['app', OWN_SCHEME], ['ref', o.ref], ['id', id], ['v', CONTRACT_VERSION]])}`;
}

/** «Abrir en <app>»: `<scheme>://family/open?ref=<ref>&v=1`, in the caller's build the habit came from. */
export function openUrl(origin: FamilyOrigin | null | undefined): string | null {
  const o = readOrigin(origin);
  return o ? `${o.scheme}://family/open?${queryOf([['ref', o.ref], ['v', CONTRACT_VERSION]])}` : null;
}

/** The query of a link (`?a=1&b=2`, or nothing) as a map, each key's first value; null when it cannot be decoded. */
function queryParams(query: string): Record<string, string> | null {
  const out: Record<string, string> = {};
  const q = query.startsWith('?') ? query.slice(1).split('#')[0] : '';
  for (const pair of q.split('&')) {
    if (pair === '') continue;
    const i = pair.indexOf('=');
    const key = i < 0 ? pair : pair.slice(0, i);
    try {
      const value = decodeURIComponent((i < 0 ? '' : pair.slice(i + 1)).replace(/\+/g, ' '));
      if (!(key in out)) out[key] = value;
    } catch {
      return null;
    }
  }
  return out;
}

/** The path of a link as its segments, without the slashes around it: `item/a_1` → ['item', 'a_1']. */
const segments = (path: string) => path.replace(/^\/+|\/+$/g, '').split('/');

/**
 * The habit id a `traceroutine://item/<id>?v=1` link names, given the link's path and its query; null for any other
 * path, a version other than 1 or an id outside the pattern. Whether a habit has that id is the editor's to check.
 */
export function readItemLink(path: string, query: string): string | null {
  const parts = segments(path);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'item') return null;
  if (queryParams(query)?.v !== CONTRACT_VERSION) return null;
  let id: string;
  try {
    id = decodeURIComponent(parts[1]);
  } catch {
    return null;
  }
  return ITEM_ID.test(id) ? id : null;
}

/** Whether a link names a contract route of TraceRoutine's (`item/…`, `family/…`), valid or not. */
export function isContractPath(path: string): boolean {
  const head = segments(path)[0].toLowerCase();
  return head === 'item' || head === 'family';
}

/** Every scheme of the catalogue, each variant: what a `from` may be (TraceRoutine's own aside). */
export const CALLER_SCHEMES: readonly string[] = Object.values(FAMILY)
  .filter((app) => app.key !== OWN_KEY)
  .flatMap((app) => [...new Set(VARIANTS.map((v) => app.schemes[v]))]);
