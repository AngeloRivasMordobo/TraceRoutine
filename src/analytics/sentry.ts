/**
 * Sentry (TR-77): crashes and unhandled errors, nothing else. No PII (no breadcrumb that can name an activity,
 * `NAMED_CRUMBS`), no performance tracing (saves the free quota), and the same opt-out switch as analytics. Off on
 * iOS v1 (`analyticsAllowed`).
 *
 * It starts in two steps, so the switch is known before anything can leave the phone (TR-163). `initSentry` runs as
 * the root layout loads and sets Sentry up with no DSN: it sends nothing and starts no native SDK, and `wrapRoot` has a
 * client to report to. `startSentry` runs once the store has read the switch, and gives Sentry its DSN only when
 * analytics may run, the build carries one and the switch is on. Sentry used to get its DSN before the store had
 * loaded, so its native SDK started, and sent its sessions and the crash reports kept from an earlier run, whatever
 * the switch said. Turning the switch off closes Sentry at once, its native SDK with it (sessions, crash handlers);
 * turned back on, Sentry starts again at the next launch.
 */
import * as Sentry from '@sentry/react-native';
import { Platform } from 'react-native';
import { isAnalyticsOptedOut, onAnalyticsOptOut } from './index';
import { analyticsAllowed } from './policy';

/**
 * The breadcrumbs that can name an activity, kept out of every report (TR-163): console lines from our own dev logs,
 * and the taps `wrapRoot` records. Sentry.wrap puts the app in Sentry's touch boundary, which writes the tapped
 * control's accessibility label, or its text, into each tap's breadcrumb ("Touch event within element: Walk: mark as
 * done") and into a rage tap's (`ui.multiClick`), whatever `sendDefaultPii` says. Dropped here, they never reach the
 * native SDK either: it copies only the breadcrumbs this lets through.
 */
const NAMED_CRUMBS: ReadonlySet<string> = new Set(['console', 'touch', 'ui.multiClick']);

const options = (dsn: string | undefined): Sentry.ReactNativeOptions => ({
  dsn,
  enabled: !!dsn,
  environment: __DEV__ ? 'development' : 'production',
  sendDefaultPii: false,
  tracesSampleRate: 0,
  attachScreenshot: false,
  maxBreadcrumbs: 30,
  beforeSend: (event) => (isAnalyticsOptedOut() ? null : event),
  beforeBreadcrumb: (crumb) => (NAMED_CRUMBS.has(crumb.category ?? '') ? null : crumb),
});

/** Sentry with no DSN, as the root layout loads (app/_layout.tsx): it sends nothing until `startSentry`. */
export function initSentry(): void {
  Sentry.init(options(undefined));
}

let started = false;
/**
 * Gives Sentry its DSN, once the store has read the usage-stats switch (app/_layout.tsx): never on iOS v1, never
 * without a DSN in the build, never with the switch off. Once in a run of the app.
 */
export function startSentry(): void {
  const dsn = analyticsAllowed(Platform.OS) ? process.env.EXPO_PUBLIC_SENTRY_DSN : undefined;
  if (started || !dsn || isAnalyticsOptedOut()) return;
  started = true;
  Sentry.init(options(dsn));
}

// The switch turned off stops Sentry at once: the JavaScript client and the native SDK, with its sessions and crash handlers.
onAnalyticsOptOut((optedOut) => {
  if (optedOut && started) void Sentry.close();
});

export const wrapRoot = Sentry.wrap;
export const captureException = Sentry.captureException;
