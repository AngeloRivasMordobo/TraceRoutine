/**
 * The store, as the app asks it (TR-96): the one file that calls RevenueCat's SDK. Everything it answers is already in
 * the app's own terms (src/purchases/model.ts), and nothing it does throws: a store that cannot be reached answers
 * with no plans, or with a purchase that failed.
 *
 * No account: the SDK is configured with the key alone, so RevenueCat keeps an anonymous id of its own on the phone,
 * and what was bought comes back on another phone through the store account ("Restore purchases"). Nothing of the
 * routines is ever handed to it: no name, no attribute, no email.
 */
import type { CustomerInfo, PurchasesOffering } from 'react-native-purchases';
import { failureOf, ownedOf, plansOf, type Outcome, type Owned, type Plan, type PlanId } from './model';
import { loadPurchases, type PurchasesSdk } from './sdk';

export interface Billing {
  /** What the account owns now, from the SDK's copy on the phone when there is no network. Null: nothing. Throws when it cannot tell. */
  owned(): Promise<Owned | null>;
  /** The plans to offer, the year first. Empty when the store did not answer or has none of them. */
  plans(): Promise<Plan[]>;
  buy(id: PlanId): Promise<Outcome>;
  restore(): Promise<Outcome>;
  /** Told what the account owns each time the store's answer changes: a renewal, an expiry, a refund, a purchase confirmed late. */
  listen(heard: (owned: Owned | null) => void): () => void;
}

/** The App Store's answer that this account can still take a product's free start. Any other answer, or none: it cannot. */
const ELIGIBLE = 2;

/**
 * The store behind RevenueCat for a build with `key`, or null: no SDK in this build, or one that refused the key.
 * `ios` says whether the store has to be asked if the account can still take a free start (the App Store; Google Play
 * only lists an offer the account can take).
 */
export function revenueCatBilling(key: string, entitlement: string, ios: boolean, load: () => PurchasesSdk | null = loadPurchases): Billing | null {
  const sdk = load();
  if (!sdk) return null;
  try {
    sdk.configure({ apiKey: key });
  } catch {
    return null;
  }

  const offering = async (): Promise<PurchasesOffering | null> => (await sdk.getOfferings()).current;

  /** Per product, whether its free start still applies. On a failed check every free start is left out: the store's own sheet then says more than the screen, never less. */
  const freeStarts = async (current: PurchasesOffering): Promise<Record<string, boolean>> => {
    const products = [current.annual, current.lifetime].flatMap((pkg) => (pkg ? [pkg.product.identifier] : []));
    if (!ios) return {};
    try {
      const answers = await sdk.checkTrialOrIntroductoryPriceEligibility(products);
      return Object.fromEntries(products.map((id) => [id, answers[id]?.status === ELIGIBLE]));
    } catch {
      return Object.fromEntries(products.map((id) => [id, false]));
    }
  };

  const ended = (info: CustomerInfo, otherwise: Outcome): Outcome => {
    const owned = ownedOf(info, entitlement);
    return owned ? { status: 'owned', owned } : otherwise;
  };

  return {
    async owned() {
      return ownedOf(await sdk.getCustomerInfo(), entitlement);
    },
    async plans() {
      try {
        const current = await offering();
        return current ? plansOf(current, await freeStarts(current)) : [];
      } catch {
        return [];
      }
    },
    async buy(id) {
      try {
        const pkg = (await offering())?.[id];
        if (!pkg) return { status: 'failed' };
        // Paid, with the entitlement not there yet: the store confirms it later, and the listener hears it.
        return ended((await sdk.purchasePackage(pkg)).customerInfo, { status: 'pending' });
      } catch (error) {
        return failureOf(error);
      }
    },
    async restore() {
      try {
        return ended(await sdk.restorePurchases(), { status: 'none' });
      } catch (error) {
        return failureOf(error);
      }
    },
    listen(heard) {
      const listener = (info: CustomerInfo) => heard(ownedOf(info, entitlement));
      sdk.addCustomerInfoUpdateListener(listener);
      return () => {
        sdk.removeCustomerInfoUpdateListener(listener);
      };
    },
  };
}
