/**
 * PostHog sink (TR-77). Configured through EXPO_PUBLIC_POSTHOG_KEY / EXPO_PUBLIC_POSTHOG_HOST;
 * with no key, and always on iOS v1 (`analyticsAllowed`), the app keeps the console sink and sends nothing.
 */
import { PostHog } from 'posthog-react-native';
import { Platform } from 'react-native';
import { setAnalyticsSink, type Props, type Sink } from './index';
import { analyticsAllowed } from './policy';

let client: PostHog | null = null;

/** PostHog rejects `undefined` values; drop them. */
const json = (props?: Props): Record<string, string | number | boolean | null> | undefined =>
  props ? Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined)) as Record<string, string | number | boolean | null> : undefined;

export function initPostHog(): PostHog | null {
  const key = process.env.EXPO_PUBLIC_POSTHOG_KEY;
  const host = process.env.EXPO_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com';
  if (!analyticsAllowed(Platform.OS) || !key || client) return client;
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
    setOptOut: (value) => { void (value ? client?.optOut() : client?.optIn()); },
    setUserProperties: (props) => { void client?.register(json(props) ?? {}); },
  };
  setAnalyticsSink(sink);
  return client;
}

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
