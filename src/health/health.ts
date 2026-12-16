/**
 * Which days the phone's health store can confirm for an activity, and the log each gets (TR-101). Pure: the readings
 * come in as numbers (src/health/native.*), the logs go out to the store (`logFromHealth`).
 *
 * Health only logs a day that is due and that nobody has logged. What it logged it can still raise, from the minimum to
 * done or to a larger number, as a watch hands over the rest of the day; a log the user made is never touched, and a
 * day the user emptied stays empty (`undone`).
 */
import { addDays, isDue, parseKey, type Activity, type DateKey, type HealthMetric, type Log, type LogLookup } from '../engine';

/** Days before today that are read too: a watch can take a day or two to hand its data over. */
export const LOOKBACK_DAYS = 3;
/** The hour a night's sleep starts to count for the next day, as Apple Health splits its days of sleep. */
const NIGHT_FROM = 18;

/** One thing to read: a metric on a day. */
export interface HealthDay { metric: HealthMetric; date: DateKey }
/** What was read, by `dayKey`: steps, minutes of the day's longest workout, or minutes asleep. A day left out was not read. */
export type Readings = ReadonlyMap<string, number>;
export interface Span { from: Date; to: Date }

export const dayKey = ({ metric, date }: HealthDay): string => `${metric}|${date}`;
/** A day of an activity, as the store keys its logs and the days the user emptied. */
export const logDay = (activityId: string, date: DateKey): string => `${activityId}|${date}`;

/** The part of the app's state the checks read. `undone` holds the days the user emptied, by `logDay`. */
export interface HealthView {
  activities: readonly Activity[];
  logs: Readonly<Record<string, Log>>;
  today: DateKey;
  undone: ReadonlySet<string>;
}

/** The days a check covers, the earliest first. */
export const checkedDays = (today: DateKey): DateKey[] => Array.from({ length: LOOKBACK_DAYS + 1 }, (_, i) => addDays(today, i - LOOKBACK_DAYS));

const STEP_UNITS = /^(steps?|pasos?)$/i;
const MINUTE_UNITS = /^(min|mins|minutes?|minutos?)\.?$/i;
const HOUR_UNITS = /^(h|hs|hrs?|hours?|horas?)\.?$/i;

/**
 * The number a reading gives an activity that logs one, or null: steps where its unit says steps, and time (a workout,
 * a night) where it logs minutes or its unit says minutes or hours. Any other unit ("pages", "km") takes no number,
 * since the reading does not count that.
 */
export function valueFor(a: Pick<Activity, 'record' | 'unit'>, metric: HealthMetric, reading: number): number | null {
  if (a.record === 'check') return null;
  const unit = a.record === 'minutes' ? 'min' : (a.unit ?? '').trim();
  if (metric === 'steps') return STEP_UNITS.test(unit) ? reading : null;
  if (MINUTE_UNITS.test(unit)) return reading;
  return HOUR_UNITS.test(unit) ? Math.round(reading / 6) / 10 : null;
}

/**
 * The log a reading gives the activity that day, or null when it says nothing: done from the goal up. A workout under
 * the goal is the minimum for an activity that has one, which is what a minimum is for; fewer steps or less sleep is
 * not a smaller version of anything, so it stays empty for the user to say.
 */
export function logFor(a: Activity, date: DateKey, reading: number): Log | null {
  if (!a.health) return null;
  const { metric, goal } = a.health;
  const reached = reading >= (metric === 'sleep' ? goal * 60 : goal);
  if (!reached && !(metric === 'workout' && reading >= 1 && a.minimal)) return null;
  const value = valueFor(a, metric, reading);
  return { activityId: a.id, date, state: reached ? 'done' : 'min', ...(value === null ? {} : { value }), origin: 'health' };
}

/** Whether Health may write that day: nothing logged and not emptied by the user, or a log of its own it could still raise. */
function open(view: HealthView, a: Activity, date: DateKey): boolean {
  if (view.undone.has(logDay(a.id, date))) return false;
  const log = view.logs[logDay(a.id, date)];
  if (!log) return true;
  return log.origin === 'health' && (log.state === 'min' || valueFor(a, a.health!.metric, 1) !== null);
}

const linked = (view: HealthView) => view.activities.filter((a) => a.health && !a.archived);

/**
 * What to read now: each metric and day a linked activity is waiting for, once. Empty when nothing is linked. A day not
 * due now is not read: a log on an earlier one can only take days away from the ones after it.
 */
export function toRead(view: HealthView): HealthDay[] {
  const days = new Map<string, HealthDay>();
  const L: LogLookup = (id, date) => view.logs[logDay(id, date)]?.state ?? null;
  for (const a of linked(view)) {
    for (const date of checkedDays(view.today)) {
      const day = { metric: a.health!.metric, date };
      if (open(view, a, date) && isDue(a, date, L)) days.set(dayKey(day), day);
    }
  }
  return [...days.values()];
}

/**
 * The logs these readings give, on the state as it is now: it may have changed while they were read. Each activity's
 * days go from the earliest on, since a day logged can move the ones after it ("every 2 days, counting from the last
 * time"); `isDue` reads only the days before the one asked about, so the lookup fills in as it goes (see `LogLookup`).
 */
export function healthLogs(view: HealthView, readings: Readings): Log[] {
  const found: Record<string, Log> = {};
  for (const a of linked(view)) {
    const L: LogLookup = (id, date) => (found[logDay(id, date)] ?? view.logs[logDay(id, date)])?.state ?? null;
    for (const date of checkedDays(view.today)) {
      const reading = readings.get(dayKey({ metric: a.health!.metric, date }));
      if (reading === undefined || !open(view, a, date) || !isDue(a, date, L)) continue;
      const log = logFor(a, date, reading);
      const had = view.logs[logDay(a.id, date)];
      if (log && (!had || raises(had, log))) found[logDay(a.id, date)] = log;
    }
  }
  return Object.values(found);
}

const raises = (had: Log, log: Log): boolean =>
  (had.state === 'min' && log.state === 'done') || (had.state === log.state && (log.value ?? 0) > (had.value ?? 0));

/**
 * The time a metric's day covers, in the phone's time zone and across its clock changes: the calendar day, or for sleep
 * from 18:00 the day before, so a night counts for the day it ends on.
 */
export function spanOf({ metric, date }: HealthDay): Span {
  const { y, m, d } = parseKey(date);
  return metric === 'sleep'
    ? { from: new Date(y, m - 1, d - 1, NIGHT_FROM), to: new Date(y, m - 1, d, NIGHT_FROM) }
    : { from: new Date(y, m - 1, d), to: new Date(y, m - 1, d + 1) };
}

/** Minutes of `span` covered by `times`. A watch and a phone both write the same night, so what overlaps counts once. */
export function minutesCovered(times: readonly Span[], span: Span): number {
  const clipped = times
    .map((t) => [Math.max(t.from.getTime(), span.from.getTime()), Math.min(t.to.getTime(), span.to.getTime())] as const)
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0]);
  let ms = 0;
  let reached = -Infinity;
  for (const [from, to] of clipped) {
    if (to <= reached) continue;
    ms += to - Math.max(from, reached);
    reached = to;
  }
  return Math.round(ms / 60_000);
}

/** Minutes of the longest workout that started in `span`: two short walks are not one workout. */
export function longestWorkout(workouts: readonly { from: Date; minutes: number }[], span: Span): number {
  return Math.round(Math.max(0, ...workouts.filter((w) => w.from >= span.from && w.from < span.to).map((w) => w.minutes)));
}
