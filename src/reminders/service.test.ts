/**
 * Done and Minimum on a reminder (TR-151, TR-110): they log the day without opening the app, once, whichever way
 * the tap arrives (the listener, the response that launched the app, Android's background task), and the day's
 * reminder for that activity is planned no more. A tap on the body asks for Today (TR-152). Only the native modules
 * are replaced: the store, the planner and the texts are the app's own.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, type Activity, type Log } from '../engine';
import type { Persister } from '../data/persistence';

(globalThis as Record<string, unknown>).__DEV__ = false;

const DAY = '2026-11-21';
const DEFAULT = 'expo.modules.notifications.actions.DEFAULT';
type Listener = (response: unknown) => void;
type TaskExecutor = (body: { data: unknown }) => Promise<unknown>;

/** The notifications module as the app sees it: what it was asked to do, and the tap it gives at launch. */
const native = vi.hoisted(() => ({
  scheduled: [] as string[],
  /** Each cancel and schedule in the order asked, to see two plans never interleave. */
  ops: [] as string[],
  /** The category (the buttons) each scheduled notification was given. */
  categoryOf: {} as Record<string, string | undefined>,
  /** What each scheduled notification says and carries, and when it fires (ms). */
  contentOf: {} as Record<string, { title?: string; body?: string; data?: unknown; at: number }>,
  /** What the permission check waits on, to hold a plan back while it runs. */
  permissionGate: Promise.resolve(),
  dismissed: [] as string[],
  categories: [] as { id: string; titles: string[] }[],
  /** The name Android's channel was given, each time. */
  channels: [] as string[],
  tasks: [] as string[],
  taskFails: false,
  listeners: [] as Listener[],
  launch: null as unknown,
  cleared: 0,
  defined: {} as Record<string, TaskExecutor>,
  /** Notifications the native side refuses whatever their date, as iOS can refuse one. */
  refused: [] as string[],
  /** Runs once the old notifications are cancelled: the clock can move on while a plan is being scheduled. */
  afterCancel: () => {},
}));
/** The database: what it holds at launch and each log written to it, which `gate` can hold back. */
const disk = vi.hoisted(() => ({
  activities: [] as Activity[],
  logs: [] as Log[],
  /** Settings saved on top of those every launch here has (onboarded, no morning summary). */
  settings: {} as Record<string, string>,
  writes: [] as string[],
  /** The whole log each write carried: the database writes every column of the row. */
  rows: [] as Partial<Log>[],
  gate: Promise.resolve(),
}));
const analytics = vi.hoisted(() => ({ events: [] as string[] }));
/**
 * PostHog, as src/analytics/posthog.ts starts it: how many times posthog-react-native was loaded in this start of the
 * app's JavaScript, each client made, what it captured, its flushes and what they sent.
 */
const posthog = vi.hoisted(() => ({
  loaded: 0,
  created: [] as string[],
  captured: [] as string[],
  optedOut: [] as boolean[],
  /** What had been captured at each flush. */
  flushed: [] as string[][],
  /** What a flush waits on: a send that never ends (offline), or one that fails. */
  sending: Promise.resolve() as Promise<void>,
}));
/** posthog-react-native as a module that is loaded: each load counted. `start` registers it again for each start. */
const posthogModule = vi.hoisted(() => () => {
  posthog.loaded += 1;
  return {
    PostHog: class {
      constructor(key: string) { posthog.created.push(key); }
      register() { return Promise.resolve(); }
      capture(event: string, props?: object) { posthog.captured.push(`${event}:${JSON.stringify(props ?? {})}`); }
      optIn() { posthog.optedOut.push(false); return Promise.resolve(); }
      optOut() { posthog.optedOut.push(true); return Promise.resolve(); }
      flush() {
        posthog.flushed.push([...posthog.captured]);
        return posthog.sending;
      }
    },
  };
});
vi.mock('posthog-react-native', () => posthogModule());
/** The platform the app runs on, and each Android system toast (`ToastAndroid.show`) by its words. */
const rn = vi.hoisted(() => ({ OS: 'ios', toasts: [] as string[] }));

// Kept here rather than in the shared stand-ins: a mocked module outlives vi.resetModules(), this state does too.
vi.mock('react-native', async () => ({
  ...(await import('../test/nativeStubs')).reactNativeStub,
  Platform: { get OS() { return rn.OS; }, select: <T,>(o: Record<string, T>): T | undefined => o[rn.OS] ?? o.default },
  ToastAndroid: { SHORT: 0, LONG: 1, show: (message: string) => { rn.toasts.push(message); } },
}));
vi.mock('../i18n/device', () => ({ deviceLocaleTags: () => ['en-US'] }));
vi.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  getPermissionsAsync: async () => {
    await native.permissionGate;
    return { granted: true, canAskAgain: true };
  },
  requestPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
  setNotificationHandler: () => {},
  setNotificationChannelAsync: async (_id: string, { name }: { name: string }) => {
    native.channels.push(name);
    return null;
  },
  setNotificationCategoryAsync: async (id: string, actions: { buttonTitle: string }[]) => {
    native.categories.push({ id, titles: actions.map((a) => a.buttonTitle) });
    return null;
  },
  addNotificationResponseReceivedListener: (listener: Listener) => {
    native.listeners.push(listener);
    return { remove: () => {} };
  },
  getLastNotificationResponse: () => native.launch,
  clearLastNotificationResponse: () => {
    native.cleared += 1;
  },
  dismissNotificationAsync: async (id: string) => {
    native.dismissed.push(id);
  },
  registerTaskAsync: async (name: string) => {
    if (native.taskFails) throw new Error('no task manager');
    native.tasks.push(name);
    return null;
  },
  cancelAllScheduledNotificationsAsync: async () => {
    native.scheduled = [];
    native.ops.push('cancel');
    native.afterCancel();
  },
  scheduleNotificationAsync: async ({ identifier, content, trigger }: { identifier: string; content: { title?: string; body?: string; categoryIdentifier?: string; data?: unknown }; trigger: { date: Date } }) => {
    // As expo-notifications does natively: iOS refuses a date that has passed (its time interval must be over 0),
    // Android removes it and resolves.
    const passed = trigger.date.getTime() <= Date.now();
    if (native.refused.includes(identifier) || (passed && rn.OS === 'ios')) throw new Error('ERR_NOTIFICATIONS_FAILED_TO_SCHEDULE');
    if (passed) return identifier;
    native.scheduled.push(identifier);
    native.ops.push(identifier);
    native.categoryOf[identifier] = content.categoryIdentifier;
    native.contentOf[identifier] = { title: content.title, body: content.body, data: content.data, at: trigger.date.getTime() };
    return identifier;
  },
}));
vi.mock('expo-task-manager', () => ({
  defineTask: (name: string, executor: TaskExecutor) => {
    native.defined[name] = executor;
  },
}));
/** What the icon's shortcuts are told is due, by id, each time (TR-172): the module is native, and the task loads it. */
const icon = vi.hoisted(() => ({ due: [] as string[][], sheets: [] as string[] }));
vi.mock('../shortcuts/native', () => ({ shortcutsNative: { marks: () => '[]', publish: (_: unknown, due: string[]) => { icon.due.push(due); } } }));
vi.mock('../widget/native', () => ({ widgetNative: { marks: () => '[]', drop: () => {}, write: (sheet: string) => { icon.sheets.push(sheet); } } }));
vi.mock('../data/persistence', () => {
  const persister = (): Persister => ({
    load: async () => ({ activities: disk.activities, logs: disk.logs, settings: { onboarded: '1', morningSummary: '0', ...disk.settings } }),
    saveActivity: async () => {},
    deleteActivity: async () => {},
    setLog: async (activityId, date, state, extra) => {
      await disk.gate;
      disk.writes.push(`${activityId}|${date}|${state}`);
      disk.rows.push(extra ?? {});
    },
    setDailyNote: async () => {},
    setSetting: async () => {},
    saveRoutines: async () => {},
    clearAll: async () => {},
    importAll: async () => {},
  });
  return { createMemoryPersister: persister, createPersister: async () => persister() };
});

const gym: Activity = { id: 'gym', name: 'Gym', icon: 'barbell', color: 'sky', record: 'check', start: '2026-11-01', end: null, reminder: '09:00', freq: { type: 'daily' } };

/** A tap as the listener (or the launch read) gets it. */
const tap = (action: string, identifier = `act:gym:${DAY}`, data: object = { activityId: 'gym', date: DAY }) => ({ actionIdentifier: action, notification: { request: { identifier, content: { data } } } });

/**
 * The app as it starts on `os`, at 07:00 on DAY: fresh modules (the service and the store keep state), store loaded or
 * not. Its events go to `analytics.events`, or, with `sink` false, where the app itself sends them: nowhere until
 * PostHog starts.
 */
async function start(os: 'ios' | 'android', { loaded = true, sink = true } = {}) {
  vi.resetModules();
  // A mocked module outlives vi.resetModules(): registered again, posthog-react-native is loaded anew, and counted, in
  // this start, as the app loads it in a launch.
  vi.doMock('posthog-react-native', () => posthogModule());
  rn.OS = os;
  rn.toasts = [];
  const { setAnalyticsSink } = await import('../analytics');
  if (sink) setAnalyticsSink({ track: (event, props) => analytics.events.push(`${event}:${JSON.stringify(props ?? {})}`) });
  const store = await import('../store/appStore');
  const service = await import('./service');
  const responses = await import('./responses');
  const openRequest = await import('./openRequest');
  if (loaded) await store.bootstrapStore(false, os);
  return { ...store, ...service, ...responses, ...openRequest, toasts: rn.toasts };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DAY}T07:00:00`));
  Object.assign(native, { scheduled: [], ops: [], categoryOf: {}, contentOf: {}, permissionGate: Promise.resolve(), dismissed: [], categories: [], channels: [], tasks: [], taskFails: false, listeners: [], launch: null, cleared: 0, defined: {}, refused: [], afterCancel: () => {} });
  Object.assign(disk, { activities: [gym], logs: [], settings: {}, writes: [], rows: [], gate: Promise.resolve() });
  analytics.events = [];
  Object.assign(posthog, { loaded: 0, created: [], captured: [], optedOut: [], flushed: [], sending: Promise.resolve() });
});
afterEach(() => vi.useRealTimers());

describe('Done and Minimum on a reminder (TR-151)', () => {
  for (const os of ['ios', 'android'] as const) {
    it(`logs the day, says so once and plans that reminder no more (${os})`, async () => {
      const app = await start(os);
      await app.rescheduleReminders();
      expect(native.scheduled).toContain(`act:gym:${DAY}`);
      await app.handleResponse(app.fromListener(tap('done')));
      expect(app.logLookup(app.appStore.getState().logs)('gym', DAY)).toBe('done');
      expect(disk.writes).toEqual([`gym|${DAY}|done`]);
      expect(analytics.events.filter((e) => e.startsWith('complete'))).toEqual(['complete:{"source":"notification"}']);
      // The day's reminder for that activity is gone from the plan; the next days' stay.
      expect(native.scheduled).not.toContain(`act:gym:${DAY}`);
      expect(native.scheduled).toContain('act:gym:2026-11-22');
    });
  }
  it('dismisses the notification and shows the system toast on Android only', async () => {
    const android = await start('android');
    await android.handleResponse(android.fromListener(tap('min')));
    expect(native.dismissed).toEqual([`act:gym:${DAY}`]);
    expect(android.toasts).toEqual(['Gym: minimum']);
    native.dismissed = [];
    const ios = await start('ios');
    await ios.handleResponse(ios.fromListener(tap('done')));
    expect(native.dismissed).toEqual([]);
    expect(ios.toasts).toEqual([]);
  });
  it('says what was logged in the language of the app', async () => {
    const app = await start('android');
    app.appStore.setLang('es');
    await app.handleResponse(app.fromListener(tap('done')));
    expect(app.toasts).toEqual(['Gym: hecha']);
  });
  it('logs once when the same tap arrives twice (the task and the listener, with the app alive)', async () => {
    const app = await start('android');
    const response = app.fromListener(tap('done'));
    await Promise.all([app.handleResponse(response), app.handleResponse({ ...response })]);
    expect(disk.writes).toEqual([`gym|${DAY}|done`]);
    expect(app.toasts).toEqual(['Gym: done']);
    expect(analytics.events.filter((e) => e.startsWith('complete'))).toHaveLength(1);
  });
  it('resolves only once the database has the log, so a background run does not end before', async () => {
    let open = () => {};
    disk.gate = new Promise<void>((resolve) => (open = resolve));
    const app = await start('android');
    let done = false;
    const handling = app.handleResponse(app.fromListener(tap('done'))).then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(done).toBe(false);
    expect(disk.writes).toEqual([]);
    open();
    await handling;
    expect(disk.writes).toEqual([`gym|${DAY}|done`]);
  });
  it('logs nothing for an activity deleted since the reminder was planned, and takes the notification away', async () => {
    const app = await start('android');
    await app.handleResponse(app.fromListener(tap('done', `act:gone:${DAY}`, { activityId: 'gone', date: DAY })));
    expect(disk.writes).toEqual([]);
    expect(app.toasts).toEqual([]);
    expect(analytics.events).toEqual([]);
    expect(native.dismissed).toEqual([`act:gone:${DAY}`]);
  });
  it('takes the same reminder shown again later that day (its time changed) as a new tap', async () => {
    const app = await start('ios');
    const shownAt = (date: number) => ({ ...tap('done'), notification: { ...tap('done').notification, date } });
    await app.handleResponse(app.fromListener(shownAt(1000)));
    await app.handleResponse(app.fromListener(shownAt(1000))); // the same tap again
    await app.appStore.setLog('gym', DAY, null); // undone in Today
    await app.handleResponse(app.fromListener(shownAt(2000)));
    expect(disk.writes).toEqual([`gym|${DAY}|done`, `gym|${DAY}|null`, `gym|${DAY}|done`]);
  });
  it('only dismisses a tap for a day already logged that way (Android hands old taps to a new start)', async () => {
    disk.logs = [{ activityId: 'gym', date: DAY, state: 'done' }];
    const app = await start('android');
    await app.handleResponse(app.fromListener(tap('done')));
    expect(disk.writes).toEqual([]);
    expect(app.toasts).toEqual([]);
    expect(analytics.events).toEqual([]);
    expect(native.dismissed).toEqual([`act:gym:${DAY}`]);
  });
  it('replaces another state of the day with the one tapped', async () => {
    disk.logs = [{ activityId: 'gym', date: DAY, state: 'min' }];
    const app = await start('ios');
    await app.handleResponse(app.fromListener(tap('done')));
    expect(disk.writes).toEqual([`gym|${DAY}|done`]);
  });
  for (const os of ['ios', 'android'] as const) {
    it(`keeps the minutes logged that day when Done replaces the minimum, and Minimum replaces done (${os}, TR-44)`, async () => {
      disk.activities = [{ ...gym, id: 'read', name: 'Reading', record: 'minutes' }];
      disk.logs = [{ activityId: 'read', date: DAY, state: 'min', value: 10, note: 'Chapter 3' }];
      const app = await start(os);
      const reading = (action: string) => tap(action, `act:read:${DAY}`, { activityId: 'read', date: DAY });
      await app.handleResponse(app.fromListener(reading('done')));
      expect(app.appStore.getState().logs[`read|${DAY}`]).toMatchObject({ state: 'done', value: 10, note: 'Chapter 3' });
      expect(disk.rows).toEqual([expect.objectContaining({ state: 'done', value: 10, note: 'Chapter 3' })]);
      await app.handleResponse(app.fromListener(reading('min')));
      expect(app.appStore.getState().logs[`read|${DAY}`]).toMatchObject({ state: 'min', value: 10 });
      expect(disk.rows.at(-1)).toMatchObject({ state: 'min', value: 10 });
    });
  }
});

describe('the background task (Android, TR-151)', () => {
  it('loads the store when no screen has, then logs', async () => {
    const app = await start('android', { loaded: false });
    await import('./backgroundTask.android');
    const run = native.defined[app.RESPONSE_TASK];
    expect(run).toBeTypeOf('function');
    expect(app.appStore.getState().ready).toBe(false);
    const payload = { actionIdentifier: 'done', notification: { request: { identifier: `act:gym:${DAY}`, content: { dataString: JSON.stringify({ activityId: 'gym', date: DAY }) } } } };
    await run({ data: payload });
    expect(app.appStore.getState().ready).toBe(true);
    expect(disk.writes).toEqual([`gym|${DAY}|done`]);
    expect(app.toasts).toEqual(['Gym: done']);
    expect(native.dismissed).toEqual([`act:gym:${DAY}`]);
    expect(icon.due.at(-1), "the app icon's shortcuts stop offering it").toEqual([]);
    expect(JSON.parse(icon.sheets.at(-1) ?? '{}').days[0], 'the home-screen widget draws the day as logged (TR-91)').toMatchObject({ date: DAY, due: [] });
  });
  it('takes nothing that is not a tap', async () => {
    const app = await start('android', { loaded: false });
    await import('./backgroundTask.android');
    await native.defined[app.RESPONSE_TASK]({ data: { notification: null, data: { dataString: '{}' } } });
    expect(app.appStore.getState().ready).toBe(false);
    expect(disk.writes).toEqual([]);
  });
});

describe('what the background task counts (Android, TR-163)', () => {
  // A start with no screen draws no root layout, which is where PostHog starts: Done and Minimum logged there used to
  // reach no sink at all. The task starts PostHog itself, once the store has applied the usage-stats switch.
  const saved = process.env.EXPO_PUBLIC_POSTHOG_KEY;
  beforeEach(() => {
    process.env.EXPO_PUBLIC_POSTHOG_KEY = 'phc_test';
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.EXPO_PUBLIC_POSTHOG_KEY;
    else process.env.EXPO_PUBLIC_POSTHOG_KEY = saved;
  });
  const payload = (action: 'done' | 'min') => ({ actionIdentifier: action, notification: { request: { identifier: `act:gym:${DAY}`, content: { dataString: JSON.stringify({ activityId: 'gym', date: DAY }) } } } });
  /** The app's JavaScript started by a tap on a reminder's button, with no screen: the task's run, and the task file. */
  async function closedApp() {
    const app = await start('android', { loaded: false, sink: false });
    const task = await import('./backgroundTask.android');
    return { ...app, ...task, run: (action: 'done' | 'min') => native.defined[app.RESPONSE_TASK]({ data: payload(action) }) };
  }
  const counted = () => posthog.captured.filter((e) => /^(?:complete|minimum):/.test(e));

  for (const [action, event] of [['done', 'complete'], ['min', 'minimum']] as const) {
    it(`sends the listener's "${event}", with source "notification" alone, before its run ends`, async () => {
      const app = await closedApp();
      await app.run(action);
      expect(disk.writes).toEqual([`gym|${DAY}|${action}`]);
      expect(posthog.created).toEqual(['phc_test']);
      expect(counted()).toEqual([`${event}:{"source":"notification"}`]);
      // Sent, not left queued for the next start: the run flushed it.
      expect(posthog.flushed.at(-1)).toContain(`${event}:{"source":"notification"}`);
    });
  }
  it('starts PostHog once in a run, the one the screens may have started already', async () => {
    const app = await closedApp();
    await app.run('done');
    await app.run('min');
    expect(posthog.created).toEqual(['phc_test']);
    expect(counted()).toEqual(['complete:{"source":"notification"}', 'minimum:{"source":"notification"}']);
  });
  it('counts nothing for someone who turned usage stats off, starts no PostHog, and still logs the day', async () => {
    disk.settings = { analyticsOptOut: '1' };
    const app = await closedApp();
    await app.run('done');
    expect(disk.writes).toEqual([`gym|${DAY}|done`]);
    expect(posthog.captured).toEqual([]);
    expect(posthog.created).toEqual([]); // it would ask its servers for the project's settings as it starts
  });
  it('sends nothing in a build with no key, and logs the day as before', async () => {
    delete process.env.EXPO_PUBLIC_POSTHOG_KEY;
    const app = await closedApp();
    await expect(app.run('done')).resolves.toBeUndefined();
    expect(disk.writes).toEqual([`gym|${DAY}|done`]);
    expect(app.toasts).toEqual(['Gym: done']);
    expect(posthog.created).toEqual([]);
  });
  it('loads no posthog-react-native as the entry point loads the task file: only a run that can send loads it', async () => {
    // index.ts loads the task file first in every launch, before Expo Router. With PostHog's module imported at its top,
    // posthog-react-native loaded there in every launch, in a build with no key (every build today) too.
    const app = await closedApp();
    expect(posthog.loaded, 'loading the task file').toBe(0);
    await app.run('done');
    expect(posthog.loaded, 'a run on Android in a build with a key').toBe(1);
    expect(counted()).toEqual(['complete:{"source":"notification"}']);
  });
  it('loads no posthog-react-native in a run of a build with no key either', async () => {
    delete process.env.EXPO_PUBLIC_POSTHOG_KEY;
    const app = await closedApp();
    await app.run('done');
    await app.run('min');
    expect(disk.writes).toEqual([`gym|${DAY}|done`, `gym|${DAY}|min`]);
    expect(posthog.loaded).toBe(0);
  });
  it('ends its run when PostHog cannot send: a send that fails, and one that never ends, after the wait at most', async () => {
    posthog.sending = Promise.reject(new Error('offline'));
    posthog.sending.catch(() => {});
    const failing = await closedApp();
    await expect(failing.run('done')).resolves.toBeUndefined();
    // Offline, PostHog retries for most of a minute; the run waits FLUSH_WAIT_MS for it, then ends.
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${DAY}T07:00:00`));
    posthog.sending = new Promise<void>(() => {});
    const offline = await closedApp();
    let ended = false;
    const run = offline.run('min').then(() => (ended = true));
    await vi.advanceTimersByTimeAsync(offline.FLUSH_WAIT_MS - 1);
    expect(disk.writes.at(-1)).toBe(`gym|${DAY}|min`); // the day is logged meanwhile
    expect(ended).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await run;
    expect(ended).toBe(true);
  });
});

describe('configureNotifications', () => {
  it('registers the background task on Android, and carries on without one', async () => {
    const android = await start('android');
    await android.configureNotifications();
    expect(native.tasks).toEqual([android.RESPONSE_TASK]);
    native.tasks = [];
    native.taskFails = true;
    const failing = await start('android');
    await expect(failing.configureNotifications()).resolves.toBeUndefined();
    expect(native.categories).toHaveLength(2);
    native.taskFails = false;
    const ios = await start('ios');
    await ios.configureNotifications();
    expect(native.tasks).toEqual([]);
  });
  for (const os of ['ios', 'android'] as const) {
    it(`names the buttons in the language of the app, and again when it changes (${os}, TR-110)`, async () => {
      const app = await start(os);
      await app.configureNotifications();
      expect(native.categories).toEqual([{ id: 'activity', titles: ['Done', 'Minimum'] }]);
      app.appStore.setLang('es');
      await vi.waitFor(() => expect(native.categories.at(-1)).toEqual({ id: 'activity', titles: ['Hecha', 'Mínima'] }));
      // Android's channel, in its notification settings, follows too.
      expect(native.channels).toEqual(os === 'android' ? ['Reminders', 'Recordatorios'] : []);
      app.appStore.setThemeMode('light'); // any other change registers nothing
      app.appStore.setLang('es');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(native.categories).toHaveLength(2);
    });
  }
  it('logs a tap from the listener', async () => {
    const app = await start('ios');
    await app.configureNotifications();
    native.listeners.forEach((listener) => listener(tap('done')));
    await vi.waitFor(() => expect(disk.writes).toEqual([`gym|${DAY}|done`]));
  });
  it('on iOS, logs the Done that launched the app once, then clears it', async () => {
    native.launch = tap('done');
    const app = await start('ios');
    await app.configureNotifications();
    expect(disk.writes).toEqual([`gym|${DAY}|done`]);
    expect(native.cleared).toBe(1);
    // The listener can get the same tap: still one log.
    native.listeners.forEach((listener) => listener(tap('done')));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(disk.writes).toEqual([`gym|${DAY}|done`]);
    expect(analytics.events.filter((e) => e.startsWith('complete'))).toHaveLength(1);
  });
  describe('on iOS, taps that come before the data has loaded (TR-151)', () => {
    // iOS keeps one tap for getLastNotificationResponse, the latest, and tells only the listeners there are at
    // that moment: Gym's Done launched the app, and a second tap reaches the app while it is still loading its data.
    const read = (action: string) => tap(action, `act:read:${DAY}`, { activityId: 'read', date: DAY });
    async function launchThen(second: ReturnType<typeof tap>) {
      disk.activities = [gym, { ...gym, id: 'read', name: 'Read', reminder: '09:30' }];
      native.launch = tap('done');
      const app = await start('ios', { loaded: false });
      native.launch = second;
      native.listeners.forEach((listener) => listener(second));
      expect(disk.writes).toEqual([]); // nothing is logged before the data has loaded
      await app.ensureStore(false, 'ios');
      await app.configureNotifications();
      return app;
    }
    it('logs a Done tapped then, as well as the one that launched the app', async () => {
      const app = await launchThen(read('done'));
      expect(disk.writes.sort()).toEqual([`gym|${DAY}|done`, `read|${DAY}|done`]);
      expect(analytics.events.filter((e) => e.startsWith('complete'))).toHaveLength(2);
      // The listener can get the same tap again: still one log each.
      native.listeners.forEach((listener) => listener(read('done')));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(app.logLookup(app.appStore.getState().logs)('read', DAY)).toBe('done');
      expect(disk.writes).toHaveLength(2);
    });
    it('keeps the Done that launched the app when a tap on another reminder then opens it', async () => {
      const app = await launchThen(read(DEFAULT));
      expect(disk.writes).toEqual([`gym|${DAY}|done`]);
      expect(app.takeOpenRequest()).toEqual({ focus: 'read' });
    });
  });
  it('on Android, listens only once configured: its native side hands old taps to every new start', async () => {
    native.launch = tap('done');
    await start('android', { loaded: false });
    expect(native.listeners).toEqual([]);
    expect(native.cleared).toBe(0);
  });
  it('on Android, leaves a Done read at launch alone: the task or the listener had it', async () => {
    native.launch = tap('done');
    const app = await start('android');
    await app.configureNotifications();
    expect(disk.writes).toEqual([]);
    expect(app.toasts).toEqual([]);
    expect(native.cleared).toBe(1);
  });
  for (const os of ['ios', 'android'] as const) {
    it(`asks for Today, pointing out the activity, for the tap on the body that launched the app (${os}, TR-152)`, async () => {
      native.launch = tap(DEFAULT);
      const app = await start(os);
      await app.configureNotifications();
      expect(app.peekOpenRequest()).toEqual({ focus: 'gym' });
      expect(disk.writes).toEqual([]);
      expect(native.cleared).toBe(1);
    });
  }
  it('asks for Today for a tap on the body while the app runs, once however often it arrives (TR-152)', async () => {
    const app = await start('android');
    await app.configureNotifications();
    let asked = 0;
    app.subscribeOpenRequest(() => (asked += app.peekOpenRequest() ? 1 : 0));
    native.listeners.forEach((listener) => listener(tap(DEFAULT)));
    native.listeners.forEach((listener) => listener(tap(DEFAULT)));
    expect(app.takeOpenRequest()).toEqual({ focus: 'gym' });
    expect(asked).toBe(1);
    expect(disk.writes).toEqual([]);
    expect(native.dismissed).toEqual([]);
  });
  for (const os of ['ios', 'android'] as const) {
    it(`asks for Today with nothing pointed out for a tap on the morning summary (${os}, TR-153)`, async () => {
      native.launch = tap(DEFAULT, `sum:${DAY}`, { summary: true, date: DAY });
      const app = await start(os);
      await app.configureNotifications();
      expect(app.takeOpenRequest()).toEqual({ focus: null });
      native.listeners.forEach((listener) => listener(tap(DEFAULT, 'sum:2026-11-22', { summary: true, date: '2026-11-22' })));
      expect(app.takeOpenRequest()).toEqual({ focus: null });
      expect(disk.writes).toEqual([]);
    });
  }
  it('takes no launch tap when the native side has none', async () => {
    const app = await start('ios');
    await app.configureNotifications();
    expect(app.peekOpenRequest()).toBeNull();
    expect(disk.writes).toEqual([]);
  });
});

describe('the morning summary (TR-153)', () => {
  it('has no buttons: it lists several activities, and a tap on it opens Today', async () => {
    disk.activities = [gym, { ...gym, id: 'read', name: 'Read', reminder: '07:30' }, { ...gym, id: 'walk', name: 'Walk', reminder: '07:00' }];
    const app = await start('android');
    app.appStore.setMorningSummary(true);
    await app.rescheduleReminders();
    expect(native.scheduled).toContain(`sum:${DAY}`);
    expect(native.contentOf[`sum:${DAY}`]).toMatchObject({ title: '2 due today', body: 'Read, Walk', data: { summary: true, date: DAY } });
    expect(native.categoryOf[`sum:${DAY}`]).toBeUndefined();
    expect(native.categoryOf[`act:gym:${DAY}`]).toBe('activity'); // Gym at 09:00, after the summary, keeps its own
  });
});

describe('a morning summary of one activity (TR-110)', () => {
  // The defaults: a new activity's reminder at 08:00 and the summary at 08:00. Every reminder folded into the summary,
  // which has no buttons, so with one activity due Done and Minimum never showed.
  for (const os of ['ios', 'android'] as const) {
    it(`comes as that activity's own reminder at the summary time, whose Done logs the day (${os})`, async () => {
      disk.activities = [{ ...gym, reminder: '07:30' }, { ...gym, id: 'read', name: 'Read', reminder: '08:00', freq: { type: 'weekdays', days: [1, 3, 5] } }];
      const app = await start(os);
      app.appStore.setMorningSummary(true);
      await app.rescheduleReminders();
      // Saturday 21 November: only Gym is due. Monday 23: Gym and Read, one summary.
      const id = `act:gym:${DAY}`;
      expect(native.scheduled.filter((n) => n.endsWith(DAY))).toEqual([id]);
      expect(native.categoryOf[id]).toBe('activity');
      expect(native.contentOf[id]).toEqual({ title: 'Gym is due today', body: 'Gym', data: { activityId: 'gym', date: DAY }, at: new Date(`${DAY}T08:00:00`).getTime() });
      expect(native.scheduled.filter((n) => n.endsWith('2026-11-23'))).toEqual(['sum:2026-11-23']);
      // Done, as the platform hands it over with the app in the background or closed.
      if (os === 'ios') await app.handleResponse(app.fromListener(tap('done')));
      else {
        await import('./backgroundTask.android');
        await native.defined[app.RESPONSE_TASK]({ data: { actionIdentifier: 'done', notification: { request: { identifier: id, content: { dataString: JSON.stringify({ activityId: 'gym', date: DAY }) } } } } });
      }
      expect(disk.writes).toEqual([`gym|${DAY}|done`]);
      expect(native.scheduled).not.toContain(id);
      expect(native.scheduled).toContain('act:gym:2026-11-22');
    });
  }
  it('names it in the language of the app', async () => {
    disk.activities = [{ ...gym, name: 'Gimnasio', reminder: '08:00' }];
    const app = await start('ios');
    app.appStore.setLang('es');
    app.appStore.setMorningSummary(true);
    await app.rescheduleReminders();
    expect(native.contentOf[`act:gym:${DAY}`]).toMatchObject({ title: 'Hoy toca Gimnasio', body: 'Gimnasio' });
    expect(native.categoryOf[`act:gym:${DAY}`]).toBe('activity');
  });
});

describe('which of its due days a reminder is (TR-59)', () => {
  // A treatment every 2 days from Tuesday 17 November to Saturday 5 December: 10 days, and today, Saturday 21, is the 3rd.
  const treatment = (name: string): Activity => ({ ...gym, id: 'treat', name, start: '2026-11-17', end: '2026-12-05', freq: { type: 'everyN', n: 2, anchor: 'calendar' } });
  const cases = [
    { lang: 'en', name: 'Treatment', title: (n: number) => `Treatment is due today · ${n} of 10`, body: (n: number) => `Treatment · ${n} of 10` },
    { lang: 'es', name: 'Tratamiento', title: (n: number) => `Hoy toca Tratamiento · ${n} de 10`, body: (n: number) => `Tratamiento · ${n} de 10` },
  ] as const;
  for (const { lang, name, title, body } of cases) {
    it(`says it in each reminder's title and body, in the language of the app (${lang})`, async () => {
      disk.activities = [treatment(name)];
      const app = await start('ios');
      app.appStore.setLang(lang);
      await app.rescheduleReminders();
      // The 14 days from today hold its 3rd to its 9th day.
      const days = [3, 4, 5, 6, 7, 8, 9];
      expect(native.scheduled).toEqual(days.map((_, i) => `act:treat:${addDays(DAY, 2 * i)}`));
      expect(native.scheduled.map((id) => native.contentOf[id].title)).toEqual(days.map(title));
      expect(native.scheduled.map((id) => native.contentOf[id].body)).toEqual(days.map(body));
      expect(native.categoryOf[`act:treat:${DAY}`]).toBe('activity');
    });
  }
});

describe('rescheduleReminders', () => {
  it('leaves each planned notification scheduled once after ten reschedules in a row (TR-59)', async () => {
    const app = await start('android');
    for (let i = 0; i < 10; i++) await app.rescheduleReminders();
    // Gym every day at 09:00, from today (07:00) for the planner's 14 days.
    expect(native.scheduled).toEqual(Array.from({ length: 14 }, (_, i) => `act:gym:${addDays(DAY, i)}`));
  });
  it('shares one plan among the calls made before it starts', async () => {
    const app = await start('ios');
    const calls = [app.rescheduleReminders(), app.rescheduleReminders(), app.rescheduleReminders()];
    expect(new Set(calls).size).toBe(1);
    expect(await calls[0]).toBeGreaterThan(0);
    expect(native.ops.filter((op) => op === 'cancel')).toHaveLength(1);
  });
  it('never runs two plans at once: a call made while one runs waits for it, then plans again', async () => {
    const app = await start('ios');
    let open = () => {};
    native.permissionGate = new Promise<void>((resolve) => (open = resolve));
    const first = app.rescheduleReminders();
    await new Promise((resolve) => setTimeout(resolve, 0)); // the first plan has started and waits on the permission
    const second = app.rescheduleReminders();
    expect(second).not.toBe(first);
    expect(app.rescheduleReminders()).toBe(second);
    open();
    const [a, b] = await Promise.all([first, second]);
    expect(a).toBe(b);
    const plan = native.ops.slice(0, a + 1);
    expect(plan[0]).toBe('cancel');
    expect(native.ops).toEqual([...plan, ...plan]);
  });
  for (const os of ['ios', 'android'] as const) {
    it(`leaves out a reminder whose minute starts while the plan is scheduled, and schedules the ones after it (${os})`, async () => {
      // Planned at 08:59:59.990, so today's 09:00 is kept; once the old ones are cancelled, 09:00 has passed.
      vi.setSystemTime(new Date(`${DAY}T08:59:59.990`));
      const app = await start(os);
      native.afterCancel = () => vi.setSystemTime(new Date(`${DAY}T09:00:00.010`));
      const later = Array.from({ length: 13 }, (_, i) => `act:gym:${addDays(DAY, i + 1)}`);
      expect(await app.rescheduleReminders()).toBe(13);
      expect(native.scheduled).toEqual(later);
      expect(analytics.events).toContain('reminders_scheduled:{"count":13}');
    });
  }
  it('schedules the reminders after one iOS refuses, and counts only the ones scheduled', async () => {
    const app = await start('ios');
    const all = Array.from({ length: 14 }, (_, i) => `act:gym:${addDays(DAY, i)}`);
    native.refused = [all[1]];
    expect(await app.rescheduleReminders()).toBe(13);
    expect(native.scheduled).toEqual(all.filter((id) => id !== all[1]));
    expect(analytics.events).toContain('reminders_scheduled:{"count":13}');
  });
  it('watches the store at launch even when that first plan fails (app/_layout.tsx)', () => {
    const layout = readFileSync(fileURLToPath(new URL('../../app/_layout.tsx', import.meta.url)), 'utf8');
    expect(layout).toMatch(/try \{\s*await configureNotifications\(\);\s*await rescheduleReminders\(\);\s*\} finally \{[^}]*stopWatching = watchStoreForReminders\(\);/);
  });
});

describe('midnight with the app open (TR-160)', () => {
  for (const os of ['ios', 'android'] as const) {
    it(`plans the reminders again just after midnight, from the new day (${os})`, async () => {
      // The watch's timer and the store watcher's wait run on the test's clock too.
      vi.useRealTimers();
      vi.useFakeTimers();
      vi.setSystemTime(new Date(`${DAY}T23:59:30`));
      const app = await start(os);
      const { MIDNIGHT_MARGIN_MS, watchMidnight } = await import('../store/midnight');
      await app.rescheduleReminders();
      // Gym every day at 09:00: today's has passed, so the plan runs from tomorrow to the planner's 14th day.
      const fromTomorrow = Array.from({ length: 13 }, (_, i) => `act:gym:${addDays(DAY, i + 1)}`);
      expect(native.scheduled).toEqual(fromTomorrow);
      const stopReminders = app.watchStoreForReminders();
      const stopMidnight = watchMidnight({ addEventListener: () => ({ remove: () => {} }) });
      await vi.advanceTimersByTimeAsync(30_000 + MIDNIGHT_MARGIN_MS + 800);
      expect(app.appStore.getState().today).toBe(addDays(DAY, 1));
      expect(native.scheduled).toEqual([...fromTomorrow, `act:gym:${addDays(DAY, 14)}`]);
      stopMidnight();
      stopReminders();
    });
  }
});

describe('the end of a timer (TR-168)', () => {
  const reading: Activity = { ...gym, id: 'read', name: 'Read', record: 'minutes', reminder: null };
  const ID = `timer:read:${DAY}`;
  for (const os of ['ios', 'android'] as const) {
    it(`is planned with the reminders, says how long it was, and goes when the timer is paused or dropped (${os})`, async () => {
      disk.activities = [gym, reading];
      const app = await start(os);
      app.appStore.startTimer('read', 20, Date.now());
      await app.rescheduleReminders();
      await app.rescheduleReminders(); // any change plans everything again
      expect(native.scheduled.filter((id) => id === ID)).toHaveLength(1);
      expect(native.scheduled).toContain(`act:gym:${DAY}`);
      expect(native.contentOf[ID]).toEqual({ title: "Time's up", body: 'Read · 20 min', data: { activityId: 'read', date: DAY, timer: true }, at: Date.now() + 20 * 60_000 });
      expect(native.categoryOf[ID]).toBeUndefined(); // no Done: the app logs the minutes itself
      app.appStore.toggleTimer(Date.now() + 1000);
      await app.rescheduleReminders();
      expect(native.scheduled).not.toContain(ID);
      app.appStore.toggleTimer(Date.now() + 1000);
      await app.rescheduleReminders();
      expect(native.scheduled).toContain(ID);
      app.appStore.discardTimer();
      await app.rescheduleReminders();
      expect(native.scheduled).not.toContain(ID);
    });
  }
  it('opens Today at its activity when tapped, and logs nothing itself', async () => {
    disk.activities = [reading];
    const app = await start('ios');
    await app.handleResponse(app.fromListener(tap('expo.modules.notifications.actions.DEFAULT', ID, { activityId: 'read', date: DAY, timer: true })));
    expect(app.takeOpenRequest()).toEqual({ focus: 'read' });
    expect(disk.writes).toEqual([]);
  });
});
