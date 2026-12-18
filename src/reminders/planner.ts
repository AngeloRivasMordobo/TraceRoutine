/**
 * Pure reminder planning (TR-59, TR-60, TR-110): which local notifications should exist for the next
 * days, given the activities, the logs and the morning-summary setting. Idempotent by design:
 * the service cancels everything and schedules this list.
 */
import { addDays, cycleStep, daysBetween, isDue, isRelative, NO_LOGS, projectedLookup, validateRule, type Activity, type DateKey, type LogLookup } from '../engine';
import type { Routine } from '../routines/routineModel';

/** Which of its due days a day is: the 3rd of 10 (TR-59). */
export interface CourseDay {
  n: number;
  total: number;
}

export interface PlannedNotification {
  id: string;
  date: DateKey;
  /** local "HH:MM" */
  time: string;
  kind: 'activity' | 'summary' | 'routine';
  activityId?: string;
  routineId?: string;
  title: string;
  body: string;
}

export interface PlanOptions {
  days?: number;
  /**
   * Reminders at or before `morningTime` come at that time in one notification a day: the summary, with no buttons,
   * when two or more are due, and that activity's own reminder, with Done and Minimum, when one is (TR-110).
   */
  morningSummary: boolean;
  morningTime: string;
  /**
   * The routines (TR-170). One with a reminder comes as one notification at its time, on each day a step of it is due
   * and not logged yet, naming those steps. They then have no reminder of their own that day, nor a place in the
   * summary: one reminder stands for them all.
   */
  routines?: readonly Routine[];
  /** Skip notifications already in the past today. */
  now?: { date: DateKey; time: string };
  texts: {
    /** An activity's reminder: its name, the cycle's step that day and which of its due days it is, each when it has one. */
    dueToday: (name: string, step: string | null, day: CourseDay | null) => string;
    /** "3 of 10", after the name (and the step) in the reminder's body. */
    dayOf: (day: CourseDay) => string;
    summaryTitle: (n: number) => string;
    summaryBody: (names: string[]) => string;
    /** Needed only with a routine that has a reminder; its body is its steps' names, as the summary's. */
    routineTitle?: (name: string) => string;
  };
}

const timeLE = (a: string, b: string) => a <= b;

/** An activity due on a day of the plan, with the cycle's step that day. */
type Due = { a: Activity; step: string | null };

/**
 * A reminder's time as "HH:MM", or null when it does not say one. The editor picks times (TR-107), and every build
 * saved only "HH:MM" (1.0.0's text field refused anything else), but a backup edited by hand can hold "7:30", "19.30"
 * or "8 pm": each is read as the time it says. The plan compares "HH:MM" as text, so "7:30" would come after "08:00",
 * and schedules nothing for text that says no time.
 */
export function readTime(raw: string | null | undefined): string | null {
  const m = /^\s*(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?\s*(?:([ap])\.?\s*m\.?)?\s*$/i.exec(raw ?? '');
  if (!m) return null;
  let hours = Number(m[1]);
  const minutes = m[2] === undefined ? 0 : Number(m[2]);
  if (m[3]) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
  }
  return hours <= 23 && minutes <= 59 ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}` : null;
}

/**
 * How many days a rule that follows the calendar takes to repeat, counted from the activity's start: its due days fall
 * the same way in every stretch of that many days. Null for a rule whose days depend on what was logged (one that
 * counts from the last time, or a number of times a week), and for one the editor refuses, which only a hand-edited
 * backup carries (every 2.5 days, every 400).
 */
function repeatsEvery(a: Activity): number | null {
  const f = a.freq;
  if (isRelative(a) || validateRule(f).length) return null;
  switch (f.type) {
    case 'daily':
      return 1;
    case 'weekdays':
      return 7;
    case 'everyN':
      return Number.isInteger(f.n ?? 1) ? (f.n ?? 1) : null;
    case 'cycle':
      return (f.steps ?? []).length;
    case 'perWeek':
      return null;
  }
}

/**
 * Due days from the activity's start through `last`, both included, for a rule that repeats every `period` days. Each
 * whole stretch has the first one's, and the days left over the first days': the end can be years away (the editor
 * takes any date), so the days are never walked one by one to it.
 */
function dueThrough(a: Activity, last: DateKey, period: number): number {
  const days = daysBetween(a.start, last) + 1;
  if (!(days > 0)) return 0;
  const dueIn = (count: number) => {
    let due = 0;
    for (let i = 0; i < count; i++) if (isDue(a, addDays(a.start, i), NO_LOGS)) due++;
    return due;
  };
  const whole = Math.floor(days / period);
  return (whole > 0 ? whole * dueIn(period) : 0) + dueIn(days % period);
}

/**
 * `dueThrough` with the activity's pauses taken out (TR-167). The rule is counted as if it had none, since a pause in
 * its first stretch would repeat in every one, and then the due days under each pause up to `last` are taken off.
 */
function duePausedOut(a: Activity, last: DateKey, period: number): number {
  const whole: Activity = a.pauses?.length ? { ...a, pauses: undefined } : a;
  let due = dueThrough(whole, last, period);
  for (const p of a.pauses ?? []) {
    const to = p.to === null || daysBetween(last, p.to) > 0 ? last : p.to;
    if (daysBetween(p.from, to) >= 0) due -= dueThrough(whole, to, period) - dueThrough(whole, addDays(p.from, -1), period);
  }
  return due;
}

/**
 * Which of its due days `date` is, for an activity with an end whose rule follows the calendar (a treatment): n counts
 * its due days from its start through `date`, total those from its start to its end, by the rule alone (TR-59). Null
 * for any other activity, whose days depend on what was logged or have no end, and for a day it is not due. The days
 * of a pause are not counted, nor in the total (TR-167).
 */
export function courseDay(a: Activity, date: DateKey): CourseDay | null {
  const period = a.end ? repeatsEvery(a) : null;
  if (!a.end || !period || !isDue(a, date, NO_LOGS)) return null;
  return { n: duePausedOut(a, date, period), total: duePausedOut(a, a.end, period) };
}

export function planReminders(activities: Activity[], today: DateKey, L: LogLookup, opts: PlanOptions): PlannedNotification[] {
  const days = opts.days ?? 14;
  const timeOf = new Map<string, string>();
  for (const a of activities) {
    const time = a.archived ? null : readTime(a.reminder);
    if (time) timeOf.set(a.id, time);
  }
  const reminded = (opts.routines ?? []).flatMap((routine) => {
    const time = readTime(routine.reminder);
    return time ? [{ routine, time }] : [];
  });
  const grouped = new Set(reminded.flatMap(({ routine }) => routine.activityIds));
  const active = activities.filter((a) => !a.archived && (timeOf.has(a.id) || grouped.has(a.id)));
  const horizon = addDays(today, days - 1);
  const lookups = new Map(active.map((a) => [a.id, projectedLookup(a, today, horizon, L)] as const));
  const out: PlannedNotification[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const due: Due[] = [];
    for (const a of active) {
      const PL = lookups.get(a.id)!;
      if (date === today && L(a.id, date)) continue; // already done / minimum / skipped today
      if (!isDue(a, date, PL)) continue;
      const step = a.freq.type === 'cycle' ? (cycleStep(a, date, PL)?.label ?? null) : null;
      due.push({ a, step });
    }
    if (!due.length) continue;
    const notPast = (time: string) => !(opts.now && date === opts.now.date && time <= opts.now.time);
    const named = (list: Due[]) => opts.texts.summaryBody(list.map(({ a, step }) => (step ? `${a.name} (${step})` : a.name)));
    for (const { routine, time } of reminded) {
      // Its steps in its own order, as its run offers them.
      const steps = routine.activityIds.flatMap((id) => due.filter(({ a }) => a.id === id));
      if (steps.length && notPast(time)) out.push({ id: `rou:${routine.id}:${date}`, date, time, kind: 'routine', routineId: routine.id, title: opts.texts.routineTitle?.(routine.name) ?? routine.name, body: named(steps) });
    }
    const dueToday = due.filter(({ a }) => !grouped.has(a.id));
    const folded = opts.morningSummary ? dueToday.filter(({ a }) => timeLE(timeOf.get(a.id)!, opts.morningTime)) : [];
    /** An activity's own reminder, the one the service gives Done and Minimum: "Gym · Legs", "Treatment · 3 of 10". */
    const own = ({ a, step }: Due, time: string): PlannedNotification => {
      const day = courseDay(a, date);
      const body = [a.name, ...(step ? [step] : []), ...(day ? [opts.texts.dayOf(day)] : [])].join(' · ');
      return { id: `act:${a.id}:${date}`, date, time, kind: 'activity', activityId: a.id, title: opts.texts.dueToday(a.name, step, day), body };
    };
    if (folded.length > 1 && notPast(opts.morningTime)) {
      out.push({
        id: `sum:${date}`,
        date,
        time: opts.morningTime,
        kind: 'summary',
        title: opts.texts.summaryTitle(folded.length),
        body: named(folded),
      });
    }
    // A summary of one would be that activity's reminder without its buttons, and with the defaults (a reminder at
    // 08:00, the summary at 08:00) no reminder ever showed them: it goes as its own reminder, at the summary's time.
    if (folded.length === 1 && notPast(opts.morningTime)) out.push(own(folded[0], opts.morningTime));
    for (const one of dueToday) {
      const time = timeOf.get(one.a.id)!;
      if (!folded.includes(one) && notPast(time)) out.push(own(one, time));
    }
  }
  return out;
}

/** Local Date for a planned notification (device time zone, so travel keeps "8:00 local"). */
export function fireDate(n: PlannedNotification): Date {
  const [y, m, d] = n.date.split('-').map(Number);
  const [hh, mm] = n.time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}
