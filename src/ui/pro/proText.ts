/**
 * The Pro screen in words (TR-96): what each plan costs, what its button says, the terms under it and what someone
 * who has Pro is told. Every price is the store's own string, and a free start is named only when the store offers
 * one to this account (src/purchases/model.ts). Pure, so the tests read the screen's promises without drawing it.
 */
import { formatFullDate, t, tCount } from '../../i18n';
import type { Owned, Plan, Trial } from '../../purchases/model';

/** The store under its own name, for the terms and for a restore that found nothing. */
export const storeName = (os: string): string => t(os === 'ios' ? 'pro.storeIos' : 'pro.storeAndroid');

const TRIAL_KEYS: Record<Trial['unit'], string> = { day: 'pro.trialDays', month: 'pro.trialMonths', year: 'pro.trialYears' };

/** A plan's name: "Yearly", "Monthly". */
export const planName = (plan: Plan): string => t(plan.id === 'monthly' ? 'pro.planMonthly' : 'pro.planAnnual');

/** The line under a plan's name: "7 days free, then US$19.99 a year", "US$19.99 a year", "US$2.99 a month". */
export function planPrice(plan: Plan): string {
  if (plan.id === 'monthly') return t('pro.priceMonthly', { price: plan.price });
  return plan.trial ? tCount(TRIAL_KEYS[plan.trial.unit], plan.trial.n, { price: plan.price }) : t('pro.priceAnnual', { price: plan.price });
}

/** What the button does for the chosen plan. */
export function buyLabel(plan: Plan): string {
  if (plan.id === 'monthly') return t('pro.buyMonthly', { price: plan.price });
  return plan.trial ? t('pro.buyTrial') : t('pro.buyAnnual', { price: plan.price });
}

/** What is agreed to with the button, said before it is pressed: the renewal and how to cancel, and what the free days mean. */
export function planTerms(plan: Plan, os: string): string {
  const store = storeName(os);
  if (plan.id === 'monthly') return t('pro.termsMonthly', { price: plan.price, store });
  const renewal = t('pro.termsAnnual', { price: plan.price, store });
  return plan.trial ? `${t('pro.termsTrial')} ${renewal}` : renewal;
}

/** What someone who has Pro is told about it, or null when the store has not said (a QA build's switch, no network yet). */
export function ownedLine(owned: Owned | null): string | null {
  if (!owned) return null;
  if (!owned.until) return t('pro.ownedForever');
  const date = formatFullDate(owned.until);
  if (!owned.renews) return t('pro.ownedEnds', { date });
  return t(owned.trial ? 'pro.ownedTrial' : 'pro.ownedRenews', { date });
}

/** Apple's standard licence agreement, which the App Store applies to an app with no agreement of its own. */
export const APPLE_TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

/** Where a subscription is managed or cancelled: the address the store gave for this account, or the store's own page. */
export function manageUrl(os: string, owned: Owned | null): string {
  return owned?.manageUrl ?? (os === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions');
}
