/**
 * What a tap on a reminder asks for (TR-110, TR-151, TR-152, TR-153), from the listener and from Android's background
 * task, whose payload carries the data as a JSON string.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_ACTION, fromListener, fromTaskPayload, responseIntent, type ReminderResponse } from './responses';

const DAY = '2026-11-21';
const DEFAULT = 'expo.modules.notifications.actions.DEFAULT';
const listener = (actionIdentifier: string, identifier: string, data: unknown) => ({ actionIdentifier, notification: { request: { identifier, content: { data } } } });
/** As Android's native side serialises a response for the task: the data as `dataString`. */
const taskPayload = (actionIdentifier: string, identifier: string, content: Record<string, unknown>) => ({ actionIdentifier, notification: { request: { identifier, trigger: { type: 'date' }, content: { title: 'Gym is due today', ...content } }, date: 0 } });

describe('reading a tap on a reminder', () => {
  it('reads the listener response: the notification, the button and its data', () => {
    expect(fromListener(listener('done', `act:gym:${DAY}`, { activityId: 'gym', date: DAY }))).toEqual({ identifier: `act:gym:${DAY}`, actionIdentifier: 'done', data: { activityId: 'gym', date: DAY } });
  });
  it("reads the background task's payload, with the data as a JSON string", () => {
    const payload = taskPayload('min', `act:gym:${DAY}`, { dataString: JSON.stringify({ activityId: 'gym', date: DAY }) });
    expect(fromTaskPayload(payload)).toEqual({ identifier: `act:gym:${DAY}`, actionIdentifier: 'min', data: { activityId: 'gym', date: DAY }, deliveredAt: 0 });
  });
  it('reads a payload whose data came as an object too', () => {
    expect(fromTaskPayload(taskPayload('done', `act:gym:${DAY}`, { data: { activityId: 'gym', date: DAY } }))?.data).toEqual({ activityId: 'gym', date: DAY });
  });
  it("falls back to the notification's id when the data did not come through", () => {
    expect(fromTaskPayload(taskPayload('done', `act:a_x1:${DAY}`, {}))?.data).toEqual({ activityId: 'a_x1', date: DAY });
    expect(fromTaskPayload(taskPayload('done', `act:a:b:${DAY}`, { dataString: '{not json' }))?.data).toEqual({ activityId: 'a:b', date: DAY });
    expect(fromListener(listener('done', `act:gym:${DAY}`, null)).data).toEqual({ activityId: 'gym', date: DAY });
    expect(fromListener(listener(DEFAULT, `sum:${DAY}`, {})).data).toEqual({ summary: true, date: DAY });
  });
  it('keeps when the notification was shown, the same for the listener and the task', () => {
    const shown = { actionIdentifier: 'done', notification: { date: 1763715600000, request: { identifier: `act:gym:${DAY}`, content: { data: { activityId: 'gym', date: DAY } } } } };
    expect(fromListener(shown).deliveredAt).toBe(1763715600000);
    expect(fromTaskPayload(shown)?.deliveredAt).toBe(1763715600000);
    expect('deliveredAt' in fromListener(listener('done', `act:gym:${DAY}`, {}))).toBe(false);
  });
  it('reads the morning summary as a summary, with no activity', () => {
    expect(fromListener(listener(DEFAULT, `sum:${DAY}`, { summary: true, date: DAY })).data).toEqual({ summary: true, date: DAY });
  });
  it('takes no date that is not a day', () => {
    expect(fromListener(listener('done', 'act:gym:soon', { activityId: 'gym', date: 'tomorrow' })).data).toEqual({});
  });
  it('gives nothing for a task payload that is no tap (a push carries no action)', () => {
    expect(fromTaskPayload({ notification: null, data: { dataString: '{}' } })).toBeNull();
    expect(fromTaskPayload({ actionIdentifier: 'done', notification: { request: {} } })).toBeNull();
    expect(fromTaskPayload(null)).toBeNull();
    expect(fromTaskPayload('done')).toBeNull();
  });
});

describe('what a tap on a reminder asks for', () => {
  const tap = (actionIdentifier: string, data: ReminderResponse['data']): ReminderResponse => ({ identifier: `act:gym:${DAY}`, actionIdentifier, data });

  it('logs the day as done or as the minimum, from their buttons', () => {
    expect(responseIntent(tap('done', { activityId: 'gym', date: DAY }))).toEqual({ kind: 'log', activityId: 'gym', date: DAY, state: 'done' });
    expect(responseIntent(tap('min', { activityId: 'gym', date: DAY }))).toEqual({ kind: 'log', activityId: 'gym', date: DAY, state: 'min' });
  });
  it("opens Today pointing out the activity, from a tap on the body of its reminder (TR-152)", () => {
    expect(DEFAULT_ACTION).toBe(DEFAULT); // expo-notifications' DEFAULT_ACTION_IDENTIFIER
    expect(responseIntent(tap(DEFAULT, { activityId: 'gym', date: DAY }))).toEqual({ kind: 'open', focus: 'gym' });
    expect(responseIntent(fromTaskPayload(taskPayload(DEFAULT, `act:gym:${DAY}`, {}))!)).toEqual({ kind: 'open', focus: 'gym' });
  });
  it('opens Today with nothing pointed out, from a tap on the morning summary (TR-153)', () => {
    expect(responseIntent(fromListener(listener(DEFAULT, `sum:${DAY}`, { summary: true, date: DAY })))).toEqual({ kind: 'open', focus: null });
    expect(responseIntent(fromListener(listener(DEFAULT, `sum:${DAY}`, {})))).toEqual({ kind: 'open', focus: null });
  });
  it("opens a routine's run from a tap on its reminder, read from its data or from its id alone (TR-170)", () => {
    for (const data of [{ routineId: 'r:1', date: DAY }, {}]) {
      expect(responseIntent(fromListener(listener(DEFAULT, `rou:r:1:${DAY}`, data)))).toEqual({ kind: 'open', focus: null, routine: 'r:1' });
    }
    expect(responseIntent(fromListener(listener('done', `rou:r:1:${DAY}`, {})))).toBeNull(); // it has no buttons
  });
  it('opens nothing for a tap on a notification that is no reminder of the app', () => {
    expect(responseIntent(fromListener(listener(DEFAULT, 'other', {})))).toBeNull();
  });
  it('logs nothing without the activity and its day, or from a button the app does not have', () => {
    expect(responseIntent(tap('done', { summary: true, date: DAY }))).toBeNull();
    expect(responseIntent(tap('done', {}))).toBeNull();
    expect(responseIntent(tap('skip', { activityId: 'gym', date: DAY }))).toBeNull();
  });
});
