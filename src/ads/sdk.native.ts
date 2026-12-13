/**
 * The Google Mobile Ads SDK on a phone (TR-165), loaded the first time it is needed. A build without its native
 * module (Expo Go, a development client built before the SDK came in) throws on load: then there is no SDK, and no ad.
 * The web and the tests read `sdk.ts`, which has none.
 */
import type * as GoogleMobileAds from 'react-native-google-mobile-ads';

export type AdsModule = typeof GoogleMobileAds;

let sdk: AdsModule | null | undefined;

export function loadAdsSdk(): AdsModule | null {
  if (sdk === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      sdk = require('react-native-google-mobile-ads') as AdsModule;
    } catch {
      sdk = null;
    }
  }
  return sdk;
}
