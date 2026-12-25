/**
 * The ads rules (TR-165, owner decision 2026-12-13): one non-personalised banner at the end of Today and of Stats,
 * nothing before onboarding, nothing on Today opened from a reminder, consent before the first request, no request
 * at all from a production build without its AdMob IDs, Google's test units in every other build, nothing on the web.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import admob from './admob.json';
import { bannerUnitFor, isAppId, isUnitId, PUBLISHER_ID, SAMPLE_APP_IDS, TEST_BANNER_UNITS, type AdmobIds } from './config';
import { AD_PLACEMENTS, adRequestOptions, BANNER_MAX_HEIGHT, bannerAllowed, bannerArmed, isAdFree, MAX_AD_CONTENT_RATING, NON_PERSONALIZED_ONLY, type BannerGate } from './policy';
import { adReportMailto } from './report';
import type { AdsDeps } from './runtime';
import * as entitlements from '../store/entitlements';

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.1', extra: {} } } }));
const runtime = await import('./runtime');
const { loadAdsSdk } = await import('./sdk');

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const require = createRequire(import.meta.url);

/** TraceRoutine's AdMob apps and banner units, created in AdMob on 2026-12-13 (publisher pub-6638143136001664). */
const TRACEROUTINE: AdmobIds = {
  appIds: { android: 'ca-app-pub-6638143136001664~3225713848', ios: 'ca-app-pub-6638143136001664~4570905903' },
  bannerUnits: { android: 'ca-app-pub-6638143136001664/2156174757', ios: 'ca-app-pub-6638143136001664/4073705746' },
};
/** A made-up set of the same publisher, so the rules are tested apart from the real IDs. */
const REAL: AdmobIds = {
  appIds: { android: 'ca-app-pub-6638143136001664~1234567890', ios: 'ca-app-pub-6638143136001664~0987654321' },
  bannerUnits: { android: 'ca-app-pub-6638143136001664/1111111111', ios: 'ca-app-pub-6638143136001664/2222222222' },
};
const EMPTY: AdmobIds = { appIds: { android: '', ios: '' }, bannerUnits: { android: '', ios: '' } };

describe('which banner unit a build asks for', () => {
  it("keeps the production IDs in one file: TraceRoutine's apps and banner units, under Mordobo's publisher", () => {
    expect(PUBLISHER_ID).toBe('pub-6638143136001664');
    expect(admob.production).toEqual(TRACEROUTINE);
    for (const os of ['android', 'ios'] as const) {
      expect(isAppId(admob.production.appIds[os]), os).toBe(true);
      expect(isUnitId(admob.production.bannerUnits[os]), os).toBe(true);
    }
  });
  it("asks a production build for TraceRoutine's own banner unit on each platform", () => {
    expect(bannerUnitFor('production', 'android')).toBe(TRACEROUTINE.bannerUnits.android);
    expect(bannerUnitFor('production', 'ios')).toBe(TRACEROUTINE.bannerUnits.ios);
  });
  it('asks for no ad at all from a production build without its IDs, on either platform', () => {
    for (const os of ['android', 'ios']) {
      expect(bannerUnitFor('production', os, EMPTY)).toBeNull();
      // A unit without its App ID (the build would carry Google's sample one), or an App ID without its unit: none.
      expect(bannerUnitFor('production', os, { ...EMPTY, bannerUnits: REAL.bannerUnits })).toBeNull();
      expect(bannerUnitFor('production', os, { ...EMPTY, appIds: REAL.appIds })).toBeNull();
    }
  });
  it('asks for the real unit in production once both IDs of that platform are there', () => {
    expect(bannerUnitFor('production', 'android', REAL)).toBe(REAL.bannerUnits.android);
    expect(bannerUnitFor('production', 'ios', REAL)).toBe(REAL.bannerUnits.ios);
  });
  it('never asks for a real unit from a development, preview or QA build: Google\'s test banners only', () => {
    expect(bannerUnitFor('test', 'android', REAL)).toBe(TEST_BANNER_UNITS.android);
    expect(bannerUnitFor('test', 'ios', REAL)).toBe(TEST_BANNER_UNITS.ios);
    expect(TEST_BANNER_UNITS.ios.startsWith('ca-app-pub-3940256099942544/')).toBe(true);
    expect(TEST_BANNER_UNITS.android.startsWith('ca-app-pub-3940256099942544/')).toBe(true);
  });
  it('asks for none on the web, or where the build does not say what it is (Expo Go, the tests)', () => {
    expect(bannerUnitFor('production', 'web', REAL)).toBeNull();
    expect(bannerUnitFor('test', 'web', REAL)).toBeNull();
    expect(bannerUnitFor(undefined, 'ios', REAL)).toBeNull();
    expect(bannerUnitFor('staging', 'android', REAL)).toBeNull();
  });
  it("takes Google's sample IDs and test units for test IDs, never for this publisher's", () => {
    expect(isAppId(SAMPLE_APP_IDS.ios)).toBe(false);
    expect(isAppId(SAMPLE_APP_IDS.android)).toBe(false);
    expect(isUnitId(TEST_BANNER_UNITS.ios)).toBe(false);
    expect(isAppId(REAL.appIds.ios)).toBe(true);
    expect(isUnitId(REAL.bannerUnits.android)).toBe(true);
    expect(isUnitId(REAL.appIds.android)).toBe(false); // an App ID where a unit goes
  });
});

describe('what the native config carries (app.config.js)', () => {
  type Plugin = [string, Record<string, unknown>];
  type Config = (ctx: { config: Record<string, unknown> }) => { plugins: (string | Plugin)[]; extra: Record<string, unknown> };
  const configPath = join(root, 'app.config.js');
  const admobPath = join(root, 'src/ads/admob.json');
  /** app.config.js resolved for an EAS profile, with admob.json's production IDs replaced by `ids` if given. */
  const resolve = (profile: string | undefined, ids?: AdmobIds) => {
    const before = process.env.EAS_BUILD_PROFILE;
    if (profile === undefined) delete process.env.EAS_BUILD_PROFILE;
    else process.env.EAS_BUILD_PROFILE = profile;
    const real = require(admobPath) as typeof admob;
    try {
      if (ids) {
        delete require.cache[configPath];
        require.cache[admobPath]!.exports = { ...real, production: ids };
      }
      const config = require(configPath) as Config;
      return config({ config: { plugins: [], extra: { eas: { projectId: 'x' } } } });
    } finally {
      if (ids) {
        require.cache[admobPath]!.exports = real;
        delete require.cache[configPath];
      }
      if (before === undefined) delete process.env.EAS_BUILD_PROFILE;
      else process.env.EAS_BUILD_PROFILE = before;
    }
  };
  const adsPlugin = (out: ReturnType<typeof resolve>) => out.plugins.find((p): p is Plugin => Array.isArray(p) && p[0] === 'react-native-google-mobile-ads')?.[1];

  it("gives the production build TraceRoutine's App IDs, and every other build Google's sample ones", () => {
    const production = adsPlugin(resolve('production'));
    expect(production?.androidAppId).toBe(TRACEROUTINE.appIds.android);
    expect(production?.iosAppId).toBe(TRACEROUTINE.appIds.ios);
    for (const profile of ['qa', 'preview', 'development', undefined]) {
      const plugin = adsPlugin(resolve(profile));
      expect(plugin?.androidAppId, profile).toBe(SAMPLE_APP_IDS.android);
      expect(plugin?.iosAppId, profile).toBe(SAMPLE_APP_IDS.ios);
    }
  });
  it("still gives a production build an App ID without its IDs, so the SDK never closes the app: Google's sample one", () => {
    for (const ids of [EMPTY, { ...TRACEROUTINE, bannerUnits: { android: '', ios: '' } }]) {
      const plugin = adsPlugin(resolve('production', ids));
      expect(plugin?.androidAppId).toBe(SAMPLE_APP_IDS.android);
      expect(plugin?.iosAppId).toBe(SAMPLE_APP_IDS.ios);
    }
    expect(adsPlugin(resolve('production'))?.iosAppId, 'admob.json is back').toBe(TRACEROUTINE.appIds.ios);
  });
  it('tells the app which kind of build it is, and keeps the rest of extra', () => {
    expect(resolve('production').extra).toEqual({ eas: { projectId: 'x' }, adsBuild: 'production' });
    expect(resolve('qa').extra.adsBuild).toBe('test');
    expect(resolve(undefined).extra.adsBuild).toBe('test');
  });
  it("asks for no App Tracking Transparency prompt, and lists Google's SKAdNetwork identifiers", () => {
    const plugin = adsPlugin(resolve('production')) ?? {};
    expect(plugin).not.toHaveProperty('userTrackingUsageDescription');
    const items = plugin.skAdNetworkItems as string[];
    expect(items[0]).toBe('cstr6suwn9.skadnetwork');
    expect(items.length).toBeGreaterThanOrEqual(40);
    expect(items.every((id) => /^[a-z0-9]{10}\.skadnetwork$/.test(id))).toBe(true);
    expect(new Set(items).size).toBe(items.length);
    expect(plugin.delayAppMeasurementInit).toBe(true);
  });
});

describe('the rules of a banner', () => {
  const open: BannerGate = { supported: true, onboarded: true, focused: true, fromReminder: false };

  it('has two places, Today and Stats, one banner each, never taller than 80', () => {
    expect(AD_PLACEMENTS).toEqual(['today', 'stats']);
    expect(BANNER_MAX_HEIGHT).toBe(80);
    expect(bannerAllowed('today', open)).toBe(true);
    expect(bannerAllowed('stats', open)).toBe(true);
  });
  it('asks for nothing before onboarding is complete, or where the build has no banner', () => {
    expect(bannerAllowed('today', { ...open, onboarded: false })).toBe(false);
    expect(bannerAllowed('stats', { ...open, onboarded: false })).toBe(false);
    expect(bannerAllowed('today', { ...open, supported: false })).toBe(false);
  });
  it("keeps Today's banner away while a reminder opened Today, and only Today's", () => {
    expect(bannerAllowed('today', { ...open, fromReminder: true })).toBe(false);
    expect(bannerAllowed('stats', { ...open, fromReminder: true })).toBe(true);
  });
  it('asks for an ad only while its screen is on show, then keeps it while the tab is in the background', () => {
    expect(bannerAllowed('stats', { ...open, focused: false })).toBe(false);
    expect(bannerArmed(false, 'stats', { ...open, focused: false })).toBe(false); // the editor over a tab never seen
    expect(bannerArmed(false, 'stats', open)).toBe(true);
    expect(bannerArmed(true, 'stats', { ...open, focused: false })).toBe(true); // back from the editor: no new request
    expect(bannerArmed(true, 'today', { ...open, focused: false, fromReminder: true })).toBe(false); // a reminder takes it away
    expect(bannerArmed(true, 'today', { ...open, onboarded: false })).toBe(false); // Delete all data, onboarding again
  });
  it('turns ads off with Pro, and with nothing else: no store build has Pro until it is sold (TR-96)', () => {
    expect(isAdFree()).toBe(false);
    const pro = vi.spyOn(entitlements, 'hasPro').mockReturnValue(true);
    try {
      expect(isAdFree()).toBe(true);
      for (const placement of AD_PLACEMENTS) {
        expect(bannerAllowed(placement, open)).toBe(false);
        expect(bannerArmed(true, placement, open)).toBe(false); // one already shown goes away
      }
    } finally {
      pro.mockRestore();
    }
    for (const placement of AD_PLACEMENTS) expect(bannerAllowed(placement, open)).toBe(true);
  });
});

describe('every request', () => {
  it('asks for non-personalised ads and carries nothing of the routines', () => {
    expect(NON_PERSONALIZED_ONLY).toBe(true);
    expect(adRequestOptions()).toEqual({ requestNonPersonalizedAdsOnly: true });
  });
  it('lets Google serve ads up to PG, which is why the App Store rating is raised to 13+', () => {
    expect(MAX_AD_CONTENT_RATING).toBe('PG');
    const declarations = JSON.parse(read('store/app-store/app-store-declarations.json')).declarations as { ageRatingOverride: string };
    expect(declarations.ageRatingOverride).toBe('13+');
  });
  it('is made only by the banner: no interstitial, rewarded or app-open ad anywhere in the app', () => {
    const code = ['src/ui/AdSlot.tsx', 'src/ads/runtime.ts', 'app/(tabs)/index.tsx', 'app/(tabs)/stats.tsx', 'app/(tabs)/settings.tsx', 'app/_layout.tsx'].map(read).join('\n');
    expect(code).not.toMatch(/InterstitialAd|RewardedAd|RewardedInterstitialAd|AppOpenAd/);
    expect(read('src/ui/AdSlot.tsx')).toContain('requestOptions={adRequestOptions()}');
  });
  it('is placed after everything Today and Stats show, and on no other screen', () => {
    const today = read('app/(tabs)/index.tsx');
    const footer = today.slice(today.indexOf('ListFooterComponent='), today.indexOf('<ToastHost />'));
    // The last thing of the list's footer, after "Coming up": below every row, never between two of them.
    expect(footer.indexOf('<AdSlot placement="today" />')).toBeGreaterThan(footer.indexOf('today.comingUp'));
    expect(footer.slice(footer.indexOf('<AdSlot placement="today" />')).replace(/\s+/g, '')).toBe('<AdSlotplacement="today"/>}</>}/>');
    expect(today.indexOf('<AdSlot')).toBe(today.lastIndexOf('<AdSlot'));
    const stats = read('app/(tabs)/stats.tsx');
    expect(stats.indexOf('<AdSlot placement="stats" />')).toBeGreaterThan(stats.indexOf('stats.tooEarlyTrend'));
    for (const screen of ['app/(tabs)/month.tsx', 'app/editor.tsx', 'app/onboarding.tsx', 'app/first-activity.tsx', 'app/(tabs)/settings.tsx', 'src/ui/LogSheet.tsx']) {
      expect(read(screen), screen).not.toContain('<AdSlot');
    }
  });
});

describe('consent and the SDK at run time', () => {
  type Sdk = NonNullable<ReturnType<NonNullable<AdsDeps['sdk']>>>;
  const make = (consent: { gather?: () => Promise<{ canRequestAds: boolean }>; info?: () => Promise<{ canRequestAds: boolean }> }) => {
    const calls: string[] = [];
    const sdk = {
      AdsConsent: {
        gatherConsent: consent.gather ?? (async () => ({ canRequestAds: true })),
        getConsentInfo: consent.info ?? (async () => ({ canRequestAds: false })),
        requestInfoUpdate: async () => ({ privacyOptionsRequirementStatus: 'REQUIRED' }),
        showPrivacyOptionsForm: async () => {
          calls.push('form');
        },
      },
      MaxAdContentRating: { G: 'G', PG: 'PG', T: 'T', MA: 'MA' },
      AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: 'REQUIRED', NOT_REQUIRED: 'NOT_REQUIRED', UNKNOWN: 'UNKNOWN' },
      default: () => ({
        setRequestConfiguration: async (c: unknown) => {
          calls.push(`config ${JSON.stringify(c)}`);
        },
        initialize: async () => {
          calls.push('initialize');
          return [];
        },
      }),
    } as unknown as Sdk;
    return { calls, deps: (unit: string | null = TEST_BANNER_UNITS.ios): AdsDeps => ({ unit: () => unit, sdk: () => sdk }) };
  };
  beforeEach(() => runtime.resetAdsRuntimeForTests());

  it('gathers consent, then sets PG and starts the SDK, once a session', async () => {
    const { calls, deps } = make({});
    expect(await runtime.ensureAdsReady(deps())).toBe(true);
    expect(await runtime.ensureAdsReady(deps())).toBe(true);
    expect(calls).toEqual(['config {"maxAdContentRating":"PG"}', 'initialize']);
  });
  it('starts nothing and requests nothing without consent', async () => {
    const { calls, deps } = make({ gather: async () => ({ canRequestAds: false }) });
    expect(await runtime.ensureAdsReady(deps())).toBe(false);
    expect(calls).toEqual([]);
  });
  it("falls back to an earlier answer when Google's message cannot be shown (offline), and asks again next time", async () => {
    const offline = async () => {
      throw new Error('offline');
    };
    const earlierYes = make({ gather: offline, info: async () => ({ canRequestAds: true }) });
    expect(await runtime.ensureAdsReady(earlierYes.deps())).toBe(true);
    runtime.resetAdsRuntimeForTests();
    const noAnswer = make({ gather: offline });
    expect(await runtime.ensureAdsReady(noAnswer.deps())).toBe(false);
    expect(noAnswer.calls).toEqual([]);
    await Promise.resolve();
    const later = make({});
    expect(await runtime.ensureAdsReady(later.deps())).toBe(true); // not stuck on the failed attempt
  });
  it('never touches the SDK, nor shows a consent message, from a build without a banner unit', async () => {
    let gathered = false;
    const { calls, deps } = make({
      gather: async () => {
        gathered = true;
        return { canRequestAds: true };
      },
    });
    expect(runtime.adsSupported(deps(null))).toBe(false);
    expect(await runtime.ensureAdsReady(deps(null))).toBe(false);
    expect(await runtime.adsPrivacyOptionsRequired(deps(null))).toBe(false);
    await runtime.showAdsPrivacyOptions(deps(null));
    expect(gathered).toBe(false);
    expect(calls).toEqual([]);
  });
  it('shows "Ad privacy" only where Google says it is required, and opens its form', async () => {
    const { calls, deps } = make({});
    expect(await runtime.adsPrivacyOptionsRequired(deps())).toBe(true);
    await runtime.showAdsPrivacyOptions(deps());
    expect(calls).toEqual(['form']);
  });
  it('has no SDK and no unit in the tests and on the web, so the app draws no banner there', () => {
    expect(loadAdsSdk()).toBeNull();
    expect(runtime.bannerUnit()).toBeNull();
    expect(runtime.adsSupported()).toBe(false);
  });
});

describe('"Report this ad"', () => {
  const ad = { format: 'banner' as const, unitId: TEST_BANNER_UNITS.ios, responseId: 'resp-123', seenAt: Date.UTC(2026, 11, 13, 9, 41) };
  const decode = (url: string) => {
    const [address, query] = url.split('?');
    const params = new URLSearchParams(query);
    return { address, subject: params.get('subject'), body: params.get('body') ?? '' };
  };

  it('opens a mail to support with the ad, the app and the time, in the app\'s language', () => {
    const en = decode(adReportMailto(ad, { lang: 'en', appVersion: '1.0.1', platform: 'ios 26.5' }));
    expect(en.address).toBe('mailto:support@mordobo.com');
    expect(en.subject).toBe('Report an ad · TraceRoutine');
    expect(en.body).toContain('App: TraceRoutine 1.0.1 · ios 26.5');
    expect(en.body).toContain('Format: banner');
    expect(en.body).toContain(`Ad unit: ${TEST_BANNER_UNITS.ios}`);
    expect(en.body).toContain('Response id: resp-123');
    expect(en.body).toContain('Reported at: 2026-12-13 09:41 UTC');
    const es = decode(adReportMailto(ad, { lang: 'es', appVersion: '1.0.1', platform: 'android 35' }));
    expect(es.subject).toBe('Reportar un anuncio · TraceRoutine');
    expect(es.body).toContain('Formato: banner');
  });
  it('leaves out the response id when Google gave none, and never carries anything of the routines', () => {
    const body = decode(adReportMailto({ ...ad, responseId: null }, { lang: 'en', appVersion: '1.0.1', platform: 'ios' })).body;
    expect(body).not.toContain('Response id');
    expect(read('src/ads/report.ts')).not.toMatch(/appStore|activities|logs/);
  });
});
