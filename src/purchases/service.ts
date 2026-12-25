/**
 * The purchase while the app runs (TR-96): what the store account owns, asked as the app starts and at each return to
 * it, and heard whenever the store's answer changes; the plans the Pro screen offers; a purchase and a restore.
 *
 * In a build that sells nothing on this platform (src/purchases/config.ts) none of it runs: no SDK is loaded and no
 * request leaves the phone. Where Pro is sold, what the account owns goes to the app store (`appStore.setBoughtPro`),
 * which keeps it between launches, so Pro holds with no network; an answer that cannot be had changes nothing.
 * Nothing here throws, and nothing of the routines reaches the store.
 */
import { useSyncExternalStore } from 'react';
import { track } from '../analytics';
import { appStore } from '../store/appStore';
import { revenueCatBilling, type Billing } from './billing';
import { demoStoreOn, ENTITLEMENT, revenueCatKey, sellsPro } from './config';
import { demoBilling } from './demo';
import type { Outcome, Owned, Plan, PlanId } from './model';

/** What the Pro screen draws from. */
export interface Shop {
  /** The plans on offer. Null while the store is being asked; empty when it did not answer or has none. */
  plans: readonly Plan[] | null;
  /** What the account owns, once the store has said so in this run. Null also before it has. */
  owned: Owned | null;
}

/** `AppState` of React Native, as far as this file uses it. */
export interface Foreground {
  addEventListener(type: 'change', listener: (state: string) => void): { remove(): void };
}

type MakeBilling = (key: string, entitlement: string, ios: boolean) => Billing | null;

let os = 'unknown';
let make: MakeBilling = revenueCatBilling;
let shop: Shop = { plans: null, owned: null };
/** The store in use and the way to stop hearing it. `demo` says which one, since a QA seed can change it mid-run. */
let current: { demo: boolean; billing: Billing | null; stop: () => void } | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<Shop>): void {
  shop = { ...shop, ...next };
  listeners.forEach((tell) => tell());
}

function heard(owned: Owned | null): void {
  set({ owned });
  appStore.setBoughtPro(owned !== null);
}

/** Lets go of the store in use, if any: a QA seed turned its demo store off in a build with no key. */
function forget(): null {
  if (current) {
    current.stop();
    current = null;
    set({ plans: null, owned: null });
  }
  return null;
}

/** The store this build sells through, made the first time it is needed; null where nothing is sold or there is no SDK. */
function store(): Billing | null {
  if (!sellsPro(os)) return forget();
  const demo = demoStoreOn();
  if (current && current.demo === demo) return current.billing;
  current?.stop();
  shop = { plans: null, owned: null };
  const key = revenueCatKey(os);
  const billing = demo ? demoBilling() : key ? make(key, ENTITLEMENT, os === 'ios') : null;
  current = { demo, billing, stop: billing ? billing.listen(heard) : () => {} };
  listeners.forEach((tell) => tell());
  return billing;
}

/** Asks the store what the account owns. With no answer (no network and nothing kept on the phone) the app keeps what it knew. */
export async function refreshPurchases(): Promise<void> {
  const billing = store();
  if (!billing) return;
  try {
    heard(await billing.owned());
  } catch {
    // Kept as it was.
  }
}

/** Asks the store for the plans, for the Pro screen. `shop.plans` is null while it is asked. */
export async function loadPlans(): Promise<void> {
  const billing = store();
  if (!billing) {
    set({ plans: [] });
    return;
  }
  set({ plans: null });
  const plans = await billing.plans();
  if (current?.billing === billing) set({ plans });
}

/** Buys a plan: the store's own sheet takes it from here. */
export async function buyPro(id: PlanId): Promise<Outcome> {
  const billing = store();
  if (!billing) return { status: 'failed' };
  track('purchase_started', { plan: id });
  const outcome = await billing.buy(id);
  if (outcome.status === 'owned') {
    heard(outcome.owned);
    track('purchase_completed', { plan: id, trial: outcome.owned.trial });
  }
  return outcome;
}

/** Brings back what the store account already bought, on a new phone or after reinstalling. */
export async function restorePro(): Promise<Outcome> {
  const billing = store();
  if (!billing) return { status: 'failed' };
  const outcome = await billing.restore();
  if (outcome.status === 'owned') {
    heard(outcome.owned);
    track('purchase_restored');
  }
  return outcome;
}

/**
 * Starts the purchase for this run, once the app store has loaded: asks the store now and at each return to the
 * foreground, where a renewal, an expiry or a refund is noticed. Returns the way to stop. A build that sells nothing
 * here starts nothing, and a QA build's demo store is picked up the first time the store is asked after its seed.
 */
export function startPurchases(platform: string, appState: Foreground, makeBilling: MakeBilling = revenueCatBilling): () => void {
  os = platform;
  make = makeBilling;
  void refreshPurchases();
  const sub = appState.addEventListener('change', (state) => {
    if (state === 'active') void refreshPurchases();
  });
  return () => {
    sub.remove();
    current?.stop();
    current = null;
    shop = { plans: null, owned: null };
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const read = () => shop;

/** What the Pro screen draws from, drawn again when it changes. */
export function useShop(): Shop {
  return useSyncExternalStore(subscribe, read, read);
}

/** The same, read once (tests). */
export const shopNow = read;
