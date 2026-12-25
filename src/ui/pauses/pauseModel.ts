/**
 * Pauses as they are worded and listed (TR-167): the form's choices of a last day, a pause's dates and names in the
 * app's language, and which are on now, to come and over. No React, so Node can test it.
 */
import { addDays, isBefore, pauseGroups, type Activity, type DateKey, type Pause, type PauseGroup } from '../../engine';
import { formatShortDate, t, type Lang } from '../../i18n';

/** How long the form's pause lasts: a week, two, until a day picked, or until the user resumes it. */
export type Until = 'week' | 'twoWeeks' | 'pick' | 'open';
export const UNTILS: readonly Until[] = ['week', 'twoWeeks', 'pick', 'open'];

/** The pause the form describes. A day picked before the first one is the first one: a pause is a day long at least. */
export function pauseOf(from: DateKey, until: Until, picked: DateKey): Pause {
  if (until === 'open') return { from, to: null };
  if (until === 'pick') return { from, to: isBefore(picked, from) ? from : picked };
  return { from, to: addDays(from, until === 'week' ? 6 : 13) };
}

/** "del 3 ago al 10 ago", "el 3 ago" or "desde el 3 ago". */
export function pauseDates(p: Pause, lang?: Lang): string {
  const from = formatShortDate(p.from, lang);
  if (p.to === null) return t('pauses.rangeOpen', { from }, lang);
  return p.to === p.from ? t('pauses.oneDay', { from }, lang) : t('pauses.range', { from, to: formatShortDate(p.to, lang) }, lang);
}

/** "hasta el 10 ago" or "hasta que reanudes", for a pause that is on. */
export const pauseUntil = (p: Pause, lang?: Lang): string =>
  p.to === null ? t('pauses.untilResume', undefined, lang) : t('pauses.untilDate', { to: formatShortDate(p.to, lang) }, lang);

/** How many names a pause says before "y 2 más". */
const NAMES = 3;

/** Whose pause it is: "Todas" when it is every activity there is, more than one; their names otherwise. */
export function pauseNames(paused: readonly Activity[], active: number, lang?: Lang): string {
  if (active > 1 && paused.length === active) return t('pauses.all', undefined, lang);
  const names = paused.slice(0, NAMES).map((a) => a.name).join(', ');
  const more = paused.length - NAMES;
  return more > 0 ? t('pauses.more', { names, n: more }, lang) : names;
}

/** The pauses of the activities not archived: on now, to come (the nearest first) and over (the latest first). */
export function pausesByTime(activities: readonly Activity[], today: DateKey): Record<'now' | 'next' | 'past', PauseGroup[]> {
  const groups = pauseGroups(activities.filter((a) => !a.archived));
  const next = groups.filter((g) => isBefore(today, g.pause.from)).reverse();
  const past = groups.filter((g) => g.pause.to !== null && isBefore(g.pause.to, today));
  return { now: groups.filter((g) => !next.includes(g) && !past.includes(g)), next, past };
}
