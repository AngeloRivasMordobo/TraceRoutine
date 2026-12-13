/**
 * Which ad unit a build asks for (TR-165). Pure, so the rule is covered by tests; the app passes it what
 * app.config.js wrote into the build (`extra.adsBuild`) and the IDs of src/ads/admob.json.
 *
 * - A production build (`eas build --profile production`) asks for the banner unit of src/ads/admob.json, and only
 *   once that platform has both its App ID and its unit there: a real unit under Google's sample App ID is refused by
 *   Google, so with either missing the build requests no ad at all.
 * - Any other build (development, preview, qa, a local `expo run`) asks for Google's test banner of its platform,
 *   whatever admob.json holds: real ads are never requested from a phone that is testing the app.
 * - A build that does not say (Expo Go, the web, the tests) asks for none.
 */
import admob from './admob.json';

export type AdsBuild = 'production' | 'test';
export type AdPlatform = 'android' | 'ios';

/** The production IDs of each platform, as admob.json holds them ('' would mean none: that platform requests no ad). */
export interface AdmobIds {
  appIds: Record<AdPlatform, string>;
  bannerUnits: Record<AdPlatform, string>;
}

/** Google's sample App IDs: what a build without real IDs carries, so the SDK starts and serves only test ads. */
export const SAMPLE_APP_IDS: Record<AdPlatform, string> = {
  android: 'ca-app-pub-3940256099942544~3347511713',
  ios: 'ca-app-pub-3940256099942544~1458002511',
};

/** Google's test adaptive banner units (`TestIds.ADAPTIVE_BANNER` of each platform). */
export const TEST_BANNER_UNITS: Record<AdPlatform, string> = {
  android: 'ca-app-pub-3940256099942544/9214589741',
  ios: 'ca-app-pub-3940256099942544/2435281174',
};

/** The publisher every ID of this app belongs to (Mordobo's AdMob account); app-ads.txt on mordobo.com lists it. */
export const PUBLISHER_ID = admob.publisherId;

const APP_ID = /^ca-app-pub-(\d{16})~\d{10}$/;
const UNIT_ID = /^ca-app-pub-(\d{16})\/\d{10}$/;
const publisherDigits = PUBLISHER_ID.replace(/^pub-/, '');

/** An App ID of this publisher ("ca-app-pub-…~…"), not empty and not Google's sample one. */
export const isAppId = (id: string): boolean => APP_ID.exec(id)?.[1] === publisherDigits;
/** An ad unit ID of this publisher ("ca-app-pub-…/…"), not empty and not one of Google's test units. */
export const isUnitId = (id: string): boolean => UNIT_ID.exec(id)?.[1] === publisherDigits;

export const isAdPlatform = (os: string): os is AdPlatform => os === 'android' || os === 'ios';

/** The banner unit a build asks for on `os`, or null for none (see above). */
export function bannerUnitFor(build: unknown, os: string, ids: AdmobIds = admob.production): string | null {
  if (!isAdPlatform(os)) return null;
  if (build === 'test') return TEST_BANNER_UNITS[os];
  if (build !== 'production') return null;
  return isAppId(ids.appIds[os]) && isUnitId(ids.bannerUnits[os]) ? ids.bannerUnits[os] : null;
}

