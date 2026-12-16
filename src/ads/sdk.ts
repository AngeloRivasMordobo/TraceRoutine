/**
 * The Google Mobile Ads SDK where there is none: the web, and the tests (Vitest reads this file). Phones get
 * `sdk.native.ts`, which Metro picks for iOS and Android. With no SDK nothing about ads is ever drawn or asked for.
 */
import type * as GoogleMobileAds from 'react-native-google-mobile-ads';

export type AdsModule = typeof GoogleMobileAds;

export function loadAdsSdk(): AdsModule | null {
  return null;
}
