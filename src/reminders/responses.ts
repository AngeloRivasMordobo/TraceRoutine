/**
 * What a tap on a reminder asks for (TR-110, TR-151, TR-152, TR-153), whichever way it reaches the app: the listener and the response
 * that launched the app (expo-notifications' `NotificationResponse`), or, on Android with the app closed or in the
 * background, the payload of the background task (src/reminders/backgroundTask.android.ts). Pure TypeScript with no
 * expo import, so Vitest can test it.
 */
import type { DateKey } from '../engine';

/** A tap on the notification itself rather than on one of its buttons (expo-notifications' DEFAULT_ACTION_IDENTIFIER). */
export const DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT';

/** What src/reminders/service.ts puts in a notification's data when it schedules one. */
export interface ReminderData {
  activityId?: string;
  date?: DateKey;
  summary?: boolean;
  routineId?: string;
}

/** A tap on a reminder: which notification, which button (or its body), and the notification's data. */
export interface ReminderResponse {
  /** The planner's id: `act:<activity>:<date>`, `rou:<routine>:<date>` or `sum:<date>` (src/reminders/planner.ts). */
  identifier: string;
  /** The button's identifier ('done', 'min'), or DEFAULT_ACTION for a tap on the body. */
  actionIdentifier: string;
  data: ReminderData;
  /**
   * When the notification was shown, as the native side gives it: the same for every way one tap arrives, and
   * different for the same reminder shown again later that day (its time changed).
   */
  deliveredAt?: number;
}

export type ResponseIntent =
  /** Done or Minimum: the day to log, without opening the app. */
  | { kind: 'log'; activityId: string; date: DateKey; state: 'done' | 'min' }
  /**
   * A tap on the body: Today, pointing out the activity, none for the morning summary (src/reminders/openRequest.ts),
   * or that routine's run (TR-170).
   */
  | { kind: 'open'; focus: string | null; routine?: string };

/** The parts of expo-notifications' `NotificationResponse` the app reads, typed here so this file needs no expo import. */
export interface NotificationResponseLike {
  actionIdentifier: string;
  notification: { date?: number; request: { identifier: string; content: { data?: unknown } } };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ACTIVITY_ID = /^act:(.+):(\d{4}-\d{2}-\d{2})$/;
const ROUTINE_ID = /^rou:(.+):(\d{4}-\d{2}-\d{2})$/;
const SUMMARY_ID = /^sum:(\d{4}-\d{2}-\d{2})$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDate = (v: unknown): v is DateKey => typeof v === 'string' && DATE.test(v);

function parseJson(text: unknown): unknown {
  if (typeof text !== 'string') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The notification's data, or what its id says when the data did not come through: the planner writes both. */
function readData(data: unknown, identifier: string): ReminderData {
  if (isRecord(data)) {
    if (typeof data.activityId === 'string' && isDate(data.date)) return { activityId: data.activityId, date: data.date };
    if (data.summary === true && isDate(data.date)) return { summary: true, date: data.date };
    if (typeof data.routineId === 'string' && isDate(data.date)) return { routineId: data.routineId, date: data.date };
  }
  const activity = ACTIVITY_ID.exec(identifier);
  if (activity) return { activityId: activity[1], date: activity[2] };
  const routine = ROUTINE_ID.exec(identifier);
  if (routine) return { routineId: routine[1], date: routine[2] };
  const summary = SUMMARY_ID.exec(identifier);
  return summary ? { summary: true, date: summary[1] } : {};
}

const deliveredAt = (date: unknown) => (typeof date === 'number' ? { deliveredAt: date } : {});

/** A response from the listener, or the one that launched the app. */
export function fromListener(response: NotificationResponseLike): ReminderResponse {
  const { identifier, content } = response.notification.request;
  return { identifier, actionIdentifier: response.actionIdentifier, data: readData(content.data, identifier), ...deliveredAt(response.notification.date) };
}

/**
 * The background task's payload (Android): the response as the native side serialises it, with the data as a JSON
 * string (`dataString`) rather than an object. Anything else that could reach the task (a push, which the app never
 * asks for) is no tap, and gives null.
 */
export function fromTaskPayload(payload: unknown): ReminderResponse | null {
  if (!isRecord(payload) || typeof payload.actionIdentifier !== 'string' || !isRecord(payload.notification)) return null;
  const request = payload.notification.request;
  if (!isRecord(request) || typeof request.identifier !== 'string') return null;
  const content = isRecord(request.content) ? request.content : {};
  const data = content.data !== undefined ? content.data : parseJson(content.dataString);
  return { identifier: request.identifier, actionIdentifier: payload.actionIdentifier, data: readData(data, request.identifier), ...deliveredAt(payload.notification.date) };
}

/**
 * What the tap asks for: Done or Minimum on an activity's reminder logs that day, and a tap on its body opens Today
 * pointing the activity out. A tap on the morning summary opens Today with nothing pointed out: it lists several
 * activities, so it has no buttons either (TR-153). Anything else asks for nothing.
 */
export function responseIntent({ actionIdentifier: action, data }: ReminderResponse): ResponseIntent | null {
  if ((action === 'done' || action === 'min') && data.activityId && data.date) return { kind: 'log', activityId: data.activityId, date: data.date, state: action };
  if (action === DEFAULT_ACTION && data.activityId) return { kind: 'open', focus: data.activityId };
  if (action === DEFAULT_ACTION && data.summary) return { kind: 'open', focus: null };
  if (action === DEFAULT_ACTION && data.routineId) return { kind: 'open', focus: null, routine: data.routineId };
  return null;
}
