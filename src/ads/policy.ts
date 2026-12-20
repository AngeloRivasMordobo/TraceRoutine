/**
 * The ads rules (TR-165, owner decision 2026-12-13): pure, so each one is covered by tests.
 *
 * TraceRoutine shows one kind of ad, a small banner, in two places: at the end of Today, after everything its list
 * shows, and at the end of Stats. There is no full-screen ad (no interstitial, no app-open ad) and no rewarded video,
 * so no "Remove ads" offer either. The core loop takes a few seconds (open, tap the check), so the banner never sits
 * between the rows the user taps, and takes no space until an ad has loaded: nothing moves under a finger.
 *
 * Never on Month, the editor, onboarding, the first activity, the log and skip sheets, an import or Delete all data,
 * and never on Today while it was opened from a reminder, until the user leaves it. No ad is requested before
 * onboarding is complete.
 */

import { hasPro } from '../store/entitlements';

/** Where a banner goes. */
export type AdPlacement = 'today' | 'stats';
export const AD_PLACEMENTS: readonly AdPlacement[] = ['today', 'stats'];

/** The tallest the adaptive banner may be: about a short card, never more. */
export const BANNER_MAX_HEIGHT = 80;

/**
 * Non-personalised ads only, on every request: no ad is chosen from what Google knows about the person, so there is
 * no tracking and no App Tracking Transparency prompt (App Store "Tracking: No"; Play's advertising ID stays unused,
 * as app.json blocks it). Turning it off is a store declaration: App Privacy (tracking), the ATT prompt, Play's
 * advertising ID and the privacy policy change first (store/app-store/APP-STORE-CONNECT.md, `tracking`).
 */
export const NON_PERSONALIZED_ONLY = true;

/** What every ad request carries. Nothing of the person's routines ever goes into it: no keywords, no content URL. */
export function adRequestOptions(): { requestNonPersonalizedAdsOnly: boolean } {
  return { requestNonPersonalizedAdsOnly: NON_PERSONALIZED_ONLY };
}

/**
 * The most mature ads Google may serve: PG (most audiences, with parental guidance). Google's scale is G, PG, T, MA;
 * PG is why the App Store age rating goes from 4+ to 13+ (store/app-store/APP-STORE-CONNECT.md, §4).
 */
export const MAX_AD_CONTENT_RATING = 'PG' as const;

/**
 * Whether ads are off for this person right now: with Pro they are (TR-96, owner decision 2026-12-17). Every banner asks
 * this one function. A build that sells nothing has no Pro to buy, so everyone has the banner in it. There is no
 * rewarded video to turn it off.
 */
export function isAdFree(): boolean {
  return hasPro();
}

export interface BannerGate {
  /** The build has a banner unit for this platform (src/ads/config.ts) and the SDK is linked. */
  supported: boolean;
  /** Onboarding is complete. */
  onboarded: boolean;
  /** The screen is on show and has been since the ad was asked for (a tab in front, nothing pushed over it). */
  focused: boolean;
  /** Today was opened from a reminder and the user has not left it since. */
  fromReminder: boolean;
}

/** Whether a banner may be asked for in `placement` now. Consent is asked for after this, by the SDK runtime. */
export function bannerAllowed(placement: AdPlacement, gate: BannerGate): boolean {
  if (!gate.supported || !gate.onboarded || isAdFree()) return false;
  if (placement === 'today' && gate.fromReminder) return false;
  return gate.focused;
}

/**
 * Whether a banner's slot is mounted. It is first mounted (and the ad asked for) only while its screen is on show, so
 * no ad loads behind the first activity or the editor; once mounted it stays while its tab is merely in the
 * background, as the rest of a tab's content does, and is not asked for again each time the user comes back. Any
 * other gate closing (a reminder opening Today, onboarding again after Delete all data) takes it away.
 */
export function bannerArmed(wasArmed: boolean, placement: AdPlacement, gate: BannerGate): boolean {
  return bannerAllowed(placement, gate) || (wasArmed && bannerAllowed(placement, { ...gate, focused: true }));
}
