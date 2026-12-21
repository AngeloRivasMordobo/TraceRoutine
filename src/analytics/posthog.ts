/**
 * PostHog sink (TR-77). Configured through EXPO_PUBLIC_POSTHOG_KEY / EXPO_PUBLIC_POSTHOG_HOST;
 * with no key, and always on iOS v1 (`analyticsAllowed`), the app keeps the console sink and sends nothing.
 *
 * Nor does it start with the usage-stats switch off (TR-163): as it starts, PostHog asks its servers for the
 * project's settings and feature flags whatever its own opt-out says. Turned back on, the switch starts it at once.
 * Turned off, it drops what PostHog had queued and not sent yet, which PostHog's own opt-out would still send.
 */
import { PostHog, PostHogPersistedProperty } from 'posthog-react-native';
import { Platform } from 'react-native';
import { isAnalyticsOptedOut, onAnalyticsOptOut, setAnalyticsSink, type Props, type Sink } from './index';
import { analyticsAllowed } from './policy';

let client: PostHog | null = null;
/** Whether the app has asked for PostHog in this run, which it does once the store has read the switch. */
let asked = false;

/** PostHog rejects `undefined` values; drop them. */
const json = (props?: Props): Record<string, string | number | boolean | null> | undefined =>
  props ? Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined)) as Record<string, string | number | boolean | null> : undefined;

export function initPostHog(): PostHog | null {
  asked = true;
  const key = process.env.EXPO_PUBLIC_POSTHOG_KEY;
  const host = process.env.EXPO_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com';
  if (!analyticsAllowed(Platform.OS) || !key || client || isAnalyticsOptedOut()) return client;
  client = new PostHog(key, {
    host,
    captureAppLifecycleEvents: false, // we only send our named events
    disableGeoip: true,
    flushAt: 10,
    flushInterval: 30_000,
    defaultOptIn: true,
  });
  void client.register({ platform: Platform.OS });
  const sink: Sink = {
    track: (event, props) => { client?.capture(event, json(props)); },
    setOptOut: (value) => {
      if (!value) {
        void client?.optIn();
        return;
      }
      // optOut() only stops new captures: what PostHog had queued and not sent yet would still go, at its 30 s timer,
      // at the next change of the app's state (posthog-react-native flushes at each), in a reminder's background task,
      // or offline once the network is back (TR-163). Shutting it down would send it too. Dropped first, so optOut()
      // writes the emptied queue to the phone with its own flag.
      client?.setPersistedProperty(PostHogPersistedProperty.Queue, null);
      void client?.optOut();
    },
    setUserProperties: (props) => { void client?.register(json(props) ?? {}); },
  };
  setAnalyticsSink(sink);
  return client;
}

// The switch turned back on starts PostHog, if this run asked for it while the switch kept it from starting.
onAnalyticsOptOut((optedOut) => {
  if (!optedOut && asked) initPostHog();
});

/**
 * Sends what PostHog has queued, waiting `withinMs` at most when given: a reminder's background task ends when this
 * resolves (src/reminders/backgroundTask.android.ts), and offline PostHog retries for most of a minute. A send that
 * fails or takes longer leaves the events in PostHog's queue, which it keeps on the phone for the next start.
 */
export async function flushAnalytics(withinMs?: number): Promise<void> {
  const flushing = (client?.flush() ?? Promise.resolve()).catch(() => {});
  if (withinMs === undefined) return flushing;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([flushing, new Promise<void>((resolve) => (timer = setTimeout(resolve, withinMs)))]);
  clearTimeout(timer);
}
