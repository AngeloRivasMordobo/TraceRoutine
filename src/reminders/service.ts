/**
 * Native side of reminders (TR-58 … TR-62, TR-110, TR-151): permissions, categories with actions in the app's
 * language, idempotent scheduling from the planner, and what a tap on a reminder does. expo-notifications has no
 * scheduled local notifications on web, so every entry point here is inert there: permissions read as denied and
 * scheduling is skipped.
 */
import * as Notifications from 'expo-notifications';
import { Alert, Linking, Platform, ToastAndroid } from 'react-native';
import { track } from '../analytics';
import { todayKey } from '../engine';
import { t } from '../i18n';
import { appStore, logLookup } from '../store/appStore';
import { endsAt } from '../timer/timerModel';
import { requestToday } from './openRequest';
import { fireDate, planReminders } from './planner';
import { prePromptButtons } from './prePrompt';
import { fromListener, responseIntent, type ReminderResponse } from './responses';

export type PermissionState = 'granted' | 'denied' | 'undetermined';
const CATEGORY = 'activity';
/**
 * The TaskManager task that takes Done and Minimum with the app closed or in the background, on Android. It is
 * defined in src/reminders/backgroundTask.android.ts, which the entry point (index.ts) loads first.
 */
export const RESPONSE_TASK = 'reminder-response';

export async function getPermissionState(): Promise<PermissionState> {
  if (Platform.OS === 'web') return 'denied';
  const p = await Notifications.getPermissionsAsync();
  if (p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestPermission(): Promise<PermissionState> {
  if (Platform.OS === 'web') return 'denied';
  const p = await Notifications.requestPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

/**
 * Explain reminders, then show the system permission alert (TR-58). On iOS the explanation has one
 * button, which leads to the system alert (see `prePromptButtons`). Resolves with the state once answered.
 */
export function askReminderPermission(): Promise<PermissionState> {
  return new Promise((resolve) => {
    const answer = async (asks: boolean) => {
      const state = asks ? await requestPermission() : await getPermissionState();
      if (state === 'granted') await rescheduleReminders();
      resolve(state);
    };
    Alert.alert(
      t('reminders.prePromptTitle'),
      t('reminders.prePromptBody'),
      prePromptButtons(Platform.OS).map(({ label, asks }) => ({ text: t(label), style: asks ? 'default' : 'cancel', onPress: () => void answer(asks) })),
    );
  });
}

let declinedThisLaunch = false;
/**
 * Called when an activity with a reminder is saved. A reminder only fires once the system allows
 * notifications, and until now only Settings → "Turn on reminders" asked, so a reminder set in the
 * editor could stay silent. If the system has not been asked yet, explain and ask now, in context.
 * "Not now" (Android) is respected until the next launch.
 */
export async function offerReminders(): Promise<void> {
  if (declinedThisLaunch || (await getPermissionState()) !== 'undetermined') return;
  if ((await askReminderPermission()) === 'undetermined') declinedThisLaunch = true;
}

export function openSystemSettings(): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  return Linking.openSettings();
}

/**
 * The tap that launched the app, read once: on iOS as soon as this file runs (below), on Android when the app
 * configures its notifications. It reached the native side before the listener existed: on iOS that is
 * also a Done or Minimum tapped with the app closed, which iOS launches the app in the background for. On Android
 * the buttons always reach the background task or the listener, and the native side hands its old responses to every
 * new start of the JavaScript (the background task's included), so only a tap on the body is read from there.
 */
function launchResponse(): ReminderResponse | null {
  try {
    const last = Notifications.getLastNotificationResponse();
    Notifications.clearLastNotificationResponse();
    if (!last || (Platform.OS !== 'ios' && last.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER)) return null;
    return fromListener(last);
  } catch {
    return null; // a native build without it: the listener still gets every tap made while the app runs
  }
}

/**
 * Taps heard before the app has loaded its data, which `configureNotifications` hands to `handleResponse` (TR-151).
 * On iOS the listener starts, and the tap that launched the app is read, as soon as this file runs (the entry point,
 * index.ts, loads it first). iOS keeps only the latest tap for `getLastNotificationResponse` and tells only the
 * listeners there are at that moment, so a second tap while the data was loading used to take the first one's place,
 * and the first was lost. Android is left as it was: its buttons reach the background task with the app closed, and
 * its native side hands its old taps to every new start of the JavaScript.
 */
const early: ReminderResponse[] = [];
let respond: ((r: ReminderResponse) => void) | null = null;
if (Platform.OS === 'ios') {
  Notifications.addNotificationResponseReceivedListener((response) => {
    const r = fromListener(response);
    if (respond) respond(r);
    else early.push(r);
  });
  const launch = launchResponse();
  if (launch) early.push(launch);
}

/**
 * The buttons of an activity's reminder, and Android's channel, named in the app's language (TR-110). Registered when
 * the app configures its notifications and again whenever the language changes: the native side keeps what it was
 * given, so both used to stay in the language the app had started in.
 */
export async function registerCategories(): Promise<void> {
  if (Platform.OS === 'web') return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', { name: t('reminders.channel'), importance: Notifications.AndroidImportance.DEFAULT });
  }
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: 'done', buttonTitle: t('reminders.actionDone'), options: { opensAppToForeground: false } },
    { identifier: 'min', buttonTitle: t('reminders.actionMin'), options: { opensAppToForeground: false } },
  ]);
}

let configured = false;
export async function configureNotifications(): Promise<void> {
  if (configured) return;
  configured = true;
  if (Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    // A timer that ends with the app on screen sounds, and the app itself says the rest (TR-168).
    handleNotification: async ({ request }) => {
      const timer = !!request.content.data?.timer;
      return { shouldShowBanner: !timer, shouldShowList: !timer, shouldPlaySound: timer, shouldSetBadge: false };
    },
  });
  if (Platform.OS === 'ios') respond = (r) => void handleResponse(r);
  else Notifications.addNotificationResponseReceivedListener((response) => void handleResponse(fromListener(response)));
  const handlingLaunch = Promise.all([...early.splice(0), Platform.OS === 'ios' ? null : launchResponse()].map((r) => handleResponse(r)));
  let lang = appStore.getState().lang;
  appStore.subscribe(() => {
    if (appStore.getState().lang === lang) return;
    lang = appStore.getState().lang;
    void registerCategories();
  });
  await registerCategories();
  await handlingLaunch;
  if (Platform.OS === 'android') {
    // Native code keeps the registration, so doing it on every launch is harmless. Without it, the buttons
    // still log while the app runs (the listener); with the app closed they would do nothing.
    try {
      await Notifications.registerTaskAsync(RESPONSE_TASK);
    } catch {
      // no task manager in this build
    }
  }
}

/**
 * Responses already acted on in this run of the JavaScript, by notification, button and when it was shown. On
 * Android, with the app alive, the background task and the listener both get a button's tap; on iOS, the listener
 * and the launch read can both get the tap that opened the app. Each key is added before anything is awaited, so
 * the second one always finds it; the same reminder shown again later that day is a new one.
 */
const handledResponses = new Set<string>();

/**
 * What a tap on a reminder does, however it reached the app (src/reminders/responses.ts): a button logs, a tap on the
 * body asks for Today (TR-152), at once, so the request is waiting before the tabs first draw. Resolves once it is
 * all done: on Android the background task's run ends when it does.
 */
export async function handleResponse(r: ReminderResponse | null): Promise<void> {
  const intent = r && responseIntent(r);
  if (!r || !intent) return;
  const key = `${r.identifier}|${r.actionIdentifier}|${r.deliveredAt ?? ''}`;
  if (handledResponses.has(key)) return;
  handledResponses.add(key);
  if (intent.kind === 'open') requestToday(intent.focus, intent.routine);
  else await logFromNotification(r);
}

/**
 * Done or Minimum on a reminder (TR-110, TR-151): logs the day without opening the app, with it open, in the
 * background or closed (src/release/appStoreDeclarations.test.ts reads the setLog call and the two action checks
 * here). The write and the new plan are awaited, so the day's reminder for that activity is gone before the run
 * ends. On Android the tapped notification is dismissed (its buttons leave it up) and the system's toast says what
 * was logged; iOS removes it itself and allows no other word without opening the app.
 */
async function logFromNotification({ identifier, data, actionIdentifier: action }: ReminderResponse): Promise<void> {
  if (!data.activityId || !data.date || !(action === 'done' || action === 'min')) return;
  const android = Platform.OS === 'android';
  const dismiss = android ? Notifications.dismissNotificationAsync(identifier).catch(() => {}) : Promise.resolve();
  const activity = appStore.getState().activities.find((a) => a.id === data.activityId);
  if (!activity) return dismiss; // deleted since the reminder was planned: nothing to log
  // Already logged that way: Android handed an old tap to a new start of the JavaScript. Nothing to log or say.
  if (logLookup(appStore.getState().logs)(data.activityId, data.date) === action) return dismiss;
  await dismiss;
  await appStore.setLog(data.activityId, data.date, action);
  track(action === 'done' ? 'complete' : 'minimum', { source: 'notification' });
  await rescheduleReminders();
  if (android) ToastAndroid.show(t('reminders.logged', { name: activity.name, state: t(`states.${action}`) }), ToastAndroid.SHORT);
}

/** The run of `scheduleReminders` that has not started yet, which every call made until it starts shares. */
let queued: Promise<number> | null = null;
let lastRun: Promise<unknown> = Promise.resolve();

/**
 * Cancel everything and schedule the current plan. Safe to call often: runs never overlap (a tap on a reminder, the
 * store watcher, launch and the return to the foreground can all ask at once), and calls made while one waits share it.
 */
export function rescheduleReminders(): Promise<number> {
  if (queued) return queued;
  const run = lastRun.then(() => {
    queued = null;
    return scheduleReminders();
  });
  queued = run;
  lastRun = run.catch(() => {});
  return run;
}

async function scheduleReminders(): Promise<number> {
  if ((await getPermissionState()) !== 'granted') return 0;
  const s = appStore.getState();
  const L = (id: string, date: string) => s.logs[`${id}|${date}`]?.state ?? null;
  const now = new Date();
  // A QA build's seed link pins "today" (TR-76): the plan starts there, so the seeded days' reminders, long past, never
  // come during an end-to-end run. Everywhere else it starts on the clock's day.
  const plan = planReminders(s.activities, appStore.pinnedToday() ?? todayKey(now), L, {
    morningSummary: s.morningSummary,
    morningTime: s.morningTime,
    routines: s.routines,
    now: { date: todayKey(now), time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` },
    texts: {
      dueToday: (name, step, day) => {
        // "Treatment is due today · 3 of 10": an activity with an end that follows the calendar (TR-59).
        if (day) return step ? t('reminders.dueTodayStepOf', { name, step, ...day }) : t('reminders.dueTodayOf', { name, ...day });
        return step ? t('reminders.dueTodayStep', { name, step }) : t('reminders.dueToday', { name });
      },
      dayOf: (day) => t('reminders.dayOf', { ...day }),
      summaryTitle: (n) => t('reminders.summaryTitle', { n }), // two or more: a summary of one goes as that reminder (TR-110)
      summaryBody: (names) => t('reminders.summaryBody', { names: names.join(', ') }),
      routineTitle: (name) => t('reminders.routineTitle', { name }),
    },
  }).slice(0, 60); // iOS keeps at most 64 pending notifications
  await Notifications.cancelAllScheduledNotificationsAsync();
  await scheduleTimerEnd();
  let scheduled = 0;
  for (const n of plan) {
    const date = fireDate(n);
    // The plan reads the clock in minutes, before this loop: a reminder of the minute about to start can pass while
    // it runs. iOS refuses a date that has passed and Android drops it, so it is left out.
    if (date.getTime() <= Date.now()) continue;
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: n.id,
        content: {
          title: n.title,
          body: n.body,
          categoryIdentifier: n.kind === 'activity' ? CATEGORY : undefined,
          data: n.kind === 'activity' ? { activityId: n.activityId, date: n.date } : n.kind === 'routine' ? { routineId: n.routineId, date: n.date } : { summary: true, date: n.date },
          ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}),
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
      });
      scheduled += 1;
    } catch {
      // One reminder refused never takes the ones after it with it: the old ones are already cancelled.
    }
  }
  track('reminders_scheduled', { count: scheduled });
  return scheduled;
}

/**
 * The end of the timer that counts (TR-168), as a notification with a sound: the app is often closed or the phone locked
 * by then. It is planned with the reminders because planning them cancels every notification there is, and first, so it
 * is in place even if the app is left at once. A tap on it opens Today at its activity, as a reminder's does.
 */
async function scheduleTimerEnd(): Promise<void> {
  const timer = appStore.timer();
  const end = timer && endsAt(timer, Date.now());
  const activity = timer && appStore.getState().activities.find((a) => a.id === timer.activityId);
  if (!timer || !end || !activity) return;
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: `timer:${timer.activityId}:${timer.date}`,
      content: {
        title: t('timer.upTitle'),
        body: t('timer.upBody', { name: activity.name, n: timer.minutes }),
        sound: 'default',
        data: { activityId: timer.activityId, date: timer.date, timer: true },
        ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}),
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(end) },
    });
  } catch {
    // Refused, or over in the meantime: the app logs it as it comes back.
  }
}

/** Debounced reschedule on any store change (logs, activities, settings). */
export function watchStoreForReminders(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsubscribe = appStore.subscribe(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { void rescheduleReminders(); }, 800);
  });
  return () => { unsubscribe(); if (timer) clearTimeout(timer); };
}
