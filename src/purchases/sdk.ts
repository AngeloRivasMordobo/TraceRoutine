/**
 * RevenueCat's SDK where there is none: the web, and the tests (Vitest reads this file). Phones get `sdk.native.ts`,
 * which Metro picks for iOS and Android. With no SDK nothing is ever sold.
 */
import type Purchases from 'react-native-purchases';

/** The SDK's one object, with `configure`, `getOfferings` and the rest as static methods. */
export type PurchasesSdk = typeof Purchases;

export function loadPurchases(): PurchasesSdk | null {
  return null;
}
