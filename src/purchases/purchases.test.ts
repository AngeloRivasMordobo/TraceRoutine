/**
 * The Pro purchase (TR-96). What the store answers is read by the app's own code; only RevenueCat's SDK, the database
 * and the phone are replaced. A build without a key sells nothing and never loads the SDK; with one, what the store
 * account owns turns Pro on, is kept for the next launch, and goes when the store says it ended, with every activity
 * left as it was. Every price on screen is the store's.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CustomerInfo, PurchasesOffering, PurchasesPackage } from 'react-native-purchases';
import type { ImportWrite, Persister } from '../data/persistence';
import { addDays, todayKey, type Activity, type Log } from '../engine';
import en from '../i18n/en.json';
import es from '../i18n/es.json';
import type { QaSeed } from '../navigation/qaSeed';
import type { Billing } from './billing';
import type { StoreKeys } from './config';
import { dayOf, failureOf, ownedOf, PLAN_IDS, plansOf, proBenefits, trialOf, type Outcome, type Owned, type Plan, type PlanId } from './model';
import type { PurchasesSdk } from './sdk';

(globalThis as Record<string, unknown>).__DEV__ = false;

const root = fileURLToPath(new URL('../..', import.meta.url));
const TODAY = todayKey();
const KEYS: StoreKeys = { ios: 'appl_TestKeyForTheAppStore', android: 'goog_TestKeyForGooglePlay' };
const NO_KEYS: StoreKeys = { ios: '', android: '' };

const qa = vi.hoisted(() => ({ build: false }));
vi.mock('../qa', () => ({
  get QA_BUILD() {
    return qa.build;
  },
}));
const disk = vi.hoisted(() => ({
  activities: [] as Activity[],
  logs: [] as Log[],
  settings: {} as Record<string, string>,
  imports: [] as ImportWrite[],
}));
const sent = vi.hoisted(() => [] as [string, unknown][]);
vi.mock('../i18n/device', () => ({ deviceLocaleTags: () => ['en-US'] }));
vi.mock('../analytics', async (original) => ({ ...(await original<typeof import('../analytics')>()), track: (event: string, props?: unknown) => { sent.push([event, props]); } }));
vi.mock('../data/persistence', () => {
  const persister = (): Persister => ({
    load: async () => ({ activities: disk.activities, logs: disk.logs, settings: { ...disk.settings } }),
    saveActivity: async (a) => { disk.activities = [...disk.activities.filter((x) => x.id !== a.id), a]; },
    deleteActivity: async () => {},
    setLog: async () => {},
    setDailyNote: async () => {},
    setSetting: async (key, value) => { disk.settings[key] = value; },
    saveRoutines: async () => {},
    clearAll: async () => { Object.assign(disk, { activities: [], logs: [], settings: {} }); },
    importAll: async (w) => {
      disk.imports.push(w);
      if (w.wipe) Object.assign(disk, { activities: [], logs: [], settings: {} });
      Object.assign(disk.settings, w.settings);
      disk.activities = [...disk.activities.filter((x) => !w.activities.some((a) => a.id === x.id)), ...w.activities];
    },
  });
  return { createMemoryPersister: persister, createPersister: async () => persister() };
});

const activity = (id: string, extra: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'star', color: 'sky', record: 'check', start: addDays(TODAY, -30), freq: { type: 'daily' }, ...extra });
const some = (n: number, prefix = 'a') => Array.from({ length: n }, (_, i) => activity(`${prefix}${i + 1}`));
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

const YEAR: Owned = { until: '2027-12-20', renews: true, trial: false, manageUrl: null };
const MONTH: Owned = { until: '2027-01-25', renews: true, trial: false, manageUrl: null };
/** Pro with no end: no plan the app sells, only what a store may still hold for an account. */
const FOREVER: Owned = { until: null, renews: false, trial: false, manageUrl: null };
const PLANS: Plan[] = [
  { id: 'annual', product: 'app.traceroutine.pro.annual', price: 'US$19.99', trial: { n: 7, unit: 'day' } },
  { id: 'monthly', product: 'app.traceroutine.pro.monthly', price: 'US$2.99', trial: null },
];

/** The store, as src/purchases/billing.ts answers: what the account owns (or no answer at all), and how the next purchase ends. */
function fakeStore(start: { owned?: Owned | null; offline?: boolean; plans?: Plan[] } = {}) {
  const store = {
    owned: start.owned ?? null,
    offline: start.offline ?? false,
    plans: start.plans ?? PLANS,
    buys: [] as PlanId[],
    restores: 0,
    asked: 0,
    made: [] as [string, string, boolean][],
    nextBuy: { status: 'cancelled' } as Outcome,
    nextRestore: { status: 'none' } as Outcome,
    heard: new Set<(owned: Owned | null) => void>(),
    /** The store's answer changes on its own: a renewal, an expiry, a payment confirmed late. */
    tell(owned: Owned | null) {
      store.owned = owned;
      store.heard.forEach((l) => l(owned));
    },
  };
  const billing: Billing = {
    owned: async () => {
      store.asked += 1;
      if (store.offline) throw new Error('offline');
      return store.owned;
    },
    plans: async () => store.plans,
    buy: async (id) => {
      store.buys.push(id);
      if (store.nextBuy.status === 'owned') store.owned = store.nextBuy.owned;
      return store.nextBuy;
    },
    restore: async () => {
      store.restores += 1;
      return store.nextRestore;
    },
    listen: (l) => {
      store.heard.add(l);
      return () => {
        store.heard.delete(l);
      };
    },
  };
  const make = (key: string, entitlement: string, ios: boolean) => {
    store.made.push([key, entitlement, ios]);
    return billing;
  };
  return { store, make };
}

let stop: () => void = () => {};
const phone = { states: new Set<(state: string) => void>() };
const appState = { addEventListener: (_: 'change', l: (state: string) => void) => { phone.states.add(l); return { remove: () => { phone.states.delete(l); } }; } };
/** The app left and opened again, without being closed. */
const comeBack = async () => {
  phone.states.forEach((l) => l('background'));
  phone.states.forEach((l) => l('active'));
  await settle();
};

interface Launch {
  os: 'ios' | 'android';
  /** The keys the build was made with; none by default, as the repository has them. */
  keys?: StoreKeys;
  qaBuild?: boolean;
  /** Nothing of the last launch is kept: a new install. */
  fresh?: boolean;
  store?: ReturnType<typeof fakeStore>;
}

/** The app's JavaScript starting, as app/_layout.tsx starts it: the store loads, then the purchase. */
async function launch({ os, keys = NO_KEYS, qaBuild = false, fresh = true, store = fakeStore() }: Launch) {
  stop();
  phone.states.clear();
  if (fresh) Object.assign(disk, { activities: [], logs: [], settings: {}, imports: [] });
  sent.length = 0;
  qa.build = qaBuild;
  vi.resetModules();
  const config = await import('./config');
  config.setKeysForTests(keys);
  const { appStore, ensureStore } = await import('../store/appStore');
  const owned = await import('./owned');
  const limits = await import('../store/limits');
  const entitlements = await import('../store/entitlements');
  const service = await import('./service');
  await ensureStore(false, os);
  stop = service.startPurchases(os, appState, store.make);
  await settle();
  return { appStore, config, owned, limits, entitlements, service, ...store };
}

afterEach(() => {
  stop();
  stop = () => {};
  qa.build = false;
});

// ---------------------------------------------------------------------------------------------------------
// The keys
// ---------------------------------------------------------------------------------------------------------

describe('which builds sell Pro (src/purchases/revenuecat.json)', () => {
  it('a platform sells only with its own store\'s public key', async () => {
    const { revenueCatKey } = await import('./config');
    expect(revenueCatKey('ios', KEYS)).toBe(KEYS.ios);
    expect(revenueCatKey('android', KEYS)).toBe(KEYS.android);
    expect(revenueCatKey('ios', NO_KEYS)).toBeNull();
    expect(revenueCatKey('android', NO_KEYS)).toBeNull();
    // The other store's key, a secret key, a test-store key, a web key, spaces: none of them opens the store.
    for (const bad of [KEYS.android, 'sk_Secret123', 'test_Abc123', 'rcb_Abc123', ' appl_Abc123', 'appl_', 'appl_abc def']) expect(revenueCatKey('ios', { ios: bad, android: '' }), bad).toBeNull();
    for (const bad of [KEYS.ios, 'sk_Secret123', 'amzn_Abc123', 'goog_']) expect(revenueCatKey('android', { ios: '', android: bad }), bad).toBeNull();
    expect(revenueCatKey('web', KEYS)).toBeNull();
    expect(revenueCatKey('macos', KEYS)).toBeNull();
  });

  it('the file holds, per platform, nothing or that store\'s public key, never a secret one, and the entitlement the products give', async () => {
    const file = JSON.parse(readFileSync(join(root, 'src/purchases/revenuecat.json'), 'utf8')) as { entitlement: string; keys: Record<string, string> };
    const { KEY_SHAPE, BUILD_KEYS, ENTITLEMENT } = await import('./config');
    expect(Object.keys(file.keys).sort()).toEqual(['android', 'ios']);
    for (const os of ['ios', 'android'] as const) {
      const key = file.keys[os];
      expect(key === '' || KEY_SHAPE[os].test(key), `${os}: empty, or the store's public SDK key`).toBe(true);
      expect(key).not.toMatch(/^sk_/);
      expect(BUILD_KEYS[os]).toBe(key);
    }
    expect(file.entitlement).toBe('pro');
    expect(ENTITLEMENT).toBe('pro');
  });

  it('with no key nothing is sold, on either platform; with one, that platform sells', async () => {
    const { sellsPro, setKeysForTests } = await import('./config');
    setKeysForTests(NO_KEYS);
    expect([sellsPro('ios'), sellsPro('android'), sellsPro('web')]).toEqual([false, false, false]);
    setKeysForTests({ ios: KEYS.ios, android: '' });
    expect([sellsPro('ios'), sellsPro('android')]).toEqual([true, false]);
    setKeysForTests({ ios: '', android: KEYS.android });
    expect([sellsPro('ios'), sellsPro('android')]).toEqual([false, true]);
    setKeysForTests(null);
  });

  it('only this folder\'s loader loads the SDK, and only as a build with a key reaches it', () => {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : /\.(tsx?|jsx?)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });
    const loads = /^\s*import (?!type\b)[^\n]*from '(?:react-native-purchases|@revenuecat\/[^']+)'|require\(\s*'(?:react-native-purchases|@revenuecat\/[^']+)'\s*\)/m;
    const loaders = [...files(join(root, 'app')), ...files(join(root, 'src')), join(root, 'index.ts')].filter((path) => loads.test(readFileSync(path, 'utf8'))).map((path) => relative(root, path));
    expect(loaders).toEqual(['src/purchases/sdk.native.ts']);
    // The one caller of the loader is billing.ts, and the one maker of a billing is the service, behind `sellsPro`.
    const callers = [...files(join(root, 'app')), ...files(join(root, 'src'))].filter((path) => /\bloadPurchases\b/.test(readFileSync(path, 'utf8'))).map((path) => relative(root, path)).sort();
    expect(callers).toEqual(['src/purchases/billing.ts', 'src/purchases/sdk.native.ts', 'src/purchases/sdk.ts']);
    const makers = [...files(join(root, 'app')), ...files(join(root, 'src'))].filter((path) => /\brevenueCatBilling\b/.test(readFileSync(path, 'utf8'))).map((path) => relative(root, path)).sort();
    expect(makers).toEqual(['src/purchases/billing.ts', 'src/purchases/service.ts']);
  });

  it('where the tests and the web run there is no SDK at all', async () => {
    const { loadPurchases } = await import('./sdk');
    expect(loadPurchases()).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------
// What the store answers, in the app's terms
// ---------------------------------------------------------------------------------------------------------

type Entitlement = Partial<CustomerInfo['entitlements']['active'][string]>;
const customer = (active: Record<string, Entitlement>, managementURL: string | null = null) => ({ entitlements: { active, all: active, verification: 'NOT_REQUESTED' }, managementURL }) as unknown as CustomerInfo;
const pkg = (identifier: string, priceString: string, extra: Record<string, unknown> = {}) => ({ identifier, packageType: 'CUSTOM', product: { identifier, priceString, introPrice: null, defaultOption: null, ...extra } }) as unknown as PurchasesPackage;
const offering = (annual: PurchasesPackage | null, monthly: PurchasesPackage | null) => ({ identifier: 'default', annual, monthly, lifetime: null, availablePackages: [annual, monthly].filter(Boolean) }) as unknown as PurchasesOffering;
const freeWeek = { price: 0, priceString: 'US$0.00', cycles: 1, period: 'P1W', periodUnit: 'WEEK', periodNumberOfUnits: 1 };

describe('what the account owns', () => {
  it('nothing without the entitlement, whatever else it has', () => {
    expect(ownedOf(null, 'pro')).toBeNull();
    expect(ownedOf(customer({}), 'pro')).toBeNull();
    expect(ownedOf(customer({ other: { isActive: true, expirationDate: null } }), 'pro')).toBeNull();
    expect(ownedOf(customer({ pro: { isActive: false, expirationDate: '2026-01-01T00:00:00Z' } }), 'pro')).toBeNull();
  });
  it('Pro with no end, which the app does not sell and a store may still hold: no end and nothing to renew', () => {
    expect(ownedOf(customer({ pro: { isActive: true, expirationDate: null, willRenew: false, periodType: 'NORMAL' } }), 'pro')).toEqual(FOREVER);
  });
  it('a subscription: the day it ends, whether it renews then, and whether it is still in its free days', () => {
    const end = new Date(2027, 11, 20, 15, 30).toISOString();
    expect(ownedOf(customer({ pro: { isActive: true, expirationDate: end, willRenew: true, periodType: 'NORMAL' } }, 'https://apps.apple.com/account/subscriptions'), 'pro')).toEqual({ ...YEAR, manageUrl: 'https://apps.apple.com/account/subscriptions' });
    expect(ownedOf(customer({ pro: { isActive: true, expirationDate: end, willRenew: false, periodType: 'NORMAL' } }), 'pro')).toEqual({ ...YEAR, renews: false });
    expect(ownedOf(customer({ pro: { isActive: true, expirationDate: end, willRenew: true, periodType: 'TRIAL' } }), 'pro')).toEqual({ ...YEAR, trial: true });
  });
  it('reads the end as the phone\'s own calendar day, and no day from what is no date', () => {
    expect(dayOf(new Date(2027, 0, 5, 23, 59).toISOString())).toBe('2027-01-05');
    expect(dayOf(null)).toBeNull();
    expect(dayOf('soon')).toBeNull();
  });
});

describe('the plans on offer', () => {
  const annual = pkg('app.traceroutine.pro.annual', 'US$19.99', { introPrice: freeWeek });
  const monthly = pkg('app.traceroutine.pro.monthly', 'US$2.99');

  it('are the year and the month, the year first, each at the store\'s own price', () => {
    expect(plansOf(offering(annual, monthly))).toEqual(PLANS);
    expect(plansOf(offering(annual, monthly)).map((p) => p.id)).toEqual([...PLAN_IDS]);
    expect([...PLAN_IDS]).toEqual(['annual', 'monthly']);
    // Another country: whatever the store words, the app shows as it is.
    expect(plansOf(offering(pkg('y', '399,00 MXN'), pkg('m', '$ 2.990')), {}).map((p) => p.price)).toEqual(['399,00 MXN', '$ 2.990']);
  });
  it('never one payment (owner decision 2026-12-25): a one-payment package the offering still carried is not offered', () => {
    const once = pkg('app.traceroutine.pro.lifetime', 'US$34.99');
    const carried = { ...offering(annual, monthly), lifetime: once, availablePackages: [annual, monthly, once] } as unknown as PurchasesOffering;
    expect(plansOf(carried)).toEqual(PLANS);
    expect(plansOf({ ...offering(null, null), lifetime: once, availablePackages: [once] } as unknown as PurchasesOffering)).toEqual([]);
  });
  it('leave out what the store did not return, down to nothing', () => {
    expect(plansOf(offering(annual, null)).map((p) => p.id)).toEqual(['annual']);
    expect(plansOf(offering(null, monthly)).map((p) => p.id)).toEqual(['monthly']);
    expect(plansOf(offering(null, null))).toEqual([]);
    expect(plansOf(null)).toEqual([]);
    expect(plansOf(offering(pkg('y', ''), null))).toEqual([]);
  });
  it('name a free start only when the store offers one for nothing, a week told as 7 days', () => {
    expect(trialOf(annual)).toEqual({ n: 7, unit: 'day' });
    expect(trialOf(pkg('y', 'US$19.99', { introPrice: { ...freeWeek, periodUnit: 'DAY', periodNumberOfUnits: 3 } }))).toEqual({ n: 3, unit: 'day' });
    expect(trialOf(pkg('y', 'US$19.99', { introPrice: { ...freeWeek, periodUnit: 'MONTH', periodNumberOfUnits: 1 } }))).toEqual({ n: 1, unit: 'month' });
    // A cheaper first period is no free start.
    expect(trialOf(pkg('y', 'US$19.99', { introPrice: { ...freeWeek, price: 0.99, priceString: 'US$0.99' } }))).toBeNull();
    expect(trialOf(monthly)).toBeNull();
  });
  it('read Google Play\'s free start from the offer the store would apply', () => {
    const play = pkg('tr_pro:annual', 'US$19.99', { defaultOption: { freePhase: { billingPeriod: { unit: 'WEEK', value: 1, iso8601: 'P1W' } } } });
    expect(trialOf(play)).toEqual({ n: 7, unit: 'day' });
    expect(trialOf(pkg('tr_pro:annual', 'US$19.99', { defaultOption: { freePhase: null } }))).toBeNull();
  });
  it('drop the free start for an account that already used it, and never give the month one (owner decision 2026-12-25)', () => {
    expect(plansOf(offering(annual, monthly), { 'app.traceroutine.pro.annual': false })[0]?.trial).toBeNull();
    expect(plansOf(offering(annual, monthly), { 'app.traceroutine.pro.annual': true })[0]?.trial).toEqual({ n: 7, unit: 'day' });
    // Whatever the store's record says: an introductory week on the month, or Google Play's free phase on it.
    expect(plansOf(offering(annual, pkg('app.traceroutine.pro.monthly', 'US$2.99', { introPrice: freeWeek })))[1]).toEqual(PLANS[1]);
    expect(plansOf(offering(annual, pkg('tr_pro:monthly', 'US$2.99', { defaultOption: { freePhase: { billingPeriod: { unit: 'WEEK', value: 1 } } } })), { 'tr_pro:monthly': true })[1]?.trial).toBeNull();
  });
});

describe('how a purchase that did not go through ended', () => {
  it('backed out of, still to be confirmed by the store, or failed', () => {
    expect(failureOf({ userCancelled: true, code: '1' })).toEqual({ status: 'cancelled' });
    expect(failureOf({ code: '1' })).toEqual({ status: 'cancelled' });
    expect(failureOf({ code: 1 })).toEqual({ status: 'cancelled' });
    expect(failureOf({ code: '20' })).toEqual({ status: 'pending' });
    expect(failureOf({ code: '10', message: 'network' })).toEqual({ status: 'failed' });
    expect(failureOf(new Error('boom'))).toEqual({ status: 'failed' });
    expect(failureOf(undefined)).toEqual({ status: 'failed' });
  });
});

describe('what the Pro screen says Pro adds', () => {
  it('only what the build in hand has, and never a frequency', () => {
    expect(proBenefits({ ads: true, widget: true, health: true })).toEqual(['pro.benefitActivities', 'pro.benefitNoAds', 'pro.benefitTemplates', 'pro.benefitStats', 'pro.benefitShare', 'pro.benefitWidget', 'pro.benefitHealth']);
    expect(proBenefits({ ads: false, widget: false, health: false })).toEqual(['pro.benefitActivities', 'pro.benefitTemplates', 'pro.benefitStats', 'pro.benefitShare']);
    for (const dict of [en, es]) {
      for (const key of proBenefits({ ads: true, widget: true, health: true })) {
        const text = (dict.pro as Record<string, string>)[key.slice(4)];
        expect(text, key).toBeTruthy();
        expect(text).not.toMatch(/frequenc|frecuenc/i);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
// RevenueCat's SDK, as billing.ts calls it
// ---------------------------------------------------------------------------------------------------------

function fakeSdk(start: { info?: CustomerInfo; offering?: PurchasesOffering | null; eligible?: Record<string, number> | 'fails' } = {}) {
  const sdk = {
    calls: [] as string[],
    configured: [] as unknown[],
    info: start.info ?? customer({}),
    offering: start.offering === undefined ? offering(pkg('app.traceroutine.pro.annual', 'US$19.99', { introPrice: freeWeek }), pkg('app.traceroutine.pro.monthly', 'US$2.99')) : start.offering,
    eligible: start.eligible ?? { 'app.traceroutine.pro.annual': 2, 'app.traceroutine.pro.monthly': 3 },
    purchase: null as (() => Promise<{ customerInfo: CustomerInfo }>) | null,
    listeners: new Set<(info: CustomerInfo) => void>(),
    refuses: false,
  };
  const api = {
    configure: (options: unknown) => {
      if (sdk.refuses) throw new Error('Invalid API key');
      sdk.configured.push(options);
    },
    getCustomerInfo: async () => { sdk.calls.push('getCustomerInfo'); return sdk.info; },
    getOfferings: async () => { sdk.calls.push('getOfferings'); return { current: sdk.offering, all: {} }; },
    checkTrialOrIntroductoryPriceEligibility: async (ids: string[]) => {
      sdk.calls.push(`eligibility ${ids.join(',')}`);
      if (sdk.eligible === 'fails') throw new Error('offline');
      return Object.fromEntries(ids.map((id) => [id, { status: (sdk.eligible as Record<string, number>)[id] ?? 0, description: '' }]));
    },
    purchasePackage: async (p: PurchasesPackage) => { sdk.calls.push(`purchase ${p.product.identifier}`); return sdk.purchase!(); },
    restorePurchases: async () => { sdk.calls.push('restore'); return sdk.info; },
    addCustomerInfoUpdateListener: (l: (info: CustomerInfo) => void) => { sdk.listeners.add(l); },
    removeCustomerInfoUpdateListener: (l: (info: CustomerInfo) => void) => sdk.listeners.delete(l),
  };
  return { sdk, load: () => api as unknown as PurchasesSdk };
}
const proInfo = customer({ pro: { isActive: true, expirationDate: null, willRenew: false, periodType: 'NORMAL' } });

describe('the store behind RevenueCat (src/purchases/billing.ts)', () => {
  it('is configured with the key alone: no user id, no email, nothing of the routines', async () => {
    const { revenueCatBilling } = await import('./billing');
    const { sdk, load } = fakeSdk();
    expect(revenueCatBilling(KEYS.ios, 'pro', true, load)).not.toBeNull();
    expect(sdk.configured).toEqual([{ apiKey: KEYS.ios }]);
  });
  it('is none in a build without the SDK, or when the SDK refuses the key', async () => {
    const { revenueCatBilling } = await import('./billing');
    expect(revenueCatBilling(KEYS.ios, 'pro', true, () => null)).toBeNull();
    const { sdk, load } = fakeSdk();
    sdk.refuses = true;
    expect(revenueCatBilling(KEYS.ios, 'pro', true, load)).toBeNull();
    // The loader the tests and the web have is the default.
    expect(revenueCatBilling(KEYS.ios, 'pro', true)).toBeNull();
  });
  it('on the App Store asks whether the account can still start free; on Google Play it does not have to', async () => {
    const { revenueCatBilling } = await import('./billing');
    const apple = fakeSdk();
    expect(await revenueCatBilling(KEYS.ios, 'pro', true, apple.load)!.plans()).toEqual(PLANS);
    expect(apple.sdk.calls).toEqual(['getOfferings', 'eligibility app.traceroutine.pro.annual,app.traceroutine.pro.monthly']);
    const used = fakeSdk({ eligible: { 'app.traceroutine.pro.annual': 1 } });
    expect((await revenueCatBilling(KEYS.ios, 'pro', true, used.load)!.plans())[0]).toEqual({ ...PLANS[0], trial: null });
    // An answer that cannot be had promises no free days: the store's own sheet then says more, never less.
    const unknown = fakeSdk({ eligible: { 'app.traceroutine.pro.annual': 0 } });
    expect((await revenueCatBilling(KEYS.ios, 'pro', true, unknown.load)!.plans())[0]?.trial).toBeNull();
    const down = fakeSdk({ eligible: 'fails' });
    expect((await revenueCatBilling(KEYS.ios, 'pro', true, down.load)!.plans())[0]?.trial).toBeNull();
    const play = fakeSdk({ offering: offering(pkg('tr_pro:annual', 'US$19.99', { defaultOption: { freePhase: { billingPeriod: { unit: 'WEEK', value: 1 } } } }), null) });
    expect(await revenueCatBilling(KEYS.android, 'pro', false, play.load)!.plans()).toEqual([{ id: 'annual', product: 'tr_pro:annual', price: 'US$19.99', trial: { n: 7, unit: 'day' } }]);
    expect(play.sdk.calls).toEqual(['getOfferings']);
  });
  it('has no plans when the store has no offering, or does not answer', async () => {
    const { revenueCatBilling } = await import('./billing');
    expect(await revenueCatBilling(KEYS.ios, 'pro', true, fakeSdk({ offering: null }).load)!.plans()).toEqual([]);
    const { load } = fakeSdk();
    const api = load()!;
    (api as unknown as { getOfferings: () => Promise<never> }).getOfferings = async () => { throw new Error('offline'); };
    expect(await revenueCatBilling(KEYS.ios, 'pro', true, () => api)!.plans()).toEqual([]);
  });
  it('buys the chosen plan\'s package and says how it ended', async () => {
    const { revenueCatBilling } = await import('./billing');
    const { sdk, load } = fakeSdk();
    const billing = revenueCatBilling(KEYS.ios, 'pro', true, load)!;
    sdk.purchase = async () => ({ customerInfo: customer({ pro: { isActive: true, expirationDate: new Date(2027, 0, 25, 12).toISOString(), willRenew: true, periodType: 'NORMAL' } }) });
    expect(await billing.buy('monthly')).toEqual({ status: 'owned', owned: MONTH });
    expect(sdk.calls).toContain('purchase app.traceroutine.pro.monthly');
    // Paid, the entitlement not there yet: the store confirms it later.
    sdk.purchase = async () => ({ customerInfo: customer({}) });
    expect(await billing.buy('annual')).toEqual({ status: 'pending' });
    expect(sdk.calls).toContain('purchase app.traceroutine.pro.annual');
    sdk.purchase = async () => { throw Object.assign(new Error('cancelled'), { userCancelled: true, code: '1' }); };
    expect(await billing.buy('annual')).toEqual({ status: 'cancelled' });
    sdk.purchase = async () => { throw Object.assign(new Error('pending'), { code: '20' }); };
    expect(await billing.buy('annual')).toEqual({ status: 'pending' });
    sdk.purchase = async () => { throw new Error('store problem'); };
    expect(await billing.buy('annual')).toEqual({ status: 'failed' });
    // A plan the store no longer offers cannot be bought.
    sdk.offering = offering(null, null);
    expect(await billing.buy('annual')).toEqual({ status: 'failed' });
  });
  it('restores what the store account bought, or says it has nothing', async () => {
    const { revenueCatBilling } = await import('./billing');
    const { sdk, load } = fakeSdk();
    const billing = revenueCatBilling(KEYS.ios, 'pro', true, load)!;
    expect(await billing.restore()).toEqual({ status: 'none' });
    sdk.info = proInfo;
    expect(await billing.restore()).toEqual({ status: 'owned', owned: FOREVER });
    expect(await billing.owned()).toEqual(FOREVER);
  });
  it('tells what the account owns each time the store\'s answer changes, until it is stopped', async () => {
    const { revenueCatBilling } = await import('./billing');
    const { sdk, load } = fakeSdk();
    const heard: (Owned | null)[] = [];
    const stopListening = revenueCatBilling(KEYS.ios, 'pro', true, load)!.listen((owned) => heard.push(owned));
    sdk.listeners.forEach((l) => l(proInfo));
    sdk.listeners.forEach((l) => l(customer({})));
    expect(heard).toEqual([FOREVER, null]);
    stopListening();
    expect(sdk.listeners.size).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------------------
// The app with and without the purchase
// ---------------------------------------------------------------------------------------------------------

describe('a build that sells nothing (no key): what every build was before the purchase', () => {
  it.each(['ios', 'android'] as const)('on %s never asks for the SDK, has no Pro and no plans', async (os) => {
    const { store, service, owned, appStore, limits } = await launch({ os });
    expect(store.made).toEqual([]);
    expect(store.asked).toBe(0);
    await comeBack();
    await service.loadPlans();
    expect(store.made).toEqual([]);
    expect(service.shopNow().plans).toEqual([]);
    expect(await service.buyPro('annual')).toEqual({ status: 'failed' });
    expect(await service.restorePro()).toEqual({ status: 'failed' });
    expect(owned.hasPro()).toBe(false);
    expect(appStore.getState().pro).toBe(false);
    expect(sent).toEqual([]);
    // iOS says nothing about Pro; Android keeps the card that is live on Google Play, leading to Settings.
    expect(limits.showsPro(os)).toBe(os === 'android');
    expect(limits.proRoute(os)).toBe('/(tabs)/settings');
  });
  it('ignores a kept "has Pro" it could never take back (a build with a key was installed before)', async () => {
    disk.settings = { pro: '1' };
    const { owned, appStore } = await launch({ os: 'android', fresh: false });
    expect(owned.hasPro()).toBe(false);
    expect(appStore.getState().pro).toBe(false);
  });
  it('the repository\'s own keys: what they say is what the app does', async () => {
    const config = await import('./config');
    config.setKeysForTests(null);
    for (const os of ['ios', 'android'] as const) expect(config.sellsPro(os)).toBe(config.revenueCatKey(os, config.BUILD_KEYS) !== null);
  });
});

describe('a build that sells Pro', () => {
  it.each(['ios', 'android'] as const)('on %s configures the store once, with that platform\'s key, and asks what the account owns', async (os) => {
    const { store, limits, owned } = await launch({ os, keys: KEYS });
    expect(store.made).toEqual([[KEYS[os], 'pro', os === 'ios']]);
    expect(store.asked).toBe(1);
    expect(owned.hasPro()).toBe(false);
    // The app may talk about Pro, and "About Pro" leads to the Pro screen.
    expect(limits.showsPro(os)).toBe(true);
    expect(limits.proRoute(os)).toBe('/pro');
    await comeBack();
    expect(store.made).toHaveLength(1);
    expect(store.asked).toBe(2);
  });

  it('an account that owns Pro has it from the launch: no limit, and it is kept for the next one', async () => {
    const { appStore, owned, entitlements, limits } = await launch({ os: 'ios', keys: KEYS, store: fakeStore({ owned: YEAR }) });
    expect(owned.hasPro()).toBe(true);
    expect(appStore.getState().pro).toBe(true);
    expect(disk.settings.pro).toBe('1');
    expect(entitlements.proAccess('ios')).toBe('open');
    for (const a of some(7)) {
      expect(limits.passesActiveLimit(appStore.getState().activities, a, TODAY), a.id).toBe(false);
      appStore.upsertActivity(a);
    }
    expect(appStore.createActivities(some(3, 'b'))).toBe(true);
    expect(appStore.activeCount()).toBe(10);
  });

  it('without Pro the limit is the one it was: 5 active, the sixth refused', async () => {
    const { appStore, limits, entitlements } = await launch({ os: 'ios', keys: KEYS });
    for (const a of some(5)) appStore.upsertActivity(a);
    expect(limits.passesActiveLimit(appStore.getState().activities, activity('sixth'), TODAY)).toBe(true);
    expect(appStore.createActivities([activity('sixth')])).toBe(false);
    // Where Pro is sold, an iPhone draws the locked entries as Android does.
    expect(entitlements.proAccess('ios')).toBe('locked');
    expect(limits.freeLimitPrompt('ios')).toEqual({
      title: 'settings.freeLimitTitle',
      body: 'settings.freeLimitBodySold',
      buttons: [{ label: 'editor.cancel', goTo: null }, { label: 'settings.freeLimitArchive', goTo: '/(tabs)/settings' }, { label: 'settings.freeLimitPro', goTo: '/pro' }],
    });
  });

  it('holds with no network: the next launch has Pro before the store answers, and when it never does', async () => {
    await launch({ os: 'android', keys: KEYS, store: fakeStore({ owned: FOREVER }) });
    expect(disk.settings.pro).toBe('1');
    const { owned, appStore, store } = await launch({ os: 'android', keys: KEYS, fresh: false, store: fakeStore({ offline: true }) });
    expect(store.asked).toBe(1);
    expect(owned.hasPro()).toBe(true);
    expect(appStore.getState().pro).toBe(true);
    expect(disk.settings.pro).toBe('1');
  });

  it('ends when the store says so, at the next return to the app, and takes nothing away', async () => {
    const { appStore, owned, store, limits } = await launch({ os: 'ios', keys: KEYS, store: fakeStore({ owned: YEAR }) });
    for (const a of some(8)) appStore.upsertActivity(a);
    store.owned = null; // the year ended, or was refunded
    await comeBack();
    expect(owned.hasPro()).toBe(false);
    expect(appStore.getState().pro).toBe(false);
    expect(disk.settings.pro).toBe('0');
    // Every activity is still there and still active; only one more is refused.
    expect(appStore.activeCount()).toBe(8);
    expect(appStore.getState().activities.every((a) => !a.archived)).toBe(true);
    expect(limits.passesActiveLimit(appStore.getState().activities, activity('ninth'), TODAY)).toBe(true);
    expect(limits.passesActiveLimit(appStore.getState().activities, { ...appStore.getState().activities[0]!, name: 'Renamed' }, TODAY)).toBe(false);
    expect((await launch({ os: 'ios', keys: KEYS, fresh: false })).owned.hasPro()).toBe(false);
  });

  it('follows the store while the app is open: a renewal that failed, a payment confirmed late', async () => {
    const { appStore, store, service } = await launch({ os: 'android', keys: KEYS });
    const seen: boolean[] = [];
    const unsubscribe = appStore.subscribe(() => seen.push(appStore.getState().pro));
    store.tell(YEAR);
    expect(appStore.getState().pro).toBe(true);
    expect(service.shopNow().owned).toEqual(YEAR);
    store.tell(null);
    expect(appStore.getState().pro).toBe(false);
    unsubscribe();
    expect(seen).toEqual([true, false]);
  });

  it('a purchase turns Pro on at once, the screens told, and sends which plan and nothing else', async () => {
    const { appStore, store, service, owned } = await launch({ os: 'android', keys: KEYS });
    let told = 0;
    appStore.subscribe(() => { told += 1; });
    store.nextBuy = { status: 'owned', owned: { ...YEAR, trial: true } };
    expect(await service.buyPro('annual')).toEqual({ status: 'owned', owned: { ...YEAR, trial: true } });
    expect(store.buys).toEqual(['annual']);
    expect(owned.hasPro()).toBe(true);
    expect(appStore.getState().pro).toBe(true);
    expect(told).toBe(1);
    expect(disk.settings.pro).toBe('1');
    expect(sent).toEqual([['purchase_started', { plan: 'annual' }], ['purchase_completed', { plan: 'annual', trial: true }]]);
    const { sanitize } = await import('../analytics');
    expect(sanitize('purchase_completed', { plan: 'annual', trial: true, price: 'US$19.99', product: 'app.traceroutine.pro.annual' })).toEqual({ plan: 'annual', trial: true });
  });

  it('a purchase backed out of, failed or still to be confirmed changes nothing', async () => {
    const { appStore, store, service } = await launch({ os: 'ios', keys: KEYS });
    for (const outcome of [{ status: 'cancelled' }, { status: 'failed' }, { status: 'pending' }] as Outcome[]) {
      store.nextBuy = outcome;
      expect(await service.buyPro('monthly')).toEqual(outcome);
      expect(appStore.getState().pro).toBe(false);
    }
    expect(disk.settings.pro).toBeUndefined();
    expect(sent.map(([event]) => event)).toEqual(['purchase_started', 'purchase_started', 'purchase_started']);
    // The pending one is confirmed later: the store says so, and Pro turns on by itself.
    store.tell(FOREVER);
    expect(appStore.getState().pro).toBe(true);
  });

  it('a restore brings Pro back on a new phone, and says so when the account has none', async () => {
    const { appStore, store, service } = await launch({ os: 'ios', keys: KEYS });
    expect(await service.restorePro()).toEqual({ status: 'none' });
    expect(appStore.getState().pro).toBe(false);
    expect(sent).toEqual([]);
    store.nextRestore = { status: 'owned', owned: FOREVER };
    expect(await service.restorePro()).toEqual({ status: 'owned', owned: FOREVER });
    expect(appStore.getState().pro).toBe(true);
    expect(disk.settings.pro).toBe('1');
    expect(sent).toEqual([['purchase_restored', undefined]]);
  });

  it('gives the Pro screen the store\'s plans, nothing while it is asked and none when it does not answer', async () => {
    const { service, store } = await launch({ os: 'ios', keys: KEYS });
    expect(service.shopNow().plans).toBeNull();
    const asking = service.loadPlans();
    expect(service.shopNow().plans).toBeNull();
    await asking;
    expect(service.shopNow().plans).toEqual(PLANS);
    store.plans = [];
    await service.loadPlans();
    expect(service.shopNow().plans).toEqual([]);
  });

  it('with the SDK missing from the build sells nothing it cannot deliver: no plans, no purchase', async () => {
    const none = fakeStore();
    const { service, owned } = await launch({ os: 'android', keys: KEYS, store: { ...none, make: () => null as unknown as Billing } });
    await service.loadPlans();
    expect(service.shopNow().plans).toEqual([]);
    expect(await service.buyPro('annual')).toEqual({ status: 'failed' });
    expect(owned.hasPro()).toBe(false);
  });
});

describe('what was bought is the phone\'s, not the data\'s', () => {
  it('Delete all data keeps it', async () => {
    const { appStore, owned } = await launch({ os: 'ios', keys: KEYS, store: fakeStore({ owned: FOREVER }) });
    appStore.upsertActivity(activity('read'));
    await appStore.clearAll();
    expect(disk.settings.pro).toBe('1');
    expect(owned.hasPro()).toBe(true);
    expect(appStore.getState().pro).toBe(true);
    expect((await launch({ os: 'ios', keys: KEYS, fresh: false, store: fakeStore({ offline: true }) })).owned.hasPro()).toBe(true);
  });
  it('a backup carries none of it, and its Replace keeps the phone\'s', async () => {
    const { appStore, owned } = await launch({ os: 'android', keys: KEYS, store: fakeStore({ owned: YEAR }) });
    const backup = appStore.snapshot();
    expect(Object.keys(backup.settings)).not.toContain('pro');
    expect(JSON.stringify(backup)).not.toMatch(/"pro"/);
    await appStore.importSnapshot({ activities: some(7), logs: [], settings: { pro: '0' } }, 'replace');
    expect(disk.settings.pro).toBe('1');
    expect(owned.hasPro()).toBe(true);
    // With Pro the import brings in all seven active (TR-161 archives the ones past the limit only without it).
    expect(appStore.activeCount()).toBe(7);
  });
  it('someone without Pro cannot get it from a backup that says so', async () => {
    const { appStore, owned } = await launch({ os: 'android', keys: KEYS });
    expect(await appStore.importSnapshot({ activities: some(7), logs: [], settings: { pro: '1' } }, 'replace')).toBe(2);
    expect(owned.hasPro()).toBe(false);
    expect(disk.settings.pro).toBeUndefined();
    expect(appStore.activeCount()).toBe(5);
  });
});

describe('a QA build\'s demo store (traceroutine://qa/seed …&store=demo)', () => {
  const seed = (extra: Partial<QaSeed> = {}): QaSeed => ({ today: '2026-08-26', lang: 'en', data: 'sample', pro: false, ...extra });

  it('the link names it, and only by that word', async () => {
    const { readQaSeed } = await import('../navigation/qaSeed');
    expect(readQaSeed('traceroutine://qa/seed?today=2026-08-26&lang=en&store=demo')?.store).toBe('demo');
    expect(readQaSeed('traceroutine://qa/seed?today=2026-08-26&lang=en')?.store).toBeUndefined();
    expect(readQaSeed('traceroutine://qa/seed?today=2026-08-26&lang=en&store=real')?.store).toBeUndefined();
  });
  it('sells from a made-up catalogue that no one could take for a store\'s, charges nothing and is forgotten at the next launch', async () => {
    const { appStore, service, config, owned, limits, store } = await launch({ os: 'ios', qaBuild: true });
    await appStore.seedForQa(seed({ store: 'demo' }));
    expect(config.demoStoreOn()).toBe(true);
    expect(limits.showsPro('ios')).toBe(true);
    expect(limits.proRoute('ios')).toBe('/pro');
    await service.loadPlans();
    const { DEMO_PLANS } = await import('./demo');
    expect(service.shopNow().plans).toEqual(DEMO_PLANS);
    for (const plan of DEMO_PLANS) expect(plan.price).toMatch(/^DEMO /);
    expect(store.made).toEqual([]); // RevenueCat is never asked
    expect(await service.buyPro('monthly')).toEqual({ status: 'owned', owned: { until: '2099-12-31', renews: true, trial: false, manageUrl: null } });
    expect(owned.hasPro()).toBe(true);
    expect(appStore.getState().pro).toBe(true);
    expect(disk.settings.pro).toBeUndefined();
    const next = await launch({ os: 'ios', qaBuild: true, fresh: false });
    expect(next.owned.hasPro()).toBe(false);
    expect(next.config.demoStoreOn()).toBe(false);
  });
  it('a seed without it turns it off again, and forgets what it "sold"', async () => {
    const { appStore, service, config, owned, limits } = await launch({ os: 'android', qaBuild: true });
    await appStore.seedForQa(seed({ store: 'demo' }));
    await service.buyPro('annual');
    expect(owned.hasPro()).toBe(true);
    await appStore.seedForQa(seed());
    expect(config.demoStoreOn()).toBe(false);
    expect(owned.hasPro()).toBe(false);
    expect(appStore.getState().pro).toBe(false);
    expect(limits.proRoute('android')).toBe('/(tabs)/settings');
    await service.loadPlans();
    expect(service.shopNow()).toEqual({ plans: [], owned: null });
  });
  it('no store build takes it', async () => {
    const { appStore, config, limits } = await launch({ os: 'ios' });
    await appStore.seedForQa(seed({ store: 'demo', pro: true }));
    config.setDemoStoreForQa(true);
    expect(config.demoStoreOn()).toBe(false);
    expect(limits.showsPro('ios')).toBe(false);
  });
});
