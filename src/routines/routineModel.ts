/**
 * Routines (TR-94): an ordered group of activities, run one step at a time, each step with a timer or without one.
 * Pure TypeScript: no React, no SQLite and no clock. "Today" and "now" are always passed in, as in the engine.
 *
 * A routine never changes what is due: its run offers only the steps due today, and its "Done" logs one activity for
 * today, as Today's check does. Consistency is still measured per activity, over its own scheduled days.
 */
import { cycleStep, isDue, type Activity, type DateKey, type LogLookup, type LogState } from '../engine';
import { readTime } from '../reminders/planner';

/** Activities run in order. Never changed in place: an edit makes a new object, as with an activity. */
export interface Routine {
  id: string;
  name: string;
  /** Its steps: the activities to do, in order. An activity is in a routine once. */
  activityIds: string[];
  /** The minutes of a step's timer, by its activity's id. A step with none has no timer. */
  stepMinutes?: Record<string, number>;
  /** The local "HH:MM" of its one reminder (TR-170), in place of its steps' own. None for most. */
  reminder?: string | null;
}

/** A routine's name is as long as an activity's. */
export const ROUTINE_NAME_MAX = 30;
/** The longest timer a step takes: three hours. */
export const STEP_MINUTES_MAX = 180;

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);

/** A step's minutes as the app keeps them: a whole number from 1 to `STEP_MINUTES_MAX`, or null for no timer. */
export function stepMinutesOf(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const whole = Math.round(value);
  return whole >= 1 ? Math.min(STEP_MINUTES_MAX, whole) : null;
}

/**
 * A routine as the app can keep it, from anything that claims to be one (a draft, a backup's entry, a row of the
 * database), or null. Its name is trimmed; a step whose activity is not in `known` is left out, and so is the second
 * copy of a step; only the steps kept have minutes. With no name, no id or no step left there is no routine.
 */
export function tidyRoutine(raw: unknown, known: ReadonlySet<string>): Routine | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || !raw.id || typeof raw.name !== 'string' || !Array.isArray(raw.activityIds)) return null;
  const name = raw.name.trim().slice(0, ROUTINE_NAME_MAX);
  const activityIds = [...new Set(raw.activityIds.filter((id): id is string => typeof id === 'string' && known.has(id)))];
  if (!name || !activityIds.length) return null;
  const given = isObject(raw.stepMinutes) ? raw.stepMinutes : {};
  const stepMinutes: Record<string, number> = {};
  for (const id of activityIds) {
    const minutes = stepMinutesOf(given[id]);
    if (minutes !== null) stepMinutes[id] = minutes;
  }
  const reminder = typeof raw.reminder === 'string' ? readTime(raw.reminder) : null;
  return { id: raw.id, name, activityIds, stepMinutes, ...(reminder ? { reminder } : {}) };
}

/** Each of `raw` that is a routine (`tidyRoutine`), once: the last copy of an id listed twice, where the first one was. */
export function tidyRoutines(raw: readonly unknown[], known: ReadonlySet<string>): Routine[] {
  const kept = new Map<string, Routine>();
  for (const entry of raw) {
    const routine = tidyRoutine(entry, known);
    if (routine) kept.set(routine.id, routine);
  }
  return [...kept.values()];
}

/**
 * The routines once an activity is deleted: it is taken out of each one, and a routine left with no step is gone.
 * The same list comes back when no routine had it.
 */
export function withoutActivity(routines: readonly Routine[], activityId: string): readonly Routine[] {
  if (!routines.some((r) => r.activityIds.includes(activityId))) return routines;
  const next: Routine[] = [];
  for (const r of routines) {
    if (!r.activityIds.includes(activityId)) {
      next.push(r);
      continue;
    }
    const activityIds = r.activityIds.filter((id) => id !== activityId);
    if (!activityIds.length) continue;
    const { [activityId]: _gone, ...stepMinutes } = r.stepMinutes ?? {};
    next.push({ ...r, activityIds, stepMinutes });
  }
  return next;
}

/**
 * `list` with the item at `from` moved to `to`, the ones in between shifting by one, as a cycle's steps move
 * (`moveCycleStep`). `to` is kept within the list; the same list comes back when nothing moves.
 */
export function moveItem<T>(list: readonly T[], from: number, to: number): readonly T[] {
  if (!Number.isInteger(from) || from < 0 || from >= list.length || !Number.isFinite(to)) return list;
  const at = Math.max(0, Math.min(list.length - 1, Math.round(to)));
  if (at === from) return list;
  const next = list.filter((_, i) => i !== from);
  next.splice(at, 0, list[from]);
  return next;
}

/** A routine with a step's timer set to `minutes`, or taken off with null. */
export function withStepMinutes(routine: Routine, activityId: string, minutes: number | null): Routine {
  const { [activityId]: _was, ...rest } = routine.stepMinutes ?? {};
  const kept = stepMinutesOf(minutes);
  return { ...routine, stepMinutes: kept === null ? rest : { ...rest, [activityId]: kept } };
}

/** A routine with `activityId` as its last step, or as it is when that activity is a step already. */
export function withStep(routine: Routine, activityId: string): Routine {
  return routine.activityIds.includes(activityId) ? routine : { ...routine, activityIds: [...routine.activityIds, activityId] };
}

/** A routine with that step, and its timer, taken out. */
export function withoutStep(routine: Routine, activityId: string): Routine {
  if (!routine.activityIds.includes(activityId)) return routine;
  return { ...withStepMinutes(routine, activityId, null), activityIds: routine.activityIds.filter((id) => id !== activityId) };
}

/** A routine with the step at `from` moved to `to` (`moveItem`); each step keeps its timer. */
export function withStepMoved(routine: Routine, from: number, to: number): Routine {
  const activityIds = moveItem(routine.activityIds, from, to);
  return activityIds === routine.activityIds ? routine : { ...routine, activityIds: [...activityIds] };
}

/** The minutes of a step's timer, or null when it has none. */
export const minutesOfStep = (routine: Routine, activityId: string): number | null => stepMinutesOf(routine.stepMinutes?.[activityId]);

/** What keeps a draft from being saved: no name, no step. */
export type RoutineError = 'name' | 'steps';
/** Each error's text, as an i18n key. */
export const ROUTINE_ERROR_TEXT: Record<RoutineError, string> = { name: 'routines.errName', steps: 'routines.errSteps' };

/** The errors of a draft, in the order of its form. */
export function routineErrors(draft: Routine): RoutineError[] {
  const errors: RoutineError[] = [];
  if (!draft.name.trim()) errors.push('name');
  if (!draft.activityIds.length) errors.push('steps');
  return errors;
}

/**
 * A routine as its list names it: how many steps it runs and the minutes of their timers, an archived activity left
 * out while it is archived, as a run passes it over.
 */
export function routineTotals(routine: Routine, activities: readonly Activity[]): { steps: number; minutes: number } {
  const running = new Set(activities.filter((a) => !a.archived).map((a) => a.id));
  const ids = routine.activityIds.filter((id) => running.has(id));
  return { steps: ids.length, minutes: ids.reduce((sum, id) => sum + (minutesOfStep(routine, id) ?? 0), 0) };
}

/** One step of a routine as its run offers it today. */
export interface RunStep {
  activity: Activity;
  /** What today already has for it: done, the minimum or skipped; null while it is still to do. */
  state: LogState | null;
  /** The minutes of its timer, or null. */
  minutes: number | null;
  /** The step of its cycle today ("Push"), or null when it is no cycle. */
  cycle: string | null;
}

/**
 * The steps a run of `routine` offers on `today`, in the routine's order: its activities that are due today. One
 * that is archived is passed over while it is, and so is one that was deleted. A step already logged today is still
 * offered, with what it was logged as, so the run can show it as done.
 */
export function runSteps(routine: Routine, activities: readonly Activity[], today: DateKey, L: LogLookup): RunStep[] {
  const byId = new Map(activities.map((a) => [a.id, a] as const));
  const steps: RunStep[] = [];
  for (const id of routine.activityIds) {
    const activity = byId.get(id);
    if (!activity || activity.archived || !isDue(activity, today, L)) continue;
    const cycle = activity.freq.type === 'cycle' ? (cycleStep(activity, today, L)?.label ?? null) : null;
    steps.push({ activity, state: L(id, today), minutes: minutesOfStep(routine, id), cycle });
  }
  return steps;
}

/**
 * The steps a run started with, each with what `today` has for it now: the run's own "Done", or a log made elsewhere
 * since. They stay the run's steps whatever has changed since it started. A log made on another day in the meantime
 * (a reminder's "Done" from the day before) can leave an activity that counts from the last time not due today, and a
 * run that worked its steps out again would lose that step from under the one on screen.
 */
export function stepsNow(steps: readonly RunStep[], today: DateKey, L: LogLookup): RunStep[] {
  return steps.map((s) => {
    const state = L(s.activity.id, today);
    return state === s.state ? s : { ...s, state };
  });
}

/** A routine as Today offers to start it: how many of its steps are still to do today, and the minutes of their timers. */
export interface TodayEntry {
  routine: Routine;
  steps: number;
  minutes: number;
}

/**
 * The routines Today offers to start, in their order: each one with at least one step due today and not logged yet.
 * It counts what is left: a step done already, from Today's list or an earlier run, is not counted again.
 */
export function todayEntries(routines: readonly Routine[], activities: readonly Activity[], today: DateKey, L: LogLookup): TodayEntry[] {
  const entries: TodayEntry[] = [];
  for (const routine of routines) {
    const left = runSteps(routine, activities, today, L).filter((s) => s.state === null);
    if (left.length) entries.push({ routine, steps: left.length, minutes: left.reduce((sum, s) => sum + (s.minutes ?? 0), 0) });
  }
  return entries;
}

/**
 * A step's timer, kept as clock times and never as a count of ticks, so it is still right after the app was in the
 * background or the phone asleep: how long it ran before its last start, and when that start was (null while it is
 * paused). Times are milliseconds, as `Date.now()` gives them.
 */
export interface Timer {
  ranMs: number;
  since: number | null;
}

/** A timer that has not run. */
export const NO_TIMER: Timer = { ranMs: 0, since: null };

const MINUTE_MS = 60_000;

/** How long `timer` has run at `now`, never past the step's `minutes`: a timer stops at its end. */
export function ranMs(timer: Timer, now: number, minutes: number): number {
  const running = timer.since === null ? 0 : Math.max(0, now - timer.since);
  return Math.min(minutes * MINUTE_MS, timer.ranMs + running);
}

/** How long is left on it at `now`. */
export const leftMs = (timer: Timer, now: number, minutes: number): number => minutes * MINUTE_MS - ranMs(timer, now, minutes);

/** Whether it is counting at `now`: started, not paused, and with time left. */
export const isRunning = (timer: Timer, now: number, minutes: number): boolean => timer.since !== null && leftMs(timer, now, minutes) > 0;

/** `timer` started at `now`, or as it is when it is already counting or has reached its end. */
export function startTimer(timer: Timer, now: number, minutes: number): Timer {
  if (timer.since !== null || leftMs(timer, now, minutes) <= 0) return timer;
  return { ranMs: timer.ranMs, since: now };
}

/** `timer` paused at `now`, keeping the time it ran. */
export const pauseTimer = (timer: Timer, now: number, minutes: number): Timer => ({ ranMs: ranMs(timer, now, minutes), since: null });

/** A length of time as a timer shows it, "9:05" or "1:02:30", a second begun counting whole, so it reads 0:00 only at its end. */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * The value a step's "Done" logs. An activity logged in minutes takes the minutes its timer ran, rounded, and at
 * least 1, when a timer ran; with no timer, or one never started, it logs no value. One logged as an amount, or as a
 * check alone, logs no value: a timer says nothing about pages.
 */
export function timedValue(activity: Pick<Activity, 'record'>, timer: Timer | undefined, now: number, minutes: number | null): number | null {
  if (activity.record !== 'minutes' || !timer || minutes === null) return null;
  const ran = ranMs(timer, now, minutes);
  return ran > 0 ? Math.max(1, Math.round(ran / MINUTE_MS)) : null;
}

/**
 * A run of a routine: the steps it offers, fixed as it starts (the ids of their activities, in order), the one on
 * screen, and each step's timer. `at` equal to the number of steps means the run has reached its end.
 */
export interface Run {
  stepIds: string[];
  at: number;
  timers: Record<string, Timer>;
}

/** A run that starts now on `steps`: at the first one still to do, or at its end when none is. */
export function startRun(steps: readonly RunStep[]): Run {
  const first = steps.findIndex((s) => s.state === null);
  return { stepIds: steps.map((s) => s.activity.id), at: first < 0 ? steps.length : first, timers: {} };
}

/** Whether the run has passed its last step. */
export const runOver = (run: Run): boolean => run.at >= run.stepIds.length;

/** The id of the activity of the step on screen, or null at the end. */
export const currentStep = (run: Run): string | null => run.stepIds[run.at] ?? null;

/** The run with the timer of the step on screen paused at `now`: leaving a step never leaves its timer counting. */
function settled(run: Run, now: number, minutes: number | null): Run {
  const id = currentStep(run);
  const timer = id === null ? undefined : run.timers[id];
  if (id === null || !timer || minutes === null || timer.since === null) return run;
  return { ...run, timers: { ...run.timers, [id]: pauseTimer(timer, now, minutes) } };
}

/** On to the next step, or to the end after the last one. `minutes` is the timer of the step being left. */
export function goOn(run: Run, now: number, minutes: number | null): Run {
  if (runOver(run)) return run;
  return { ...settled(run, now, minutes), at: run.at + 1 };
}

/** Back to the step before, from a step or from the end; the first step stays. */
export function goBack(run: Run, now: number, minutes: number | null): Run {
  if (run.at <= 0) return run;
  return { ...settled(run, now, minutes), at: run.at - 1 };
}

/**
 * How long after the step on screen changes a tap on "Done", "Skip this step", "Next" or "Previous" is taken as the
 * end of the tap that changed it. The next step's buttons are drawn where the last one's were, so the second tap of a
 * double tap would log a step nobody has looked at yet, and a run has no undo. 300 ms is the longest Android itself
 * takes two taps for a double tap.
 */
export const STEP_SETTLE_MS = 300;

/**
 * Whether a tap at `now` comes too soon after the step was put on screen at `shownAt` (null while the run shows the
 * step it opened on). A clock set back in between is no reason to refuse taps for long: only the distance counts.
 */
export const tooSoon = (shownAt: number | null, now: number): boolean => shownAt !== null && Math.abs(now - shownAt) < STEP_SETTLE_MS;

/** Starts the timer of the step on screen, or pauses it while it is counting. */
export function toggleTimer(run: Run, now: number, minutes: number | null): Run {
  const id = currentStep(run);
  if (id === null || minutes === null) return run;
  const timer = run.timers[id] ?? NO_TIMER;
  const next = isRunning(timer, now, minutes) ? pauseTimer(timer, now, minutes) : startTimer(timer, now, minutes);
  return next === timer ? run : { ...run, timers: { ...run.timers, [id]: next } };
}
