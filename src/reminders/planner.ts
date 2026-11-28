/**
 * Pure reminder planning (TR-59, TR-60, TR-110): which local notifications should exist for the next
 * days, given the activities, the logs and the morning-summary setting. Idempotent by design:
 * the service cancels everything and schedules this list.
 */
import { addDays, cycleStep, isDue, projectedLookup, type Activity, type DateKey, type LogLookup } from '../engine';

export interface PlannedNotification {
  id: string;
  date: DateKey;
  /** local "HH:MM" */
  time: string;
  kind: 'activity' | 'summary';
  activityId?: string;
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
  /** Skip notifications already in the past today. */
  now?: { date: DateKey; time: string };
  texts: {
    dueToday: (name: string, step: string | null) => string;
    summaryTitle: (n: number) => string;
    summaryBody: (names: string[]) => string;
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

export function planReminders(activities: Activity[], today: DateKey, L: LogLookup, opts: PlanOptions): PlannedNotification[] {
  const days = opts.days ?? 14;
  const timeOf = new Map<string, string>();
  for (const a of activities) {
    const time = a.archived ? null : readTime(a.reminder);
    if (time) timeOf.set(a.id, time);
  }
  const active = activities.filter((a) => timeOf.has(a.id));
  const horizon = addDays(today, days - 1);
  const lookups = new Map(active.map((a) => [a.id, projectedLookup(a, today, horizon, L)] as const));
  const out: PlannedNotification[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const dueToday: Due[] = [];
    for (const a of active) {
      const PL = lookups.get(a.id)!;
      if (date === today && L(a.id, date)) continue; // already done / minimum / skipped today
      if (!isDue(a, date, PL)) continue;
      const step = a.freq.type === 'cycle' ? (cycleStep(a, date, PL)?.label ?? null) : null;
      dueToday.push({ a, step });
    }
    if (!dueToday.length) continue;
    const folded = opts.morningSummary ? dueToday.filter(({ a }) => timeLE(timeOf.get(a.id)!, opts.morningTime)) : [];
    const notPast = (time: string) => !(opts.now && date === opts.now.date && time <= opts.now.time);
    /** An activity's own reminder, the one the service gives Done and Minimum. */
    const own = ({ a, step }: Due, time: string): PlannedNotification => ({
      id: `act:${a.id}:${date}`, date, time, kind: 'activity', activityId: a.id, title: opts.texts.dueToday(a.name, step), body: step ? `${a.name} · ${step}` : a.name,
    });
    if (folded.length > 1 && notPast(opts.morningTime)) {
      out.push({
        id: `sum:${date}`,
        date,
        time: opts.morningTime,
        kind: 'summary',
        title: opts.texts.summaryTitle(folded.length),
        body: opts.texts.summaryBody(folded.map(({ a, step }) => (step ? `${a.name} (${step})` : a.name))),
      });
    }
    // A summary of one would be that activity's reminder without its buttons, and with the defaults (a reminder at
    // 08:00, the summary at 08:00) no reminder ever showed them: it goes as its own reminder, at the summary's time.
    if (folded.length === 1 && notPast(opts.morningTime)) out.push(own(folded[0], opts.morningTime));
    for (const due of dueToday) {
      const time = timeOf.get(due.a.id)!;
      if (!folded.includes(due) && notPast(time)) out.push(own(due, time));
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
