/**
 * Done and Minimum on a reminder with the app closed or in the background, on Android (TR-151). expo-notifications
 * hands those taps to a TaskManager task, which can start the app's JavaScript with no screen at all. The entry point
 * (index.ts) loads this file before anything else, so the task is defined in every start: TaskManager drops a task it
 * cannot find. It loads the store unless the screens already have, then logs as the listener would (`handleResponse`
 * in src/reminders/service.ts), and resolves only once the day is written and the reminders planned again, since
 * the run ends when it does.
 *
 * iOS needs no task: it launches the app for the button, and the service reads that tap at launch. iOS and the web
 * get backgroundTask.ts, which is empty, and package.json keeps expo-task-manager unlinked on iOS.
 *
 * The day it logs is counted as the listener counts it, "complete" or "minimum" with source "notification" (TR-163).
 * The root layout starts PostHog (app/_layout.tsx), and a start with no screen draws none, so the task starts it, once
 * the store has applied the usage-stats switch, and sends the event before its run ends. With no key in the build,
 * PostHog does not start and nothing is sent; with the switch off, nothing is counted.
 *
 * PostHog's module (src/analytics/posthog.ts, and posthog-react-native with it) is loaded inside the run, and only where
 * PostHog can run: Android (`analyticsAllowed`) and a build that carries a key. Imported at the top, it loaded in every
 * launch, before Expo Router, since index.ts loads this file first: in a build with no key, every build today, for
 * nothing.
 */
import type { NotificationTaskPayload } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { analyticsAllowed } from '../analytics/policy';
import { publishShortcuts } from '../shortcuts/service';
import { publishWidget } from '../widget/service';
import { ensureStore } from '../store/appStore';
import { fromTaskPayload } from './responses';
import { handleResponse, RESPONSE_TASK } from './service';

/** How long the run waits for PostHog to send the event; offline it would retry for most of a minute. */
export const FLUSH_WAIT_MS = 5000;

/** PostHog's module where PostHog can run, loaded when first asked for (the screens' own, if they loaded it); else null. */
const posthog = () => (analyticsAllowed(Platform.OS) && process.env.EXPO_PUBLIC_POSTHOG_KEY ? import('../analytics/posthog') : null);

TaskManager.defineTask<NotificationTaskPayload>(RESPONSE_TASK, async ({ data }) => {
  const response = fromTaskPayload(data);
  if (!response) return;
  await ensureStore(false, Platform.OS);
  const analytics = await posthog();
  analytics?.initPostHog(); // the screens' own, if they started it in this run
  await handleResponse(response);
  publishShortcuts(); // the icon's shortcuts stop offering it (TR-172)
  publishWidget(); // and the home-screen widget draws the day as logged (TR-91)
  await analytics?.flushAnalytics(FLUSH_WAIT_MS);
});
