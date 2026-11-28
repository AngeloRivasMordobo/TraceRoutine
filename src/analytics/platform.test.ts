/**
 * TR-77 on the first iOS release (owner decision, 2026-10-19): the App Store label is "Data Not
 * Collected", so PostHog and Sentry must stay off on iOS even when a key reaches the build. EAS
 * variables are per environment, not per platform, and the same `production` environment builds the
 * Google Play app, so a key added for Android would otherwise switch analytics on in the next iOS binary.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyticsAllowed } from './policy';

(globalThis as Record<string, unknown>).__DEV__ = false;

const root = fileURLToPath(new URL('../..', import.meta.url));
/** A file of the Sentry SDK the app ships, as built. */
const sentrySdk = (file: string) => readFileSync(join(root, 'node_modules/@sentry/react-native/dist/js', file), 'utf8');

const os = vi.hoisted(() => ({ OS: 'ios' }));
const posthog = vi.hoisted(() => ({ created: [] as string[] }));
const sentry = vi.hoisted(() => ({ init: vi.fn(), close: vi.fn(async () => {}) }));

vi.mock('react-native', () => ({ Platform: os }));
vi.mock('posthog-react-native', () => ({
  PostHog: class {
    constructor(key: string) { posthog.created.push(key); }
    register() { return Promise.resolve(); }
    capture() {}
    optIn() { return Promise.resolve(); }
    optOut() { return Promise.resolve(); }
    flush() { return Promise.resolve(); }
  },
}));
vi.mock('@sentry/react-native', () => ({ init: sentry.init, close: sentry.close, wrap: (c: unknown) => c, captureException: () => {} }));

const KEYS = ['EXPO_PUBLIC_POSTHOG_KEY', 'EXPO_PUBLIC_SENTRY_DSN'] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

/** A build that carries both keys, as one would if they were added to the EAS `production` environment. */
function buildWithKeys() {
  process.env.EXPO_PUBLIC_POSTHOG_KEY = 'phc_test';
  process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://key@o0.ingest.sentry.io/0';
}

beforeEach(() => {
  vi.resetModules(); // posthog.ts keeps its client per module instance
  posthog.created.length = 0;
  sentry.init.mockClear();
  sentry.close.mockClear();
});
/** Each `Sentry.init` given a DSN, by the DSN. */
const withDsn = () => sentry.init.mock.calls.map(([options]) => (options as { dsn?: string }).dsn).filter(Boolean);
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('analytics and crash reporting per platform', () => {
  it('are off on iOS and allowed elsewhere', () => {
    expect(analyticsAllowed('ios')).toBe(false);
    expect(analyticsAllowed('android')).toBe(true);
    expect(analyticsAllowed('web')).toBe(true);
  });
  it('never start PostHog on iOS, even with a key in the build', async () => {
    os.OS = 'ios';
    buildWithKeys();
    const { initPostHog } = await import('./posthog');
    expect(initPostHog()).toBeNull();
    expect(posthog.created).toEqual([]);
  });
  it('initialise Sentry disabled and with no DSN on iOS, even with one in the build', async () => {
    os.OS = 'ios';
    buildWithKeys();
    const { initSentry, startSentry } = await import('./sentry');
    initSentry();
    startSentry();
    expect(sentry.init).toHaveBeenCalledTimes(1);
    expect(sentry.init.mock.calls[0][0]).toMatchObject({ dsn: undefined, enabled: false });
  });
  it('still start both on Android when the keys are configured, as before, Sentry once the store has loaded', async () => {
    os.OS = 'android';
    buildWithKeys();
    const { initPostHog } = await import('./posthog');
    const { initSentry, startSentry } = await import('./sentry');
    expect(initPostHog()).not.toBeNull();
    expect(posthog.created).toEqual(['phc_test']);
    initSentry();
    startSentry();
    expect(sentry.init.mock.calls.at(-1)?.[0]).toMatchObject({ dsn: 'https://key@o0.ingest.sentry.io/0', enabled: true });
  });
  it('send nothing on Android either while no key is configured', async () => {
    os.OS = 'android';
    for (const k of KEYS) delete process.env[k];
    const { initPostHog } = await import('./posthog');
    const { initSentry, startSentry } = await import('./sentry');
    expect(initPostHog()).toBeNull();
    initSentry();
    startSentry();
    expect(sentry.init).toHaveBeenCalledTimes(1);
    expect(sentry.init.mock.calls[0][0]).toMatchObject({ enabled: false });
  });
});

describe('the usage-stats switch (TR-163)', () => {
  // With Settings → "Share anonymous usage stats" off, nothing may leave the phone. Sentry got its DSN as the root
  // layout loaded, before the store had read the switch: its native SDK started and sent its sessions, and the crash
  // reports it kept from an earlier run, whatever the switch said, and turning the switch off dropped only the
  // JavaScript events, until the next launch did it all again. PostHog, as it starts, asks its servers for the
  // project's settings and flags whatever its own opt-out says.
  /** An Android build with both keys, its analytics fresh, as a launch has them. */
  async function launch() {
    os.OS = 'android';
    buildWithKeys();
    return { ...(await import('./index')), ...(await import('./sentry')), ...(await import('./posthog')) };
  }

  it('sets Sentry up with no DSN as the root layout loads, and gives it one once the store has read the switch on', async () => {
    const app = await launch();
    app.initSentry();
    expect(sentry.init.mock.calls.map(([options]) => options)).toEqual([expect.objectContaining({ dsn: undefined, enabled: false })]);
    app.setAnalyticsOptOut(false); // what the store read
    app.startSentry();
    app.startSentry(); // once in a run
    expect(withDsn()).toEqual(['https://key@o0.ingest.sentry.io/0']);
    expect(sentry.init.mock.calls.at(-1)?.[0]).toMatchObject({ enabled: true, sendDefaultPii: false, tracesSampleRate: 0 });
  });
  it('closes Sentry, native SDK and all, the moment the switch is turned off, and starts it again only at the next launch', async () => {
    const app = await launch();
    app.initSentry();
    app.startSentry();
    app.setAnalyticsOptOut(true);
    expect(sentry.close).toHaveBeenCalledTimes(1); // in the same call: nothing waits for the next launch
    app.setAnalyticsOptOut(false);
    app.startSentry();
    expect(withDsn()).toHaveLength(1);
    expect(sentry.close).toHaveBeenCalledTimes(1);
    vi.resetModules(); // the next launch, with the switch on
    const next = await launch();
    next.initSentry();
    next.startSentry();
    expect(withDsn()).toHaveLength(2);
  });
  it('never gives Sentry its DSN in a launch with the switch off, and drops what its JavaScript sees', async () => {
    const app = await launch();
    app.initSentry();
    app.setAnalyticsOptOut(true); // what the store read
    app.startSentry();
    expect(withDsn()).toEqual([]);
    expect(sentry.close).not.toHaveBeenCalled(); // it never started
    const { beforeSend } = sentry.init.mock.calls[0][0] as { beforeSend: (event: object) => object | null };
    expect(beforeSend({ message: 'crash' })).toBeNull();
  });
  it('starts PostHog only with the switch on, and at once when it is turned back on', async () => {
    const app = await launch();
    app.setAnalyticsOptOut(false); // the store's load, before the root layout asks for PostHog: nothing starts yet
    expect(posthog.created).toEqual([]);
    app.setAnalyticsOptOut(true);
    expect(app.initPostHog()).toBeNull();
    expect(posthog.created).toEqual([]);
    app.setAnalyticsOptOut(false);
    expect(posthog.created).toEqual(['phc_test']);
    app.setAnalyticsOptOut(true); // the client stays, opted out
    app.setAnalyticsOptOut(false);
    expect(posthog.created).toEqual(['phc_test']);
  });
  it('starts neither on iOS, whatever the switch does', async () => {
    os.OS = 'ios';
    buildWithKeys();
    const app = { ...(await import('./index')), ...(await import('./sentry')), ...(await import('./posthog')) };
    app.initSentry();
    app.initPostHog();
    app.setAnalyticsOptOut(true);
    app.setAnalyticsOptOut(false);
    app.startSentry();
    expect(withDsn()).toEqual([]);
    expect(posthog.created).toEqual([]);
    expect(sentry.close).not.toHaveBeenCalled();
  });
  it('keeps no breadcrumb that can name an activity: a tap, a rage tap, a console line, with or without a DSN', async () => {
    // Sentry.wrap (wrapRoot, app/_layout.tsx) puts the app in Sentry's touch boundary, which records each tap as a
    // breadcrumb carrying the tapped control's accessibility label, or its text: Today's check reads "Walk: mark as
    // done", a Month day "Walk, Nov 3: done", and three quick taps add a rage tap with the same label. The next error
    // or crash sent the last 30 of them, activity names with them, also from the native SDK, which copies each one.
    const tap = sentrySdk('touchevents.js').match(/DEFAULT_BREADCRUMB_CATEGORY = '([^']+)'/)?.[1];
    const rageTap = sentrySdk('ragetap.js').match(/category: '([^']+)'/)?.[1];
    expect([tap, rageTap], "the categories of a tap's breadcrumb and a rage tap's, in the SDK").toEqual([expect.any(String), expect.any(String)]);
    const app = await launch();
    app.initSentry();
    app.setAnalyticsOptOut(false);
    app.startSentry();
    expect(withDsn()).toHaveLength(1);
    const label = 'Walk: mark as done';
    for (const [options] of sentry.init.mock.calls) {
      const { beforeBreadcrumb } = options as { beforeBreadcrumb: (crumb: object) => object | null };
      expect(beforeBreadcrumb({ category: tap, type: 'user', message: `Touch event within element: ${label}`, data: { path: [{ name: 'View', label }] } })).toBeNull();
      expect(beforeBreadcrumb({ category: rageTap, message: label, data: { clickCount: 3, node: { attributes: { 'sentry-label': label } }, path: [{ name: 'View', label }] } })).toBeNull();
      expect(beforeBreadcrumb({ category: 'console', message: '[analytics] complete' })).toBeNull();
      const request = { category: 'fetch', type: 'http', data: { method: 'POST', status_code: 200 } };
      expect(beforeBreadcrumb(request)).toBe(request);
    }
  });
  it('gives Sentry its DSN and starts PostHog only once the store has loaded (app/_layout.tsx)', () => {
    const layout = readFileSync(fileURLToPath(new URL('../../app/_layout.tsx', import.meta.url)), 'utf8');
    expect(layout).toMatch(/^initSentry\(\);$/m); // as the module loads, with no DSN
    // Only the QA seed's hand-over (TR-76, src/navigation/qaSeed.ts) may come before them: it sends nothing, and a seed
    // it holds is written only after this run, so both still start first thing once the store has loaded.
    expect(layout).toMatch(/void ensureStore\(__DEV__, Platform\.OS\)\.then\(async \(\) => \{\n(?:\s*\/\/[^\n]*\n)*(?:\s*stopSeeds = applyQaSeeds\(appStore\.seedForQa\);\n(?:\s*\/\/[^\n]*\n)*)?\s*startSentry\(\);\n\s*initPostHog\(\);/);
    expect(layout.match(/\bstartSentry\(/g)).toHaveLength(1);
    expect(layout.match(/\binitPostHog\(/g)).toHaveLength(1);
  });
});
