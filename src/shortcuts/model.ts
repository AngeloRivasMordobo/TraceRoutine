/**
 * What Siri, the Shortcuts app and Android's launcher know of the app, and what becomes of a day marked from them
 * (TR-172). Pure TypeScript: src/shortcuts/service.ts hands it to the app's own native module, modules/shortcuts.
 *
 * An iPhone answers with the app closed, before any JavaScript has loaded, so the answer cannot come from SQLite or
 * the engine. The app leaves it a sheet instead: which activities there are, which of them are due today and on the
 * days after, what is logged, and the words to answer with, in the app's language. modules/shortcuts/ios/TodaySheet.swift
 * reads it and only looks things up: every rule stays here and in the engine.
 */
import { addDays, dueToday, isDue, type Activity, type DateKey, type LogLookup, type LogState } from '../engine';
import { t, type Lang } from '../i18n';
import { isActive } from '../store/limits';

/** How many days the sheet holds, today included. Past them, Siri asks to open the app once rather than guess. */
export const SHEET_DAYS = 7;

/** The sheet, as TodaySheet.swift reads it: both name the same fields (src/shortcuts/model.test.ts checks them). */
export interface TodaySheet {
  lang: Lang;
  /** The activities one can ask for, in the app's order: none archived, ended or deleted. */
  activities: { id: string; name: string }[];
  /** Each day's activities due, and what is logged that day. */
  days: Record<DateKey, { due: string[]; logged: Record<string, LogState> }>;
  /** The answers, with their {name}, {state}, {n} and {names} left to fill in. */
  texts: { done: string; already: string; notDue: string; gone: string; left: string; leftOne: string; leftNone: string; free: string; stale: string };
  states: Record<LogState, string>;
}

/**
 * The sheet for `today` and the days after it. Those days are as they will be if nothing more is logged, which holds
 * for as long as the app does not run: each log rewrites the sheet, and a day marked from Siri that the app has not
 * taken in yet makes TodaySheet.swift trust no later day.
 */
export function todaySheet(activities: readonly Activity[], today: DateKey, L: LogLookup, lang: Lang): TodaySheet {
  const shown = activities.filter((a) => isActive(a, today));
  const say = (key: string) => t(`shortcuts.${key}`, undefined, lang);
  const state = (s: LogState) => t(`states.${s}`, undefined, lang);
  const days: TodaySheet['days'] = {};
  for (let i = 0; i < SHEET_DAYS; i++) {
    const date = addDays(today, i);
    const logged: Record<string, LogState> = {};
    for (const a of shown) {
      const log = L(a.id, date);
      if (log) logged[a.id] = log;
    }
    days[date] = { due: dueToday(shown, date, L).map((a) => a.id), logged };
  }
  return {
    lang,
    activities: shown.map(({ id, name }) => ({ id, name })),
    days,
    texts: {
      done: say('done'),
      already: say('already'),
      notDue: say('notDue'),
      gone: say('gone'),
      left: say('left'),
      leftOne: say('leftOne'),
      leftNone: say('leftNone'),
      free: t('today.freeDayBody', undefined, lang),
      stale: say('stale'),
    },
    states: { done: state('done'), min: state('min'), skip: state('skip') },
  };
}

/** How many shortcuts the app icon offers on Android. */
export const LAUNCHER_SHORTCUTS = 4;

/** The app icon's shortcuts on Android: the first activities due today with nothing logged, by id. */
export function launcherShortcuts(activities: readonly Activity[], today: DateKey, L: LogLookup): string[] {
  return dueToday([...activities], today, L).filter((a) => !L(a.id, today)).slice(0, LAUNCHER_SHORTCUTS).map((a) => a.id);
}

/**
 * A day marked as done from outside the app, waiting for the store. An iPhone names the day: Siri has already said
 * it is done. Android's launcher names none, since it can offer yesterday's shortcuts until the app runs: the day is
 * the one the app opens on.
 */
export interface Mark {
  activityId: string;
  date?: DateKey;
}

/** The marks the native side holds, as it writes them. Anything else in the file is left out. */
export function readMarks(json: string): Mark[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((m: { activityId?: unknown; date?: unknown } | null) => {
    if (typeof m?.activityId !== 'string') return [];
    return [{ activityId: m.activityId, ...(typeof m.date === 'string' ? { date: m.date } : {}) }];
  });
}

export type MarkResult =
  /** The day to log as done. */
  | { kind: 'done'; activity: Activity; date: DateKey }
  /** It has a log, which stays as it is. */
  | { kind: 'already'; activity: Activity; state: LogState }
  | { kind: 'notDue'; activity: Activity }
  /** Deleted or archived since. */
  | { kind: 'gone' };

/**
 * What becomes of a mark. A day that has a log keeps it, so a mark read twice, or one for a day logged in the app
 * since, changes nothing. One with a day of its own is not checked again against the schedule: the phone answered it
 * from the sheet, and said it was done.
 */
export function markResult(mark: Mark, activities: readonly Activity[], today: DateKey, L: LogLookup): MarkResult {
  const activity = activities.find((a) => a.id === mark.activityId);
  if (!activity || (!mark.date && activity.archived)) return { kind: 'gone' };
  const date = mark.date ?? today;
  const state = L(activity.id, date);
  if (state) return { kind: 'already', activity, state };
  if (!mark.date && !isDue(activity, date, L)) return { kind: 'notDue', activity };
  return { kind: 'done', activity, date };
}

/** What the app says of a tap on one of the icon's shortcuts. */
export function markMessage(result: MarkResult): string {
  if (result.kind === 'gone') return t('shortcuts.gone');
  const { name } = result.activity;
  if (result.kind === 'already') return t('shortcuts.already', { name, state: t(`states.${result.state}`) });
  return result.kind === 'done' ? t('shortcuts.done', { name }) : t('shortcuts.notDue', { name });
}

/** "Mark Read in TraceRoutine", as Siri knows it: the same texts plugins/withAppIntents.js builds its phrases from. */
export function siriPhrases(activity: string): string[] {
  const app = t('app.name');
  return [t('shortcuts.markPhrase', { activity, app }), t('shortcuts.leftPhrase', { app })];
}
