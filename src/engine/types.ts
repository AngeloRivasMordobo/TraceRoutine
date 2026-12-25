/**
 * TraceRoutine frequency engine — shared types.
 * Pure TypeScript: no React, no SQLite, no Intl. Dates are `YYYY-MM-DD` keys.
 */

/** Calendar date as `YYYY-MM-DD` (local calendar day, never a timestamp). */
export type DateKey = string;

/**
 * What a log records besides its state: `check` is the tick alone; `minutes` and `amount` also keep a number
 * (`Log.value`), in minutes or in the activity's `unit`.
 */
export type RecordType = 'check' | 'minutes' | 'amount';

/**
 * The rule an activity follows. Each type reads its own fields of `FrequencyRule`:
 * - `daily`: every day.
 * - `everyN`: every `n` days, following the calendar or counting from the last time (`anchor`).
 * - `weekdays`: on fixed days of the week (`days`).
 * - `perWeek`: `times` times a week, on any days of a Monday-to-Sunday week.
 * - `cycle`: a rotation of `steps`, rest steps included, following the calendar or waiting until you do it (`anchor`).
 */
export type FrequencyType = 'daily' | 'everyN' | 'weekdays' | 'perWeek' | 'cycle';

/**
 * What happens when you miss a day.
 * - `calendar`: the schedule is anchored to the start date (due 1, 3, 5… no matter what).
 * - `relative`: the schedule counts from the last time you did it.
 */
export type Anchor = 'calendar' | 'relative';

/**
 * What was logged for a day, as docs/glossary.md defines it:
 * - `done`: the full version. Counts as a hit.
 * - `min`: the minimum version, on a bad day. Counts as a hit.
 * - `skip`: skipped on purpose, with an optional reason (`Log.reason`). Counts as a miss. It does not restart
 *   "every N days, counting from the last time", does not count towards "X times a week", and moves a cycle
 *   that waits until you do it to its next step.
 * A day with no log has no entry: the lookup returns null.
 */
export type LogState = 'done' | 'min' | 'skip';

/** One step of a cycle, e.g. Push, Pull, Legs or Rest. */
export interface CycleStep {
  label: string;
  /** A rest step is never due and is consumed on its own as the day passes. */
  rest?: boolean;
}

/**
 * How often an activity is due. `type` picks the rule and the fields it reads; the other fields are ignored.
 * `validateRule` (presets.ts) checks the ranges given below.
 */
export interface FrequencyRule {
  type: FrequencyType;
  /** everyN: interval in days (1–30). */
  n?: number;
  /** weekdays: JS weekday numbers, Sunday = 0 … Saturday = 6. */
  days?: number[];
  /** perWeek: how many times per week (1–7). */
  times?: number;
  /** cycle: ordered steps, e.g. Push / Pull / Legs / Rest. */
  steps?: CycleStep[];
  /** everyN and cycle only. Defaults to `calendar`. */
  anchor?: Anchor;
}

/**
 * Dates an activity is frozen over (TR-167), both included; `to` null is "until I resume". A paused day is never due and
 * counts neither for nor against (src/engine/pauses.ts).
 */
export interface Pause {
  from: DateKey;
  to: DateKey | null;
}

/** What the phone's health store can confirm (TR-101): the day's steps, a workout, or the night's sleep. */
export type HealthMetric = 'steps' | 'workout' | 'sleep';

/**
 * A goal the health store confirms for an activity (TR-101): that many steps, minutes of one workout, or hours of sleep.
 * A day that reaches it is logged on its own (src/health). The engine does not read it.
 */
export interface HealthLink {
  metric: HealthMetric;
  goal: number;
}

/**
 * Something the user keeps up, with its own frequency. It can only be due inside its window, from `start` to
 * `end`, both included (no `end`: open-ended). An archived activity keeps its logs, and `dueToday` leaves it out.
 * Never changed in place: an edit makes a new object (see `LogLookup`).
 */
export interface Activity {
  id: string;
  name: string;
  icon: string;
  color: string;
  record: RecordType;
  unit?: string | null;
  /** Minimum version for bad days, e.g. "Walk 10 min". */
  minimal?: string | null;
  start: DateKey;
  end?: DateKey | null;
  /** Local time "HH:MM" or null when reminders are off. */
  reminder?: string | null;
  archived?: boolean;
  /**
   * The day it was archived, cleared when it is brought back (TR-115). Its history ends there in the stats, so the
   * days after it are not misses. An activity archived before the app kept this day has none; the stats then end its
   * history at its last log.
   */
  archivedOn?: DateKey | null;
  /** The dates it is paused over, the earliest first, none overlapping (`tidyPauses`). None for most. */
  pauses?: readonly Pause[];
  /** Its area of life (TR-169, src/areas/areas.ts), which the engine never reads. None for most. */
  area?: string | null;
  /** The health goal that logs it on its own (TR-101). None for most. */
  health?: HealthLink | null;
  freq: FrequencyRule;
  /**
   * The Trace app that asked for this activity, when it was created from one of its links (docs/trace-family-v1.md
   * §2): kept so the editor can offer «Abrir en <app>». None for every activity made in TraceRoutine. The engine
   * never reads it.
   */
  family?: FamilyOrigin | null;
}

/**
 * Who asked for an activity through a `trace-family/v1` link: the app's catalogue key ('objective', 'mastery'), its
 * `ref` (opaque, handed back unchanged) and the scheme of the build it came from ('traceobjective-qa'), where
 * «Abrir en <app>» goes. src/family/links.ts checks all three against the catalogue.
 */
export interface FamilyOrigin {
  app: string;
  ref: string;
  scheme: string;
}

/**
 * One activity's log for one day. A day has at most one, and a day with nothing logged has none.
 * `value` holds the minutes or the amount (see `RecordType`), `reason` why a day was skipped, as one of the
 * sheet's reason keys (never free text), and `note` the user's own words.
 */
export interface Log {
  activityId: string;
  date: DateKey;
  state: LogState;
  value?: number | null;
  note?: string | null;
  reason?: string | null;
  /** 'health': the app logged it from the health store (TR-101). Left out once the user logs the day. */
  origin?: 'health' | null;
}

/**
 * How the engine reads logs. Decouples it from the database.
 *
 * A lookup is a snapshot of the logs: the engine keeps what it works out from each lookup and activity (see
 * `lastDoneBefore` and `cycleStep`), so a day it has read must keep its answer for as long as the lookup is
 * used. When the logs change, build a new lookup; the store hands out one per logs object (`logLookup`) and
 * never changes a logs object in place. Filling a lookup in as you go is fine only for days not read yet,
 * which is how `projectedLookup` and `simulatePerfect` build theirs: they add a day right after asking
 * whether it is due, and that question reads only the days before it. Activities follow the same rule: an
 * edit makes a new object, never a change in place.
 */
export type LogLookup = (activityId: string, date: DateKey) => LogState | null;

/** Visual state of one grid cell. */
export type CellState =
  | 'done'
  | 'min'
  | 'skip'
  | 'pending' // today, due, no log yet
  | 'missed' // past, was due, no log
  | 'future' // due on a future day
  | 'flex' // flexible (perWeek), available in the past/today
  | 'flex-future' // flexible, available in the future
  | 'paused' // inside a pause, with no log (TR-167)
  | 'none'; // not due

export interface Consistency {
  hits: number;
  expected: number;
  /** Rounded percentage, or null when nothing was expected. */
  pct: number | null;
}

/** Lookup that always returns null: "no logs". */
export const NO_LOGS: LogLookup = () => null;

/** Done and minimum are hits; a skip, or a day with no log, is not. */
export const isHit = (state: LogState | null | undefined): boolean =>
  state === 'done' || state === 'min';
