/**
 * How a routine is worded where it is listed and offered (TR-94), in the app's language. Kept apart from
 * routineModel.ts, which knows no language.
 */
import { t, tCount, type Lang } from '../i18n';

/**
 * "3 steps · 25 min": how many steps and the minutes of their timers, the minutes left out when no step has one.
 * `sep` is " · " on screen and ", " for a screen reader, which pauses at a comma.
 */
export function routineDetail(steps: number, minutes: number, sep = ' · ', lang?: Lang): string {
  return [tCount('routines.steps', steps, {}, lang), minutes ? `${minutes} ${t('today.minutesUnit', undefined, lang)}` : ''].filter(Boolean).join(sep);
}

/** A step's timer as its row says it: "5 min", or "No timer". */
export function timerText(minutes: number | null, lang?: Lang): string {
  return minutes === null ? t('routines.noTimer', undefined, lang) : `${minutes} ${t('today.minutesUnit', undefined, lang)}`;
}
