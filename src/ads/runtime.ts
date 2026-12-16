/**
 * The SDK at run time (TR-165): which banner unit this build asks for, Google's consent message (UMP) and the SDK's
 * start, and the "Ad privacy" form. The rules are in policy.ts and config.ts; this file only talks to the SDK.
 *
 * Consent is gathered the first time a banner is about to load, never at launch: nobody sees Google's message during
 * onboarding, and a production build without its IDs never shows it. Google shows it only where the law asks for it
 * (the EEA, the UK, Switzerland). With no consent, or no answer, the SDK is not started and no ad is requested.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { bannerUnitFor } from './config';
import { MAX_AD_CONTENT_RATING } from './policy';
import { loadAdsSdk, type AdsModule } from './sdk';

/** What the runtime needs from the SDK: just these calls, so a test can stand in for it. */
export type AdsSdk = Pick<AdsModule, 'AdsConsent' | 'MaxAdContentRating' | 'AdsConsentPrivacyOptionsRequirementStatus'> & {
  default: () => Pick<ReturnType<AdsModule['default']>, 'setRequestConfiguration' | 'initialize'>;
};

export interface AdsDeps {
  /** The banner unit this build asks for, or null for none. */
  unit: () => string | null;
  sdk: () => AdsSdk | null;
}

/** This build's banner unit: app.config.js writes which kind of build it is into `extra.adsBuild`. */
export const bannerUnit = (): string | null => bannerUnitFor(Constants.expoConfig?.extra?.adsBuild, Platform.OS);

const live: AdsDeps = { unit: bannerUnit, sdk: loadAdsSdk };

/** Whether this build can show a banner at all: a unit for this platform, and the SDK linked. */
export function adsSupported(deps: AdsDeps = live): boolean {
  return deps.unit() !== null && deps.sdk() !== null;
}

let ready: Promise<boolean> | null = null;

/**
 * Consent, then the SDK's start, once per session. False (and asked again next time) when the build has no unit,
 * Google's message could not be shown and no earlier answer allows ads, the person did not consent, or the SDK failed.
 */
export function ensureAdsReady(deps: AdsDeps = live): Promise<boolean> {
  if (!ready) {
    const attempt = startAds(deps);
    ready = attempt;
    void attempt.then((ok) => {
      if (!ok && ready === attempt) ready = null;
    });
  }
  return ready;
}

async function startAds(deps: AdsDeps): Promise<boolean> {
  const sdk = deps.unit() ? deps.sdk() : null;
  if (!sdk) return false;
  let canRequestAds = false;
  try {
    canRequestAds = (await sdk.AdsConsent.gatherConsent()).canRequestAds;
  } catch {
    // Offline, or no message published in AdMob: an answer given in an earlier session still counts (Google's advice).
    try {
      canRequestAds = (await sdk.AdsConsent.getConsentInfo()).canRequestAds;
    } catch {
      canRequestAds = false;
    }
  }
  if (!canRequestAds) return false;
  try {
    // PG at most. No child-directed or under-age flags: the app is not directed at children.
    await sdk.default().setRequestConfiguration({ maxAdContentRating: sdk.MaxAdContentRating[MAX_AD_CONTENT_RATING] });
    await sdk.default().initialize();
    return true;
  } catch {
    return false;
  }
}

/** Settings shows "Ad privacy" only where Google says the person must be able to change their answer. */
export async function adsPrivacyOptionsRequired(deps: AdsDeps = live): Promise<boolean> {
  const sdk = adsSupported(deps) ? deps.sdk() : null;
  if (!sdk) return false;
  try {
    const info = await sdk.AdsConsent.requestInfoUpdate();
    return info.privacyOptionsRequirementStatus === sdk.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
  } catch {
    return false;
  }
}

/** Google's form to change the answer. The next banner asks again whether ads may be requested. */
export async function showAdsPrivacyOptions(deps: AdsDeps = live): Promise<void> {
  const sdk = adsSupported(deps) ? deps.sdk() : null;
  if (!sdk) return;
  try {
    await sdk.AdsConsent.showPrivacyOptionsForm();
  } finally {
    ready = null;
  }
}

/** Tests only: forget this session's start. */
export function resetAdsRuntimeForTests(): void {
  ready = null;
}
