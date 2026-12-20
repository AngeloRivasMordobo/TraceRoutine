/**
 * RevenueCat's SDK on a phone (TR-96), loaded the first time it is needed and only in a build that sells Pro
 * (src/purchases/config.ts): one without a key never reaches this. A build without the native module (Expo Go, a
 * development client built before the SDK came in) throws on load or has no module behind it: then there is no SDK,
 * and nothing is sold. The web and the tests read `sdk.ts`, which has none.
 */
import { NativeModules } from 'react-native';
import type Purchases from 'react-native-purchases';

export type PurchasesSdk = typeof Purchases;

let sdk: PurchasesSdk | null | undefined;

export function loadPurchases(): PurchasesSdk | null {
  if (sdk === undefined) {
    try {
      // Without its native module the library falls back to a web store made for Expo Go, which the app's keys do
      // not open: no native module, no SDK.
      if (!NativeModules.RNPurchases) throw new Error('RNPurchases is not linked');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      sdk = (require('react-native-purchases') as { default: PurchasesSdk }).default;
    } catch {
      sdk = null;
    }
  }
  return sdk;
}
