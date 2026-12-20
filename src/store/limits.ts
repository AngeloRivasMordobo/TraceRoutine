import type { Activity, DateKey } from '../engine';
import { sellsPro } from '../purchases/config';
import { hasPro } from '../purchases/owned';

/** Free plan (Plan §10, TR-68). Frequencies are never paid; only the number of active activities is limited, and Pro lifts that (TR-96). */
export const FREE_ACTIVE_LIMIT = 5;

/** What counts against the limit: an activity that is not archived and has not passed its end date. */
export function isActive(a: Activity, today: DateKey): boolean {
  return !a.archived && !(a.end && a.end < today);
}

/**
 * Whether saving `next` would make one activity more active than the limit allows: a new activity, an
 * archived one brought back, or an ended one given a later end date. Every path that makes an activity
 * active asks this, not only "Create" (Unarchive in Settings used to skip it and left 6 active).
 * One that was already active never trips it, so someone already over the limit (a backup merged in by
 * build 1.0.0, before imports applied the limit too) can still edit and archive. Neither does it stop someone
 * with Pro (`pro`), who has no limit; someone whose Pro ended keeps every activity they have active and is asked
 * again only when one more would become active.
 */
export function passesActiveLimit(activities: readonly Activity[], next: Activity, today: DateKey, pro: boolean = hasPro()): boolean {
  if (pro) return false;
  if (!isActive(next, today)) return false;
  const before = activities.find((a) => a.id === next.id);
  if (before && isActive(before, today)) return false;
  return activities.filter((a) => a.id !== next.id && isActive(a, today)).length >= FREE_ACTIVE_LIMIT;
}

/** A backup's activities as its import brings them in (TR-161). */
export interface LimitedImport {
  /** Each activity of the file once, in the file's order: the last copy of an id the file lists twice, as the import keeps it. */
  activities: Activity[];
  /** How many of them come in archived, because the limit leaves no place for them. */
  archived: number;
}

/**
 * An import applies the limit too (TR-161): a Merge of a backup with 5 active activities into 5 used to leave 10.
 * What is active on the phone stays active (`here`: the phone's activities on a Merge, none on a Replace), and so does
 * an activity the backup has active as well, in one place. The backup's other active ones fill the places left, in the
 * file's order, and the rest come in archived on `today` with their whole history, to be brought back from Settings →
 * Archived, where Unarchive applies the limit. One of them the phone has archived already stays archived from the day
 * it was, as archiving it again keeps that day (`setArchived`): the stats end its history there (TR-115), not on the
 * import day. One the backup has archived or ended comes in as it is. A phone already over the limit (a backup imported
 * by build 1.0.0) keeps what it has active, and nothing more comes in active. With Pro (`pro`) there is no limit,
 * and everything comes in as the file has it.
 */
export function importWithinLimit(here: readonly Activity[], backup: readonly Activity[], today: DateKey, pro: boolean = hasPro()): LimitedImport {
  const kept = new Map(backup.map((a) => [a.id, a] as const));
  const incoming = [...kept.values()];
  if (pro) return { activities: incoming, archived: 0 };
  const activeHere = new Set(here.filter((a) => isActive(a, today)).map((a) => a.id));
  const archivedHere = new Map(here.filter((a) => a.archived).map((a) => [a.id, a.archivedOn ?? null] as const));
  const staying = [...activeHere].filter((id) => {
    const imported = kept.get(id);
    return !imported || isActive(imported, today);
  }).length;
  let places = FREE_ACTIVE_LIMIT - staying;
  let archived = 0;
  const activities = incoming.map((a) => {
    if (!isActive(a, today) || activeHere.has(a.id)) return a;
    if (places > 0) {
      places -= 1;
      return a;
    }
    archived += 1;
    return { ...a, archived: true, archivedOn: archivedHere.has(a.id) ? (archivedHere.get(a.id) ?? null) : today };
  });
  return { activities, archived };
}

/**
 * Whether the app may talk about TraceRoutine Pro on this platform (TR-69). Android always may: its Pro card is live
 * on Google Play. An iPhone build may only when it sells Pro (TR-96, `sellsPro`: owner decision 2026-12-20); one that
 * sells nothing shows no Pro card, no "Let me know when it's ready", no Pro way out of the limit and no line that
 * implies a paid tier (owner decision 2026-10-19), since the App Store takes no promise of a purchase to come.
 * Callers pass `Platform.OS`; this module stays free of React Native so it is covered by tests.
 */
export function showsPro(os: string): boolean {
  return os !== 'ios' || sellsPro(os);
}

/**
 * The texts that talk about Pro, the free plan or paying, and so may only be shown where `showsPro(os)`.
 * src/store/limits.test.ts fails when any other string in the dictionaries reads like an upsell, so new
 * purchase copy has to be listed here, and gated, before it can ship.
 */
export const PRO_ONLY_KEYS = [
  'settings.pro',
  'settings.proBody',
  'settings.freeLimit',
  'settings.notifyMe',
  'settings.proNotified',
  'settings.freeLimitTitle',
  'settings.freeLimitBody',
  'settings.freeLimitPro',
  'freq.neverPaid',
  // Sharing a month (TR-92): the free plan's one share a month, where the app may say "free" and "Pro".
  'share.freeNote',
  'share.limitProTitle',
  'share.limitProBody',
  // The "Pro" tag on a Pro feature's entry where it is locked (TR-97: the advanced stats in Stats, on Android).
  'advanced.proTag',
  // The "Pro" tag on the new-activity screen's "Templates" tab where it is locked (TR-93, on Android).
  'templates.pro',
  // Under the home-screen widget's preview, for someone without Pro (TR-91, on Android).
  'widget.locked',
  // Where Pro is sold (TR-96): the card's body and button in Settings, the limit alert's and the share limit's line
  // without "when it's ready", a locked entry's hint, and the Pro screen's own purchase copy (app/pro.tsx).
  'settings.proBodySold',
  'settings.proSee',
  'settings.proOwned',
  'settings.freeLimitBodySold',
  'share.limitProBodySold',
  'templates.proHintSold',
  'pro.lead',
  'pro.benefitsTitle',
  'pro.benefitActivities',
  'pro.planLifetime',
  'pro.priceAnnual',
  'pro.priceLifetime',
  'pro.trialDays',
  'pro.trialDaysOne',
  'pro.trialMonths',
  'pro.trialMonthsOne',
  'pro.trialYears',
  'pro.trialYearsOne',
  'pro.buyTrial',
  'pro.buyAnnual',
  'pro.buyLifetime',
  'pro.termsAnnual',
  'pro.termsTrial',
  'pro.termsLifetime',
  'pro.restore',
  'pro.loading',
  'pro.bought',
  'pro.pending',
  'pro.failed',
  'pro.restoreNone',
  'pro.ownedForever',
  'pro.ownedTrial',
  'pro.manage',
  'pro.demo',
] as const;

/**
 * iOS: at the limit, the editor says so as it opens for a new activity, instead of letting the whole form
 * be filled in and refusing it on Create (simulator QA, 2026-10-19). Create still checks. Android keeps the
 * alert on Create only, as live on Google Play.
 */
export function warnsAtLimitOnOpen(os: string): boolean {
  return os === 'ios';
}

/** Where a button of the limit alert leads; `null` closes the alert and leaves the editor as it is. */
export type LimitRoute = '/(tabs)/settings' | '/(tabs)/month' | '/pro' | null;

/**
 * Where "About Pro" and a locked Pro entry lead: the Pro screen in a build that sells Pro, and Settings, whose Pro
 * card takes a "Let me know when it's ready", in one that does not yet (Android before the purchase).
 */
export function proRoute(os: string): '/pro' | '/(tabs)/settings' {
  return sellsPro(os) ? '/pro' : '/(tabs)/settings';
}

export interface FreeLimitPrompt {
  /** i18n keys; the title takes `{limit}`. */
  title: string;
  body: string;
  /** In display order; the one with no route is the cancel button. */
  buttons: { label: string; goTo: LimitRoute }[];
}

/**
 * The alert shown when saving a new activity would pass the limit. Where the app may talk about Pro it offers
 * "See archived", to Settings, and "About Pro": to the Pro screen in a build that sells Pro, with a body that says
 * what Pro lifts, and to Settings' card in one that does not yet, with the body live on Google Play ("when it's
 * ready"). On an iPhone that sells nothing it states the limit with no upsell, and its one way forward goes to Month,
 * which lists every active activity; archiving is in each one's editor.
 */
export function freeLimitPrompt(os: string): FreeLimitPrompt {
  const cancel = { label: 'editor.cancel', goTo: null };
  return showsPro(os)
    ? {
        title: 'settings.freeLimitTitle',
        body: sellsPro(os) ? 'settings.freeLimitBodySold' : 'settings.freeLimitBody',
        buttons: [cancel, { label: 'settings.freeLimitArchive', goTo: '/(tabs)/settings' }, { label: 'settings.freeLimitPro', goTo: proRoute(os) }],
      }
    : { title: 'settings.activeLimitTitle', body: 'settings.activeLimitBody', buttons: [cancel, { label: 'settings.activeLimitSee', goTo: '/(tabs)/month' }] };
}

/** The help line under the editor's "Frequency" heading: "never a paid feature" implies a paid tier, so not on an iPhone that sells nothing. */
export function frequencyHelp(os: string): (typeof PRO_ONLY_KEYS)[number] | null {
  return showsPro(os) ? 'freq.neverPaid' : null;
}
