/**
 * When the phone's health store is read (TR-101): once the app has loaded, on each return to the foreground, every few
 * minutes while it is on screen (a watch hands a workout over some minutes late), and as soon as an activity is linked
 * or the day changes. Nothing runs in the background. Each check reads only the metrics of linked activities, and only
 * while one of their days is still open; with none it loads no library at all.
 *
 * Nothing here is sent anywhere: no event, no reading, no error. A library that is missing or a read that fails leaves
 * the day as it was, for the next check.
 */
import { appStore } from '../store/appStore';
import type { AppStateEvents } from '../store/midnight';
import { healthAccess, HEALTH_BUILD } from './flag';
import { dayKey, healthLogs, toRead, type HealthView } from './health';
import { loadHealthStore } from './native';
import type { HealthStore } from './store';

/** Between two checks while the app stays on screen. */
export const CHECK_EVERY_MS = 5 * 60_000;

const view = (): HealthView => ({ ...appStore.getState(), undone: appStore.healthUndone() });

/** Reads what the linked activities are waiting for and logs what it confirms. */
async function check(load: () => Promise<HealthStore | null>): Promise<void> {
  const days = toRead(view());
  if (!days.length) return;
  const store = await load();
  if (!store) return;
  const readings = new Map<string, number>();
  for (const metric of new Set(days.map((d) => d.metric))) {
    // Asked about in the editor, as the activity is linked. A check never brings the system's question up by itself,
    // and HealthKit refuses to be read before it.
    if ((await store.status(metric).catch(() => 'unavailable')) !== 'ready') continue;
    for (const day of days) {
      if (day.metric !== metric) continue;
      const reading = await store.read(day).catch(() => null);
      if (reading !== null) readings.set(dayKey(day), reading);
    }
  }
  // On the state as it is by now: the user may have tapped a day, or unlinked an activity, while it was read.
  const logs = healthLogs(view(), readings);
  if (logs.length) await appStore.logFromHealth(logs);
}

/**
 * Starts the checks and returns what stops them. `os` is `Platform.OS` and `appState` React Native's `AppState`, passed
 * in as `watchMidnight` takes it. A build without the health link starts nothing. iOS can start the app in the background
 * for a reminder's Done (TR-151): the first check then waits for the app to be opened.
 */
export function watchHealth(os: string, appState: AppStateEvents & { currentState?: string }, load: () => Promise<HealthStore | null> = loadHealthStore): () => void {
  if (!HEALTH_BUILD) return () => {};
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;
  let again = false;
  let stopped = false;
  const clear = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  /** One check at a time: one asked for meanwhile runs after it, once. */
  const run = async () => {
    if (stopped || healthAccess(os) !== 'open') return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      await check(load).catch(() => {});
    } while (again && !stopped);
    running = false;
  };
  const start = () => {
    void run();
    clear();
    timer = setInterval(() => void run(), CHECK_EVERY_MS);
  };
  if (appState.currentState !== 'background') start();
  const subscription = appState.addEventListener('change', (state) => (state === 'active' ? start() : clear()));
  // An activity linked (the editor saves it) or a new day. The logs change on every tap, and no check hangs on them.
  let { activities, today } = appStore.getState();
  const unsubscribe = appStore.subscribe(() => {
    const now = appStore.getState();
    if (now.activities === activities && now.today === today) return;
    ({ activities, today } = now);
    void run();
  });
  return () => {
    stopped = true;
    subscription.remove();
    unsubscribe();
    clear();
  };
}
