/**
 * The app's side of the home-screen widget (TR-91). The widget is drawn with the app closed, by native code that has
 * no database: after each change that shows on it the app leaves it a sheet (src/widget/model.ts), and that code
 * (modules/widget) draws it. A check tapped on the widget marks the day there and then, on top of the sheet; the mark
 * waits on the native side until the store logs it here: at launch, at each return to the foreground, and at once
 * while the app runs. Inert on the web and in a build without the module.
 */
import { AppState, Platform } from 'react-native';
import { track } from '../analytics';
import type { AppState as Store } from '../store/appStore';
import { appStore, logLookup } from '../store/appStore';
import { proAccess } from '../store/entitlements';
import { rescheduleReminders } from '../reminders/service';
import { markResult, readMarks } from '../shortcuts/model';
import { publishShortcuts } from '../shortcuts/service';
import { widgetSheet } from './model';
import { widgetNative, type WidgetSize } from './native';

let written = '';

/**
 * How long after a change the sheet is handed over. Working it out takes a few milliseconds on a fast phone and tens on
 * a slow one, and nobody sees the widget while the app is on screen: so it waits until the tap that made the change is
 * done with, and goes at once when the app is left.
 */
export const PUBLISH_WAIT_MS = 300;

/**
 * Hands the native side the sheet, if anything on it changed. While the screens are up the store's watcher calls it;
 * the reminders' background task on Android, which runs without them, calls it itself.
 */
export function publishWidget(): void {
  const native = widgetNative;
  if (!native) return;
  const { activities, today, logs, lang, themeMode, cellStyle, accentMode } = appStore.getState();
  const next = JSON.stringify(widgetSheet({ activities, today, lang, themeMode, cellStyle, accentMode, access: proAccess(Platform.OS) }, logLookup(logs)));
  if (next === written) return;
  try {
    native.write(next);
    written = next;
  } catch {
    // The phone refused the file (no room left, say): the sheet stays to be written, with the next change or the next
    // return to the app, and nothing of the app stops for a widget.
  }
}

async function logMarks(): Promise<void> {
  const native = widgetNative;
  const marks = readMarks(native?.marks() ?? '');
  if (!marks.length) return;
  appStore.refreshToday();
  let logged = 0;
  for (const mark of marks) {
    // A mark names its day: the widget showed that day as due and has drawn it as done since.
    if (!mark.date) continue;
    const { activities, logs, today } = appStore.getState();
    const result = markResult(mark, activities, today, logLookup(logs));
    if (result.kind !== 'done') continue;
    await appStore.setLog(result.activity.id, result.date, 'done');
    track('complete', { source: 'widget' });
    logged += 1;
  }
  // At once, not on the watchers' timers: the phone may have woken the app for this alone, and suspends it again.
  // The sheet first, then the marks: a mark drawn on a sheet that has its day done already changes nothing, while the
  // old sheet without its marks would show the day not done to a widget drawn in between.
  publishWidget();
  try {
    native?.drop(marks.length); // which has the widgets drawn again, from the same sheet too
  } catch {
    // They are read again the next time, and a day that has its log keeps it.
  }
  if (logged) {
    publishShortcuts();
    await rescheduleReminders();
  }
}

let draining: Promise<void> = Promise.resolve();
/** Logs the marks waiting. One run at a time: a mark that comes while one runs waits for the next. */
export function drainWidgetMarks(): Promise<void> {
  draining = draining.then(logMarks).catch(() => {}); // a write that fails leaves its mark for the next time
  return draining;
}

/** From the store's first load on (app/_layout.tsx). Returns the way to stop. */
export function startWidget(): () => void {
  const native = widgetNative;
  if (!native) return () => {};
  // Before the first read, so a mark made in between is heard.
  const marked = native.addListener('onMark', () => void drainWidgetMarks());
  let waiting: ReturnType<typeof setTimeout> | null = null;
  const publishNow = () => {
    if (waiting) clearTimeout(waiting);
    waiting = null;
    publishWidget();
  };
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active') void drainWidgetMarks();
    // Leaving the app: the home screen, and the widget on it, is what comes next.
    else if (waiting) publishNow();
  });
  void drainWidgetMarks();
  publishWidget();
  let read = pick(appStore.getState());
  const unsubscribe = appStore.subscribe(() => {
    const next = pick(appStore.getState());
    if (next.every((v, i) => v === read[i])) return;
    read = next;
    // Not inside the tap that changed it: see PUBLISH_WAIT_MS. Changes made meanwhile are handed over together.
    waiting ??= setTimeout(publishNow, PUBLISH_WAIT_MS);
  });
  // Deleting all data takes what waits outside the database too.
  const stopWipes = appStore.onWipe(() => {
    written = '';
    native.clear();
  });
  return () => {
    if (waiting) clearTimeout(waiting);
    marked.remove();
    foreground.remove();
    unsubscribe();
    stopWipes();
  };
}

/**
 * What shows on the widget: nothing else in the store matters to it. Whether the phone has Pro is part of it (TR-96):
 * the widget opens the moment Pro is bought or restored, and goes back to its preview when it ends.
 */
const pick = (s: Store) => [s.activities, s.logs, s.today, s.lang, s.themeMode, s.cellStyle, s.accentMode, s.pro];

/** Android: whether Settings can offer to put the widget on the home screen. */
export const canPinWidget = (): boolean => widgetNative?.canPin?.() ?? false;

/** Android: asks the home screen for the widget of that size. False when the launcher cannot be asked. */
export const pinWidget = (size: WidgetSize): boolean => widgetNative?.pin?.(size) ?? false;
