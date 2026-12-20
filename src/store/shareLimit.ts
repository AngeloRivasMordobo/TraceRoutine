/**
 * Who can share a month as an image, and how often (TR-92). With Pro (`hasPro`, src/store/entitlements.ts): as often
 * as you like, with the discreet brand mark. Without it, on both platforms: one share each calendar month, with the
 * more visible mark. The month of the last share is kept in the settings (`appStore.lastShareMonth`).
 *
 * A second try in the same month is told why it cannot go on. Where the app may talk about Pro (Android, `showsPro`)
 * that is the app's Pro prompt, with "About Pro"; on iOS v1, which sells nothing, a plain line states the limit and
 * the day the next share is, with no upsell, as the limit of 5 active activities is stated there. Free of React
 * Native, so callers pass `Platform.OS`.
 */
import { addDays, daysInMonth, makeKey, parseKey, type DateKey } from '../engine';
import { hasPro } from './entitlements';
import { proRoute, showsPro } from './limits';
import { sellsPro } from '../purchases/config';

/** The calendar month a day is in, as the settings keep it: "2026-12". */
export const monthOf = (day: DateKey): string => day.slice(0, 7);

/** A month as the settings keep it, or null for anything else (a value an older or a hand-edited database holds). */
export const readShareMonth = (value: string | null | undefined): string | null => (value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : null);

export interface ShareAccess {
  /** Whether a month can be shared now. */
  allowed: boolean;
  /** The brand mark the image carries: discreet with Pro, more visible on the free share. */
  mark: 'discreet' | 'visible';
  /** Whether the share uses up the month's one. Never with Pro. */
  counts: boolean;
  /** When this month's share is used: the first day of the next month, when another one can be made. */
  next: DateKey | null;
}

/** What sharing a month looks like on `today`, for someone whose last counted share was in `lastShareMonth`. */
export function shareAccess(today: DateKey, lastShareMonth: string | null, pro: boolean = hasPro()): ShareAccess {
  if (pro) return { allowed: true, mark: 'discreet', counts: false, next: null };
  if (lastShareMonth !== monthOf(today)) return { allowed: true, mark: 'visible', counts: true, next: null };
  const { y, m } = parseKey(today);
  return { allowed: false, mark: 'visible', counts: true, next: addDays(makeKey(y, m, daysInMonth(y, m)), 1) };
}

export interface ShareLimitPrompt {
  /** i18n keys; the body takes `{date}`, the day the next share is. */
  title: string;
  body: string;
  /** In display order; the one with no route closes the alert. */
  buttons: { label: string; goTo: '/pro' | '/(tabs)/settings' | null }[];
}

/**
 * The alert for a second share in the same month: the Pro prompt where the app may talk about Pro, the plain limit on
 * an iPhone that sells nothing. "About Pro" leads to the Pro screen in a build that sells Pro (TR-96), with a body
 * that says what Pro does, and to Settings' card in one that does not yet, with the body that says "when it's ready".
 */
export function shareLimitPrompt(os: string): ShareLimitPrompt {
  const close = { label: 'app.close', goTo: null };
  return showsPro(os)
    ? { title: 'share.limitProTitle', body: sellsPro(os) ? 'share.limitProBodySold' : 'share.limitProBody', buttons: [close, { label: 'settings.freeLimitPro', goTo: proRoute(os) }] }
    : { title: 'share.limitTitle', body: 'share.limitBody', buttons: [close] };
}

/** The line under Share for someone without Pro, before the month's share is used: the limit, stated per platform. */
export function shareNote(os: string): 'share.freeNote' | 'share.onceNote' {
  return showsPro(os) ? 'share.freeNote' : 'share.onceNote';
}
