/**
 * Marks an activity as done from outside the app (TR-172): Siri and the Shortcuts app on an iPhone, the app icon's
 * shortcuts on Android. The native side (modules/shortcuts) never writes the database. It keeps each mark until the
 * store logs it here: at launch, at each return to the foreground, and at once while the app runs. In return it gets
 * what it needs to answer or offer, written again after each change (src/shortcuts/model.ts). Inert on the web.
 */
import { AppState, Platform } from 'react-native';
import { track } from '../analytics';
import type { AppState as Store } from '../store/appStore';
import { appStore, logLookup } from '../store/appStore';
import { requestToday } from '../reminders/openRequest';
import { rescheduleReminders } from '../reminders/service';
import { t } from '../i18n';
import { showToast } from '../ui/toast';
import { launcherShortcuts, markMessage, markResult, readMarks, todaySheet } from './model';
import { shortcutsNative } from './native';

const native = shortcutsNative;
const android = Platform.OS === 'android';

// A shortcut that launched the app opens it on Today: asked for as this file loads, before the tabs first draw, so
// they do not reopen on the tab they were left on (TR-146).
const launchedBy = android && native ? readMarks(native.marks()).at(-1) : undefined;
if (launchedBy) requestToday(launchedBy.activityId);

let written = '';
let names = '';

/**
 * Hands the native side what changed, if anything did. While the screens are up the store's watcher calls it; the
 * reminders' background task on Android, which runs without them, calls it itself.
 */
export function publishShortcuts(): void {
  const { activities, today, logs, lang } = appStore.getState();
  const L = logLookup(logs);
  if (android) {
    const all = activities.filter((a) => !a.archived).map(({ id, name }) => ({ id, name }));
    const due = launcherShortcuts(activities, today, L);
    const gone = t('shortcuts.gone');
    const next = JSON.stringify([all, due, gone]);
    if (next === written) return;
    written = next;
    native?.publish?.(all, due, gone);
    return;
  }
  const sheet = todaySheet(activities, today, L, lang);
  const next = JSON.stringify(sheet);
  if (next === written) return;
  written = next;
  const nextNames = JSON.stringify(sheet.activities);
  native?.write?.(next, nextNames !== names);
  names = nextNames;
}

async function logMarks(): Promise<void> {
  const marks = readMarks(native?.marks() ?? '');
  if (!marks.length) return;
  appStore.refreshToday();
  for (const mark of marks) {
    const { activities, logs, today } = appStore.getState();
    const result = markResult(mark, activities, today, logLookup(logs));
    if (result.kind === 'done') {
      await appStore.setLog(result.activity.id, result.date, 'done');
      track('complete', { source: 'shortcut' });
    }
    // Siri has already answered. A tap on the icon's shortcut opens the app, which says what it did.
    if (android) {
      requestToday(mark.activityId);
      showToast(markMessage(result));
    }
  }
  native?.drop(marks.length);
  // At once, not on the watchers' timers: iOS may have woken the app for this alone, and suspends it again.
  publishShortcuts();
  await rescheduleReminders();
}

let draining: Promise<void> = Promise.resolve();
/** Logs the marks waiting. One run at a time: a mark that comes while one runs waits for the next. */
export function drainMarks(): Promise<void> {
  draining = draining.then(logMarks).catch(() => {}); // a write that fails leaves its mark for the next time
  return draining;
}

/** From the store's first load on (app/_layout.tsx). Returns the way to stop. */
export function startShortcuts(): () => void {
  if (!native) return () => {};
  // Before the first read, so a mark made in between is heard.
  const marked = native.addListener('onMark', () => void drainMarks());
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active') void drainMarks();
  });
  void drainMarks();
  publishShortcuts();
  let read = pick(appStore.getState());
  let queued = false;
  const unsubscribe = appStore.subscribe(() => {
    const next = pick(appStore.getState());
    if (queued || next.every((v, i) => v === read[i])) return;
    queued = true;
    // Several changes made together are handed over once.
    queueMicrotask(() => {
      queued = false;
      read = pick(appStore.getState());
      publishShortcuts();
    });
  });
  // Deleting all data takes what waits outside the database too.
  const stopWipes = appStore.onWipe(() => {
    written = '';
    native?.clear();
  });
  return () => {
    marked.remove();
    foreground.remove();
    unsubscribe();
    stopWipes();
  };
}

/** What the native side is told of: nothing else in the store matters to it. */
const pick = (s: Store) => [s.activities, s.logs, s.today, s.lang];
