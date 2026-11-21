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
 */
import type { NotificationTaskPayload } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { ensureStore } from '../store/appStore';
import { fromTaskPayload } from './responses';
import { handleResponse, RESPONSE_TASK } from './service';

TaskManager.defineTask<NotificationTaskPayload>(RESPONSE_TASK, async ({ data }) => {
  const response = fromTaskPayload(data);
  if (!response) return;
  await ensureStore(false, Platform.OS);
  await handleResponse(response);
});
