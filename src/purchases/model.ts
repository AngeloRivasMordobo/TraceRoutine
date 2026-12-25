/**
 * What the store answers, as the app uses it (TR-96): the plans the Pro screen offers, what this install owns and how
 * a purchase ended. Pure: it takes the SDK's objects as data and imports only their types, so the tests and the web
 * run it with no SDK.
 *
 * The app writes no price and no trial of its own. Both come from the store, in the words and the currency it has for
 * the account's country, and a free start is offered only when the store says this account can still take it.
 */
import type { CustomerInfo, PurchasesOffering, PurchasesPackage } from 'react-native-purchases';
import { makeKey, type DateKey } from '../engine';

/**
 * The two ways to get Pro, both subscriptions (owner decision 2026-12-25, which replaced the year or one payment of
 * 2026-12-20): a year that renews, or a month that renews. Nothing is sold as one payment.
 */
export const PLAN_IDS = ['annual', 'monthly'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

/** How long a free start lasts. A week is told in days, as both stores' own sheets do for one week ("7 days"). */
export interface Trial {
  n: number;
  unit: 'day' | 'month' | 'year';
}

export interface Plan {
  id: PlanId;
  /** The store's product, for the events and for asking whether a free start still applies. Never shown. */
  product: string;
  /** The price as the store words it for this account ("US$19.99", "$399.00"). */
  price: string;
  /** The free start this account can still take, or null. */
  trial: Trial | null;
}

/** What this install owns. */
export interface Owned {
  /** The day the paid period ends, or null for Pro that never ends: no plan the app sells, only what the store may still hold for an account. */
  until: DateKey | null;
  /** Whether it renews on that day. False for a subscription that was cancelled and for Pro that never ends. */
  renews: boolean;
  /** Still in its free days. */
  trial: boolean;
  /** Where the store lets this account manage or cancel it, when it is known. */
  manageUrl: string | null;
}

/** How a purchase or a restore ended. `pending`: the store took the order and has not confirmed the payment yet. */
export type Outcome =
  | { status: 'owned'; owned: Owned }
  | { status: 'none' }
  | { status: 'cancelled' }
  | { status: 'pending' }
  | { status: 'failed' };

/** The local calendar day of a moment the store gives as ISO 8601, or null when it is none. */
export function dayOf(iso: string | null | undefined): DateKey | null {
  if (!iso) return null;
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? null : makeKey(at.getFullYear(), at.getMonth() + 1, at.getDate());
}

/** What the account owns of `entitlement`, or null: never bought, expired, or refunded. */
export function ownedOf(info: Pick<CustomerInfo, 'entitlements' | 'managementURL'> | null | undefined, entitlement: string): Owned | null {
  const held = info?.entitlements?.active?.[entitlement];
  if (!held || held.isActive === false) return null;
  const until = dayOf(held.expirationDate);
  return { until, renews: until !== null && held.willRenew === true, trial: held.periodType === 'TRIAL', manageUrl: info?.managementURL ?? null };
}

const UNITS: Record<string, { unit: Trial['unit']; times: number }> = {
  DAY: { unit: 'day', times: 1 },
  WEEK: { unit: 'day', times: 7 },
  MONTH: { unit: 'month', times: 1 },
  YEAR: { unit: 'year', times: 1 },
};

function span(unit: string | null | undefined, count: number | null | undefined): Trial | null {
  const known = unit ? UNITS[unit.toUpperCase()] : undefined;
  return known && typeof count === 'number' && count > 0 ? { n: count * known.times, unit: known.unit } : null;
}

/**
 * The free start a package comes with, before asking whether this account can take it. The App Store gives it as the
 * product's introductory price, when that price is zero; Google Play as the free phase of the offer it would apply,
 * and it only lists an offer the account can take.
 */
export function trialOf(pkg: PurchasesPackage): Trial | null {
  const { introPrice, defaultOption } = pkg.product;
  if (introPrice && introPrice.price === 0) return span(introPrice.periodUnit, introPrice.periodNumberOfUnits * Math.max(1, introPrice.cycles || 1));
  const free = defaultOption?.freePhase?.billingPeriod;
  return free ? span(free.unit, free.value) : null;
}

/**
 * The plans to offer from RevenueCat's current offering, the year first: its annual package and its monthly one. A
 * package the store did not return is left out, so with the products missing in a store there is nothing to sell, and
 * any other package of the offering (a one-payment one) is never offered.
 * `canStartFree` says, per product, whether the account can still take the free start (the App Store, which has to
 * be asked: src/purchases/billing.ts); a product it does not name keeps what `trialOf` read.
 */
export function plansOf(offering: PurchasesOffering | null | undefined, canStartFree: Readonly<Record<string, boolean>> = {}): Plan[] {
  if (!offering) return [];
  const plan = (id: PlanId, pkg: PurchasesPackage | null): Plan | null => {
    if (!pkg?.product?.priceString) return null;
    const product = pkg.product.identifier;
    // The free start is the year's alone (owner decision 2026-12-25): the month has none, whatever the store's record says.
    const trial = id === 'annual' && canStartFree[product] !== false ? trialOf(pkg) : null;
    return { id, product, price: pkg.product.priceString, trial };
  };
  return [plan('annual', offering.annual), plan('monthly', offering.monthly)].filter((p): p is Plan => p !== null);
}

/** RevenueCat's error codes for a purchase the person backed out of and for a payment the store has not confirmed. */
const CANCELLED = '1';
const PENDING = '20';

/** How a purchase or a restore that threw ended. */
export function failureOf(error: unknown): Outcome {
  const e = (error ?? {}) as { code?: unknown; userCancelled?: unknown };
  const code = e.code === undefined || e.code === null ? '' : String(e.code);
  if (e.userCancelled === true || code === CANCELLED) return { status: 'cancelled' };
  if (code === PENDING) return { status: 'pending' };
  return { status: 'failed' };
}

/**
 * What the Pro screen lists under "What Pro adds", as dictionary keys, for a build with or without each piece: the
 * screen never promises what the build in hand does not have (the iPhone widget and the health link are switched on
 * per build). The first one is why the purchase exists: frequencies are never one of them.
 */
export function proBenefits(build: { ads: boolean; widget: boolean; health: boolean }): string[] {
  return [
    'pro.benefitActivities',
    ...(build.ads ? ['pro.benefitNoAds'] : []),
    'pro.benefitTemplates',
    'pro.benefitStats',
    'pro.benefitShare',
    ...(build.widget ? ['pro.benefitWidget'] : []),
    ...(build.health ? ['pro.benefitHealth'] : []),
  ];
}
