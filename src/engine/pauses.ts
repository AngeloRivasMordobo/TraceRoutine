/**
 * Pauses (TR-167): dates an activity is frozen over, for a trip or an illness. A paused day is never due, so nothing
 * asks for it, reminds of it or counts it, for or against. Each activity carries its own pauses; "pause everything" is
 * the same pause on each of them. Pure, like the rest of the engine.
 */
import { addDays, daysBetween, isBefore, isSameOrBefore, isValidKey } from './dates';
import type { Activity, DateKey, Pause } from './types';

/** A last day so far away that a pause "until I resume" compares with any other. */
const OPEN_END = '9999-12-31';
const lastDay = (p: Pause): DateKey => p.to ?? OPEN_END;

/** The pause `date` falls in, or null. */
export function pauseOn(a: Pick<Activity, 'pauses'>, date: DateKey): Pause | null {
  if (!a.pauses?.length) return null;
  return a.pauses.find((p) => isSameOrBefore(p.from, date) && (p.to === null || isSameOrBefore(date, p.to))) ?? null;
}

export const isPaused = (a: Pick<Activity, 'pauses'>, date: DateKey): boolean => pauseOn(a, date) !== null;

/** How many days of [from, to] are paused. Read from the pauses, never day by day: one can be open or years long. */
export function pausedDays(a: Pick<Activity, 'pauses'>, from: DateKey, to: DateKey): number {
  let days = 0;
  for (const p of a.pauses ?? []) {
    const first = isBefore(p.from, from) ? from : p.from;
    const last = p.to === null || isBefore(to, p.to) ? to : p.to;
    if (isSameOrBefore(first, last)) days += daysBetween(first, last) + 1;
  }
  return days;
}

function isPause(v: unknown): v is Pause {
  if (!v || typeof v !== 'object') return false;
  const p = v as Partial<Record<keyof Pause, unknown>>;
  if (typeof p.from !== 'string' || !isValidKey(p.from)) return false;
  return p.to === undefined || p.to === null || (typeof p.to === 'string' && isValidKey(p.to) && isSameOrBefore(p.from, p.to));
}

/**
 * Pauses as an activity keeps them, from anything that claims to be a list of them (a backup's field, a row of the
 * database): those with real dates in order, the earliest first, and those that overlap or touch joined in one, so a
 * day is never in two.
 */
export function tidyPauses(raw: unknown): Pause[] {
  if (!Array.isArray(raw)) return [];
  const sorted = raw.filter(isPause).map((p): Pause => ({ from: p.from, to: p.to ?? null })).sort((x, y) => daysBetween(y.from, x.from));
  const joined: Pause[] = [];
  for (const p of sorted) {
    const before = joined[joined.length - 1];
    if (before && (before.to === null || isSameOrBefore(p.from, addDays(before.to, 1)))) {
      if (before.to !== null && isBefore(before.to, lastDay(p))) joined[joined.length - 1] = { from: before.from, to: p.to };
    } else joined.push(p);
  }
  return joined;
}

/** `a` paused over `pause` too. An edit makes a new object (see `Activity`). */
export const withPause = (a: Activity, pause: Pause): Activity => ({ ...a, pauses: tidyPauses([...(a.pauses ?? []), pause]) });

/**
 * `a` resumed on `on`: the pause that day falls in ends the day before and keeps the days already paused, or goes when
 * `on` is its first day. An activity not paused that day comes back as it is.
 */
export function resumedOn(a: Activity, on: DateKey): Activity {
  const pause = pauseOn(a, on);
  if (!pause) return a;
  const rest = (a.pauses ?? []).filter((p) => p !== pause);
  return { ...a, pauses: tidyPauses(isBefore(pause.from, on) ? [...rest, { from: pause.from, to: addDays(on, -1) }] : rest) };
}

/** `a` with that pause taken away, as if it had never been: its days are due again, the ones gone by too. */
export function withoutPause(a: Activity, pause: Pause): Activity {
  const pauses = (a.pauses ?? []).filter((p) => p.from !== pause.from || p.to !== pause.to);
  return pauses.length === (a.pauses ?? []).length ? a : { ...a, pauses };
}

/** Activities that share one pause, as the Pause screen and Today name them. */
export interface PauseGroup {
  pause: Pause;
  activities: Activity[];
}

/** The pauses of `activities`, each once with every activity that has it, the latest first. */
export function pauseGroups(activities: readonly Activity[]): PauseGroup[] {
  const groups = new Map<string, PauseGroup>();
  for (const a of activities) {
    for (const pause of a.pauses ?? []) {
      const key = `${pause.from}|${lastDay(pause)}`;
      const group = groups.get(key);
      if (group) group.activities.push(a);
      else groups.set(key, { pause, activities: [a] });
    }
  }
  return [...groups.values()].sort((x, y) => daysBetween(x.pause.from, y.pause.from) || daysBetween(lastDay(x.pause), lastDay(y.pause)));
}
