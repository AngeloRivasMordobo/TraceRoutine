/**
 * App state: an external store with `useSyncExternalStore`. Mutations write through
 * to the persister (SQLite on device). `bootstrapStore()` loads everything once.
 */
import { useSyncExternalStore } from 'react';
import { DEFAULT_GRACE_DAYS, isBefore, isGraceDays, isHit, nextLogState, resumedOn, todayKey, withoutPause, withPause, type Activity, type DateKey, type GraceDays, type Log, type LogLookup, type LogState, type Pause } from '../engine';
import { isLang, langFromLocales, resolveLang, setLang as setI18nLang, type Lang } from '../i18n';
import { deviceLocaleTags } from '../i18n/device';
import { appearanceSettings, DEFAULT_APPEARANCE, readAppearance, type AccentMode, type Appearance, type CellStyle, type TodayLayout } from '../ui/appearance';
import type { ThemeMode } from '../ui/theme';
import { createMemoryPersister, createPersister, type Persister, type Snapshot } from '../data/persistence';
import { setAnalyticsOptOut } from '../analytics';
import { readUndone, withUndone } from '../health/undone';
import { isTab, type TabKey } from '../navigation/links';
import type { QaSeed } from '../navigation/qaSeed';
import { QA_BUILD } from '../qa';
import { clockTime, declinedAt, forgotten, readHours, withoutTime, withTime, type Hours } from '../reminders/learnedHour';
import { moveItem, tidyRoutine, tidyRoutines, withoutActivity, type Routine } from '../routines/routineModel';
import { liveTimer, minutesRun, newTimer, readTimer, toggled, valueWith, type ActivityTimer } from '../timer/timerModel';
import { areaOf, type Area } from '../areas/areas';
import { changeNote, mergeNotes, type DailyNote, type NoteChange } from '../wellness/dailyNotes';
import { demoStoreOn, sellsPro, setDemoStoreForQa } from '../purchases/config';
import { hasPro, isBought, setBought, setProForQa } from '../purchases/owned';
import { setEditorVariantForQa } from './experiments';
import { importWithinLimit, isActive, passesActiveLimit, type LimitedImport } from './limits';
import { monthOf, readShareMonth } from './shareLimit';
import { sampleActivities, sampleLogs } from './sample';

export interface AppState extends Appearance {
  ready: boolean;
  lang: Lang;
  themeMode: ThemeMode;
  onboarded: boolean;
  hintDismissed: boolean;
  morningSummary: boolean;
  morningTime: string;
  analyticsOptOut: boolean;
  proInterest: boolean;
  /**
   * Whether this install has TraceRoutine Pro (TR-96): `hasPro()` of src/purchases/owned.ts, mirrored here so the
   * screens, the widget and the reminders' watcher hear when it is bought, restored or ends.
   */
  pro: boolean;
  /** Optional streaks (TR-97): off unless turned on in Settings, and shown only in the advanced stats. */
  streaks: boolean;
  /** How many missed days in a row a streak survives: 0, 1 or 2. */
  streakGrace: GraceDays;
  today: DateKey;
  activities: Activity[];
  /** `${activityId}|${date}` → log */
  logs: Record<string, Log>;
  /** Settings' "Mood and sleep" (TR-95), off by default: with it off, Today, Month and Stats show nothing of them. */
  wellness: boolean;
  /** The days' moods and hours of sleep, by day (TR-95). Kept while the switch is off. Never changed in place. */
  dailyNotes: Record<DateKey, DailyNote>;
  /** The routines, in the user's order (TR-94). Never changed in place: each change makes a new list. */
  routines: readonly Routine[];
  /** The countdown of an activity logged in minutes (TR-168), as it is kept; `appStore.timer()` gives the one to show. */
  timer: ActivityTimer | null;
  /** The area of life picked over the lists (TR-169), in memory only: each launch shows everything. `useShownArea` reads it. */
  area: Area | null;
  /** When each activity has been logged lately (TR-171), to offer moving its reminder. On the phone alone. */
  hours: Hours;
}

const logKey = (activityId: string, date: DateKey) => `${activityId}|${date}`;

let state: AppState = {
  ready: false,
  lang: 'en', // bootstrapStore() replaces it with the saved choice or the device language
  themeMode: 'dark',
  ...DEFAULT_APPEARANCE,
  onboarded: false,
  hintDismissed: false,
  morningSummary: true,
  morningTime: '08:00',
  analyticsOptOut: false,
  proInterest: false,
  pro: false,
  streaks: false,
  streakGrace: DEFAULT_GRACE_DAYS,
  today: todayKey(),
  activities: [],
  logs: {},
  wellness: false,
  dailyNotes: {},
  routines: [],
  timer: null,
  area: null,
  hours: {},
};
let persister: Persister = createMemoryPersister();
/** iOS: a language chosen in Settings → TraceRoutine → Language after an in-app pick wins (see `resolveLang`). */
let followSystemLang = false;
/**
 * The tab the app was last on, which it reopens on (TR-146). It is not in `AppState`: the tabs read it once, as they
 * first draw, and a change tells no listener, since every store change reschedules the reminders.
 */
let lastTab: TabKey = 'index';
/**
 * The day a QA build's seed link pinned "today" to (TR-76, `seedForQa`), until the app is relaunched: it lives in
 * memory only. Never set in any other build, where "today" follows the clock.
 */
let pinnedToday: DateKey | null = null;
/**
 * The calendar month ("2026-12") of the last share that counted against the one a month someone without Pro has
 * (TR-92, src/store/shareLimit.ts), or null. Like `lastTab` it is not in `AppState`: Month reads it as its share
 * button is tapped, and a change tells no listener.
 */
let lastShareMonth: string | null = null;
/**
 * The days the user emptied on an activity linked to the phone's health store (TR-101, src/health/undone.ts), which its
 * checks leave empty. Like `lastTab` it is not in `AppState`: only the checks read it.
 */
let healthUndone: ReadonlySet<string> = new Set();

/** The grace days a setting holds ("0", "1" or "2"), or the default for anything else. */
function readGrace(value: string | undefined): GraceDays {
  const days = value === undefined || value === '' ? NaN : Number(value);
  return isGraceDays(days) ? days : DEFAULT_GRACE_DAYS;
}

/** The settings that save a language the app should start in: on iOS, with the device language it was saved against. */
function langSettings(lang: Lang): Record<string, string> {
  return followSystemLang ? { lang, deviceLang: langFromLocales(deviceLocaleTags()) } : { lang };
}
async function saveLang(lang: Lang): Promise<void> {
  for (const [key, value] of Object.entries(langSettings(lang))) await persister.setSetting(key, value);
}

const listeners = new Set<() => void>();
/** Told as everything is wiped, before the screens change (`onWipe`). */
const wipeListeners = new Set<() => void>();
const wiped = () => wipeListeners.forEach((l) => l());
function emit(next: Partial<AppState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

/**
 * A backup's activities as an import in `mode` would bring them in now (TR-161): those the limit of 5 active ones has
 * no place for come in archived (`importWithinLimit`); with Pro there is no limit (TR-96). A QA build (src/qa.ts) keeps them all active, so
 * docs/performance.md can load 7 and 10 activities.
 */
function importedActivities(snap: Snapshot, mode: 'replace' | 'merge'): LimitedImport {
  if (QA_BUILD) return { activities: snap.activities, archived: 0 };
  return importWithinLimit(mode === 'merge' ? state.activities : [], snap.activities, state.today);
}

const byDay = (notes: readonly DailyNote[]): Record<DateKey, DailyNote> => Object.fromEntries(notes.map((n) => [n.date, n]));

/**
 * Changes the activities of `ids`, each by `change`, in one step: the screens change once, so the reminders are planned
 * once, and the database takes them in one write, all or none (TR-167). Nothing happens when none changes.
 */
function changeActivities(ids: readonly string[], change: (a: Activity) => Activity): void {
  const changed: Activity[] = [];
  const activities = state.activities.map((a) => {
    const next = ids.includes(a.id) ? change(a) : a;
    if (next !== a) changed.push(next);
    return next;
  });
  if (!changed.length) return;
  emit({ activities });
  void persister.importAll({ wipe: false, settings: {}, activities: changed, logs: [] });
}

/** Keeps `timer`, or none, in the state and in the settings. */
function saveTimer(timer: ActivityTimer | null): void {
  emit({ timer });
  void persister.setSetting('timer', timer ? JSON.stringify(timer) : '');
}

/** Keeps the hours activities are logged at (TR-171) in the state and in the settings, when they changed. */
function saveHours(hours: Hours): void {
  if (hours === state.hours) return;
  emit({ hours });
  void persister.setSetting('hours', JSON.stringify(hours));
}

/** The phone's clock as "HH:MM". */
function timeNow(): string {
  const now = new Date();
  return clockTime(now.getHours() * 60 + now.getMinutes());
}

/** `os` is `Platform.OS`, passed in so the store stays free of React Native (and testable in Node). */
export async function bootstrapStore(seedSamples = __DEV__, os = 'unknown'): Promise<void> {
  persister = await createPersister();
  const snap = await persister.load();
  followSystemLang = os === 'ios';
  // First launch follows the device (es-* → Spanish); once the user picks a language, that wins,
  // except on iOS when the language was changed in iOS Settings after the pick.
  const tags = deviceLocaleTags();
  const saved = snap.settings.lang;
  const lang = resolveLang(saved, tags, { followSystem: followSystemLang, pickedOn: snap.settings.deviceLang });
  setI18nLang(lang);
  // Keep the device language next to a saved pick, so the next change in iOS Settings is noticed.
  if (followSystemLang && isLang(saved) && (lang !== saved || snap.settings.deviceLang !== langFromLocales(tags))) await saveLang(lang);
  let activities = snap.activities;
  let logs = snap.logs;
  if (seedSamples && !activities.length && !snap.settings.seeded) {
    activities = sampleActivities(state.today, lang);
    logs = sampleLogs(activities, state.today);
    for (const a of activities) await persister.saveActivity(a);
    for (const l of logs) await persister.setLog(l.activityId, l.date, l.state, l);
    await persister.setSetting('seeded', '1');
  }
  setAnalyticsOptOut(snap.settings.analyticsOptOut === '1');
  lastTab = isTab(snap.settings.lastTab) ? snap.settings.lastTab : 'index';
  lastShareMonth = readShareMonth(snap.settings.lastShareMonth);
  healthUndone = readUndone(snap.settings.healthUndone);
  // What the store account owned when the app last asked (TR-96), so Pro holds from the first screen and with no
  // network. Only in a build that sells Pro on this platform: any other never asks the store, and would keep a
  // value nothing could take back. src/purchases/service.ts asks again as the app starts.
  setBought(sellsPro(os) && snap.settings.pro === '1');
  emit({
    ready: true,
    lang,
    themeMode: (snap.settings.themeMode as ThemeMode | undefined) ?? 'dark',
    ...readAppearance(snap.settings),
    onboarded: snap.settings.onboarded === '1',
    hintDismissed: snap.settings.hintDismissed === '1',
    morningSummary: snap.settings.morningSummary !== '0',
    morningTime: snap.settings.morningTime ?? '08:00',
    analyticsOptOut: snap.settings.analyticsOptOut === '1',
    proInterest: snap.settings.proInterest === '1',
    pro: hasPro(),
    streaks: snap.settings.streaks === '1',
    streakGrace: readGrace(snap.settings.streakGrace),
    activities,
    logs: Object.fromEntries(logs.map((l) => [logKey(l.activityId, l.date), l])),
    wellness: snap.settings.wellness === '1',
    dailyNotes: byDay(snap.dailyNotes ?? []),
    routines: tidyRoutines(snap.routines ?? [], new Set(activities.map((a) => a.id))),
    timer: readTimer(snap.settings.timer),
    hours: readHours(snap.settings.hours),
  });
}

let firstLoad: Promise<void> | null = null;
/**
 * The store's first load in this run of the JavaScript, shared by whoever asks. On Android a reminder's Done tapped
 * with the app closed starts the JavaScript with no screen (src/reminders/backgroundTask.android.ts), and opening the
 * app at that moment brings up the screens in the same run: loading twice could put back a snapshot read before the
 * reminder's log was written. A load that fails can be tried again.
 */
export function ensureStore(seedSamples = __DEV__, os = 'unknown'): Promise<void> {
  if (!firstLoad) {
    firstLoad = bootstrapStore(seedSamples, os).catch((e: unknown) => {
      firstLoad = null;
      throw e;
    });
  }
  return firstLoad;
}

/** The area to show once `added` are created (TR-169): the one picked, unless it would hide one of them. */
const areaShowing = (added: readonly Activity[]): Area | null => (added.every((a) => areaOf(a) === state.area) ? state.area : null);

export const appStore = {
  getState: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /**
   * Told when everything is deleted or replaced (Delete all data, a backup's Replace, a QA seed): what waits outside
   * the database, the days marked from Siri or the launcher (TR-172), belonged to what was here and goes with it.
   */
  onWipe(l: () => void) {
    wipeListeners.add(l);
    return () => { wipeListeners.delete(l); };
  },
  refreshToday() {
    const today = pinnedToday ?? todayKey();
    if (today !== state.today) emit({ today });
  },
  /** The day "today" is pinned to by a QA build's seed link (TR-76), or null: it follows the clock. */
  pinnedToday(): DateKey | null {
    return pinnedToday;
  },
  /**
   * QA builds only (TR-76, src/qa.ts): the end-to-end tests' fixed start, from traceroutine://qa/seed
   * (src/navigation/qaSeed.ts). Everything is replaced in one write, as a backup's Replace is (TR-66): the sample
   * activities and their logs, dated from the seed's day (src/store/sample.ts), none, or none and the onboarding as on
   * a first launch, in the seed's language, with the other settings as on a new install; the privacy choice stays, as
   * Delete all data keeps it. The screens change once it is written, and "today" is then pinned to the seed's day
   * until the app is relaunched: refreshToday, and so the midnight timer, keep it, and the reminders are planned from
   * it. A failed write changes nothing. Any other build ignores it.
   */
  async seedForQa(seed: QaSeed): Promise<void> {
    if (!QA_BUILD) return;
    const onboarded = seed.data !== 'first-launch';
    const activities = seed.data === 'sample' ? sampleActivities(seed.today, seed.lang) : [];
    const logs = seed.data === 'sample' ? sampleLogs(activities, seed.today) : [];
    const settings: Record<string, string> = {
      ...langSettings(seed.lang),
      seeded: '1',
      analyticsOptOut: state.analyticsOptOut ? '1' : '0',
      ...(onboarded ? { onboarded: '1' } : {}),
    };
    await persister.importAll({ wipe: true, settings, activities, logs });
    wiped();
    pinnedToday = seed.today;
    setProForQa(seed.pro);
    // The seed's `store=demo` sells from a made-up catalogue until the app is relaunched (src/purchases/demo.ts); a
    // purchase made before the seed is forgotten with the rest, and the store account is asked again at the next
    // return to the app.
    setDemoStoreForQa(seed.store === 'demo');
    setBought(false);
    setEditorVariantForQa(seed.editor ?? 'form');
    lastTab = 'index';
    lastShareMonth = null;
    healthUndone = new Set();
    setI18nLang(seed.lang);
    emit({
      today: seed.today,
      lang: seed.lang,
      themeMode: 'dark',
      ...DEFAULT_APPEARANCE,
      onboarded,
      hintDismissed: false,
      morningSummary: true,
      morningTime: '08:00',
      proInterest: false,
      pro: hasPro(),
      streaks: false,
      streakGrace: DEFAULT_GRACE_DAYS,
      activities,
      logs: Object.fromEntries(logs.map((l) => [logKey(l.activityId, l.date), l])),
      wellness: false,
      dailyNotes: {},
      routines: [], // the wipe took them
      timer: null,
      area: null,
      hours: {},
    });
  },
  setLang(lang: Lang) {
    setI18nLang(lang);
    emit({ lang });
    void saveLang(lang);
  },
  setThemeMode(themeMode: ThemeMode) {
    emit({ themeMode });
    void persister.setSetting('themeMode', themeMode);
  },
  /**
   * The appearance choices of Settings (TR-98, src/ui/appearance.ts): how Month draws its days, how Today lays out
   * what is due, and whether each activity keeps its own colour. Each is a setting like the theme: it changes what
   * is drawn and nothing else, so no activity, log or screen is touched.
   */
  setCellStyle(cellStyle: CellStyle) {
    emit({ cellStyle });
    void persister.setSetting('cellStyle', cellStyle);
  },
  setTodayLayout(todayLayout: TodayLayout) {
    emit({ todayLayout });
    void persister.setSetting('todayLayout', todayLayout);
  },
  setAccentMode(accentMode: AccentMode) {
    emit({ accentMode });
    void persister.setSetting('accentMode', accentMode);
  },
  completeOnboarding() {
    emit({ onboarded: true });
    void persister.setSetting('onboarded', '1');
  },
  dismissHint() {
    emit({ hintDismissed: true });
    void persister.setSetting('hintDismissed', '1');
  },
  /** The tab the app reopens on (TR-146): the last one it showed, Today until then. */
  lastTab(): TabKey {
    return lastTab;
  },
  /** Each tab the app shows (see `lastTab`). Saved as it changes; no listener is told. */
  setLastTab(tab: TabKey) {
    if (tab === lastTab) return;
    lastTab = tab;
    void persister.setSetting('lastTab', tab);
  },
  /** The month of the last share that counted against the one a month (TR-92), or null: see `markShared`. */
  lastShareMonth(): string | null {
    return lastShareMonth;
  },
  /**
   * A month was shared without Pro (TR-92): this calendar month's one share is used. Kept in the settings, through
   * a backup restored with Replace and through Delete all data, so neither gives the month's share back. No listener
   * is told.
   */
  markShared() {
    const month = monthOf(state.today);
    if (month === lastShareMonth) return;
    lastShareMonth = month;
    void persister.setSetting('lastShareMonth', month);
  },
  /**
   * Log one day as `next`, or clear it with null. `extra` is the rest of the log (value, reason, note). The day
   * keeps its note through a change of state unless `extra` names one (`note: null` removes it): a tap in Today
   * or Month and a notification action pass no note, and each one used to drop what the user wrote (TR-121).
   * Clearing the day drops the note with the log. The minutes or amount logged stay the same way through a change
   * between done and the minimum unless `extra` names a value (`value: null` removes it), as Today and Month keep
   * them (TR-44): a reminder's Done or Minimum passes none, and over a day logged with 10 minutes it used to erase
   * them. A skip or an empty day has no value. The persister gets the whole log, kept note and value included, since
   * the database writes every column of the row. Resolves once the database has it: a reminder's Done with the
   * app closed waits for that before its run ends (TR-151); the screens need not wait.
   */
  setLog(activityId: string, date: DateKey, next: LogState | null, extra: Partial<Log> = {}): Promise<void> {
    const logs = { ...state.logs };
    const key = logKey(activityId, date);
    const prev = state.logs[key];
    const keepNote = 'note' in extra || prev?.note == null ? {} : { note: prev.note };
    const keepValue = 'value' in extra || prev?.value == null || !isHit(prev.state) || !isHit(next) ? {} : { value: prev.value };
    if (next) logs[key] = { activityId, date, state: next, ...keepNote, ...keepValue, ...extra };
    else delete logs[key];
    // Emptied by the user: the health checks leave that day alone (TR-101). Any other log made here has no `origin`, so
    // one Health had made is the user's from now on.
    if (!next && state.activities.some((a) => a.id === activityId && a.health)) {
      healthUndone = withUndone(healthUndone, key, state.today);
      void persister.setSetting('healthUndone', JSON.stringify([...healthUndone]));
    }
    // The hour it is logged at (TR-171): only a day marked on the day itself says when it is usually done, and only an
    // activity with a reminder has one to move.
    const timed = date === state.today && !!state.activities.find((a) => a.id === activityId)?.reminder;
    const hours = !timed ? state.hours : isHit(next) ? withTime(state.hours, activityId, date, timeNow()) : withoutTime(state.hours, activityId, date);
    const learned = hours !== state.hours;
    emit({ logs, hours });
    const written = persister.setLog(activityId, date, next, next ? logs[key] : {});
    if (learned) void persister.setSetting('hours', JSON.stringify(hours));
    return written;
  },
  /** The days the user emptied that a health check must leave empty (TR-101), as `logKey` writes them. */
  healthUndone(): ReadonlySet<string> {
    return healthUndone;
  },
  /**
   * Logs what the phone's health store confirmed (TR-101), all in one step: the screens change once, so the reminders
   * are planned once. `healthLogs` (src/health/health.ts) picked the days on the state as it is now, so nothing the
   * user logged or undid is among them.
   */
  logFromHealth(found: readonly Log[]): Promise<void> {
    emit({ logs: { ...state.logs, ...Object.fromEntries(found.map((l) => [logKey(l.activityId, l.date), l])) } });
    return persister.importAll({ wipe: false, settings: {}, activities: [], logs: [...found] });
  },
  /**
   * The Month grid's tap (TR-51): the day's next state in done → minimum → skipped → empty, which it returns. A
   * value the day had stays while it is done or the minimum (TR-44): the first tap used to erase it. A skip has no
   * value. The note stays until the day is emptied (see `setLog`).
   */
  cycleLog(activityId: string, date: DateKey): LogState | null {
    const prev = state.logs[logKey(activityId, date)];
    const next = nextLogState(prev?.state ?? null);
    appStore.setLog(activityId, date, next, isHit(next) && prev?.value != null ? { value: prev.value } : {});
    return next;
  },
  /** Settings' "Mood and sleep" switch (TR-95). Turning it off hides the row on Today, the row in Month and Stats' card; what was logged stays stored. */
  setWellness(wellness: boolean) {
    emit({ wellness });
    void persister.setSetting('wellness', wellness ? '1' : '0');
  },
  /**
   * A day's mood, its hours of sleep, or both (TR-95): `change` names what a tap sets, null clearing it, and the rest
   * of the day stays. A day left with neither has no note. A day to come cannot be logged. It is no log of an
   * activity: nothing that is due, done or counted reads it. Resolves once the database has it.
   */
  setDailyNote(date: DateKey, change: NoteChange): Promise<void> {
    if (isBefore(state.today, date)) return Promise.resolve();
    const prev = state.dailyNotes[date];
    const next = changeNote(prev, date, change);
    if (!prev && !next) return Promise.resolve();
    const dailyNotes = { ...state.dailyNotes };
    if (next) dailyNotes[date] = next;
    else delete dailyNotes[date];
    emit({ dailyNotes });
    return persister.setDailyNote(next ?? { date, mood: null, sleepHours: null });
  },
  upsertActivity(a: Activity) {
    const i = state.activities.findIndex((x) => x.id === a.id);
    const was = state.activities[i]?.reminder ?? null;
    const activities = i >= 0 ? state.activities.map((x) => (x.id === a.id ? a : x)) : [...state.activities, a];
    emit({ activities, ...(i < 0 ? { area: areaShowing([a]) } : {}) });
    void persister.saveActivity(a);
    // A reminder that changes starts over: the usual hour is learned against the new one (TR-171).
    if (i >= 0 && state.hours[a.id] && (a.reminder ?? null) !== was) saveHours(forgotten(state.hours, a.id));
  },
  /**
   * Several new activities at once, as a template creates them (TR-93): all of them, or none (false) when the limit
   * of active activities has no place for every one, counted as each is added (`passesActiveLimit`). The screens
   * change once, so the reminders are planned once, and the database takes them in one write, all or none, in their
   * order (`importAll`, TR-66), as a backup's activities go in.
   */
  createActivities(list: readonly Activity[]): boolean {
    if (!list.length) return false;
    let activities = state.activities;
    for (const a of list) {
      if (passesActiveLimit(activities, a, state.today)) return false;
      activities = [...activities.filter((x) => x.id !== a.id), a];
    }
    emit({ activities, area: areaShowing(list) });
    void persister.importAll({ wipe: false, settings: {}, activities: [...list], logs: [] });
    return true;
  },
  /**
   * Archive an activity or bring it back. Bringing one back when the active limit is already reached
   * changes nothing and returns false, so the caller can say why; archiving always succeeds.
   * Archiving keeps the day (`archivedOn`), where the stats end its history (TR-115); bringing it back clears it,
   * and archiving one that already is keeps the day it was first archived.
   */
  setArchived(id: string, archived: boolean): boolean {
    const a = state.activities.find((x) => x.id === id);
    if (!a) return false;
    const archivedOn = !archived ? null : a.archived ? a.archivedOn ?? null : state.today;
    const next = { ...a, archived, archivedOn };
    if (passesActiveLimit(state.activities, next, state.today)) return false;
    appStore.upsertActivity(next);
    return true;
  },
  /** Pauses those activities over `pause` (TR-167): none of its days is due, reminded of or counted. Joined with a pause it touches. */
  pauseActivities(ids: readonly string[], pause: Pause) {
    changeActivities(ids, (a) => withPause(a, pause));
  },
  /** Resumes those activities today (TR-167): the pause they are in ended yesterday, its days kept paused. */
  resumeActivities(ids: readonly string[]) {
    changeActivities(ids, (a) => resumedOn(a, state.today));
  },
  /** Takes `pause` away from those activities, as if it had never been (TR-167): its days are due again, the past ones too. */
  removePause(ids: readonly string[], pause: Pause) {
    changeActivities(ids, (a) => withoutPause(a, pause));
  },
  /**
   * Deletes an activity with its history. It also leaves every routine it was a step of, and a routine left with no
   * step is deleted (TR-94): the database does the same as it deletes the activity.
   */
  deleteActivity(id: string) {
    const logs = Object.fromEntries(Object.entries(state.logs).filter(([, l]) => l.activityId !== id));
    emit({ activities: state.activities.filter((a) => a.id !== id), logs, routines: withoutActivity(state.routines, id) });
    saveHours(forgotten(state.hours, id));
    void persister.deleteActivity(id);
  },
  /**
   * Saves a routine, new or changed (TR-94), as the app can keep it (`tidyRoutine`): its name trimmed, each step an
   * activity that exists, once. A new one goes last. With no name or no such step it saves nothing and returns false.
   */
  upsertRoutine(routine: Routine): boolean {
    const tidy = tidyRoutine(routine, new Set(state.activities.map((a) => a.id)));
    if (!tidy) return false;
    const routines = state.routines.some((r) => r.id === tidy.id) ? state.routines.map((r) => (r.id === tidy.id ? tidy : r)) : [...state.routines, tidy];
    emit({ routines });
    void persister.saveRoutines(routines);
    return true;
  },
  /** Deletes a routine. Its activities and their history stay as they are. */
  deleteRoutine(id: string) {
    if (!state.routines.some((r) => r.id === id)) return;
    const routines = state.routines.filter((r) => r.id !== id);
    emit({ routines });
    void persister.saveRoutines(routines);
  },
  /** Moves a routine earlier or later in the list, which is the order Today offers them in. */
  moveRoutine(from: number, to: number) {
    const routines = moveItem(state.routines, from, to);
    if (routines === state.routines) return;
    emit({ routines });
    void persister.saveRoutines(routines);
  },
  /** Shows the activities of one area on Today, Month and Stats (TR-169), or of all of them with null. */
  setArea(area: Area | null) {
    emit({ area });
  },
  /** The timer there is to show (TR-168): none once its activity is gone, archived or no longer logged in minutes. */
  timer(): ActivityTimer | null {
    return liveTimer(state.timer, state.activities);
  },
  /** Starts a countdown of `minutes` for that activity, which will log today. It takes the place of any other. */
  startTimer(activityId: string, minutes: number, now: number) {
    saveTimer(newTimer(activityId, state.today, minutes, now));
  },
  /** Pauses the timer, or lets it count again. */
  toggleTimer(now: number) {
    const timer = appStore.timer();
    if (timer) saveTimer(toggled(timer, now));
  },
  /** Drops the timer and logs nothing. */
  discardTimer() {
    if (state.timer) saveTimer(null);
  },
  /**
   * Ends the timer and logs its day done with the minutes it ran, on top of the ones the day has (`valueWith`). Says
   * what it logged, or null when there was nothing to log.
   */
  finishTimer(now: number): { activity: Activity; minutes: number } | null {
    const timer = appStore.timer();
    const activity = timer && state.activities.find((a) => a.id === timer.activityId);
    const minutes = timer ? minutesRun(timer, now) : 0;
    if (!timer || !activity || !minutes) {
      appStore.discardTimer();
      return null;
    }
    const value = valueWith(state.logs[logKey(activity.id, timer.date)] ?? null, minutes);
    saveTimer(null);
    void appStore.setLog(activity.id, timer.date, 'done', { value });
    return { activity, minutes };
  },
  /** Takes Today's offer (TR-171): that activity's reminder comes at `time` from now on. */
  moveReminder(activityId: string, time: string) {
    const a = state.activities.find((x) => x.id === activityId);
    if (a) appStore.upsertActivity({ ...a, reminder: time });
  },
  /** Turns it down: not offered again until the usual hour is far from that one too. */
  declineHour(activityId: string, time: string) {
    saveHours(declinedAt(state.hours, activityId, time));
  },
  setMorningSummary(morningSummary: boolean) {
    emit({ morningSummary });
    void persister.setSetting('morningSummary', morningSummary ? '1' : '0');
  },
  setMorningTime(morningTime: string) {
    emit({ morningTime });
    void persister.setSetting('morningTime', morningTime);
  },
  setAnalyticsOptOut(analyticsOptOut: boolean) {
    setAnalyticsOptOut(analyticsOptOut);
    emit({ analyticsOptOut });
    void persister.setSetting('analyticsOptOut', analyticsOptOut ? '1' : '0');
  },
  markProInterest() {
    emit({ proInterest: true });
    void persister.setSetting('proInterest', '1');
  },
  /**
   * What the store account owns (TR-96), told by src/purchases/service.ts as the app starts, at each return to it and
   * when a purchase or a restore ends. Kept as a setting, so the next launch has Pro before the store answers and
   * with no network: it is no part of a backup, and Delete all data and a Replace write it back, since what was
   * bought is not data to delete. A demo store's "purchase" (a QA build, src/purchases/demo.ts) is never kept. The
   * screens, the widget and the ads hear the change; someone whose Pro ended keeps every activity they have active.
   */
  setBoughtPro(on: boolean) {
    if (on !== isBought()) {
      setBought(on);
      if (!demoStoreOn()) void persister.setSetting('pro', on ? '1' : '0');
    }
    if (state.pro !== hasPro()) emit({ pro: hasPro() });
  },
  /** Optional streaks on or off (TR-97). Off by default; they show only in the advanced stats. */
  setStreaks(streaks: boolean) {
    emit({ streaks });
    void persister.setSetting('streaks', streaks ? '1' : '0');
  },
  /** How many missed days in a row a streak survives (TR-97): 0, 1 or 2. Anything else changes nothing. */
  setStreakGrace(streakGrace: number) {
    if (!isGraceDays(streakGrace)) return;
    emit({ streakGrace });
    void persister.setSetting('streakGrace', String(streakGrace));
  },
  activeCount(): number {
    return state.activities.filter((a) => isActive(a, state.today)).length;
  },
  snapshot(): Snapshot {
    return {
      activities: state.activities,
      logs: Object.values(state.logs),
      settings: {
        lang: state.lang,
        themeMode: state.themeMode,
        ...appearanceSettings(state),
        morningSummary: state.morningSummary ? '1' : '0',
        morningTime: state.morningTime,
        streaks: state.streaks ? '1' : '0',
        streakGrace: String(state.streakGrace),
      },
      dailyNotes: Object.values(state.dailyNotes),
      routines: state.routines,
    };
  },
  /** How many of a backup's activities an import in `mode` would bring in archived, for its preview (TR-161). Changes nothing. */
  archivedByImport(snap: Snapshot, mode: 'replace' | 'merge'): number {
    return importedActivities(snap, mode).archived;
  },
  /**
   * Import a backup. `replace` wipes first; `merge` keeps what is here, the imported log winning on a day both have.
   * The database takes all of it or, when it refuses any part, none of it, the wipe included (TR-66), and the screens
   * change only once it has: a failed import throws and leaves the data, on the phone and on screen, as it was.
   * It applies the limit of 5 active activities as creating one does (TR-161): those it has no place for come in
   * archived on the day (on a Merge, one the phone has archived already keeps the day it was), with their whole
   * history, in the same write. Resolves to how many did.
   * The backup's routines come in with it, in that same write (TR-94): on a Merge next to the phone's, one with the
   * id of a routine here taking its place; on a Replace, alone. A step of an activity the import does not bring is
   * left out, as `tidyRoutine` does; a backup made before routines brings none.
   */
  async importSnapshot(snap: Snapshot, mode: 'replace' | 'merge'): Promise<number> {
    const { activities: incoming, archived } = importedActivities(snap, mode);
    const byId = new Map(mode === 'merge' ? state.activities.map((a) => [a.id, a] as const) : []);
    for (const a of incoming) byId.set(a.id, a);
    const logs: Record<string, Log> = mode === 'merge' ? { ...state.logs } : {};
    for (const l of snap.logs) logs[logKey(l.activityId, l.date)] = l;
    // The days' moods and hours of sleep (TR-95), in the same write: on a Merge a value the backup has wins and one
    // only the phone has stays; a Replace takes the phone's away with the rest. A backup made before them has none.
    const { notes: dailyNotes, written } = mergeNotes(mode === 'merge' ? state.dailyNotes : {}, snap.dailyNotes ?? []);
    const routinesById = new Map(mode === 'merge' ? state.routines.map((r) => [r.id, r] as const) : []);
    for (const r of tidyRoutines(snap.routines ?? [], new Set(byId.keys()))) routinesById.set(r.id, r);
    const routines = [...routinesById.values()];
    // The wipe takes the settings table with it; write back what this session still shows, so the next
    // launch matches it (the analytics opt-out and the morning summary used to come back as defaults).
    const keep: Record<string, string> = mode === 'replace' ? {
      ...langSettings(state.lang),
      themeMode: state.themeMode,
      ...appearanceSettings(state),
      onboarded: '1',
      hintDismissed: '1',
      morningSummary: state.morningSummary ? '1' : '0',
      morningTime: state.morningTime,
      analyticsOptOut: state.analyticsOptOut ? '1' : '0',
      streaks: state.streaks ? '1' : '0',
      streakGrace: String(state.streakGrace),
      wellness: state.wellness ? '1' : '0',
      seeded: '1',
      lastTab,
      ...(lastShareMonth ? { lastShareMonth } : {}),
      ...(healthUndone.size ? { healthUndone: JSON.stringify([...healthUndone]) } : {}),
      // What was bought is the phone's, never the backup's (TR-96).
      ...(isBought() && !demoStoreOn() ? { pro: '1' } : {}),
    } : {};
    await persister.importAll({ wipe: mode === 'replace', settings: keep, activities: [...byId.values()], logs: snap.logs, dailyNotes: written, routines });
    if (mode === 'replace') wiped();
    // A Replace wiped the settings, the timer's and the hours' with them.
    emit({ activities: [...byId.values()], logs, dailyNotes, routines, ...(mode === 'replace' ? { timer: null, hours: {} } : {}) });
    return archived;
  },
  /**
   * Delete all data: the activities, the logs and the settings table. The language, the privacy choice and the mark
   * that keeps the samples out are written back. The theme and the appearance choices (TR-98) are settings like the
   * rest: their rows go, so the next launch starts from the defaults, while this run keeps drawing what it drew.
   */
  async clearAll(): Promise<void> {
    const lang = state.lang;
    await persister.clearAll();
    await saveLang(lang);
    await persister.setSetting('seeded', '1');
    // A privacy choice is not data to delete: someone who opted out stays opted out after the next launch.
    await persister.setSetting('analyticsOptOut', state.analyticsOptOut ? '1' : '0');
    // Nor is the month's one share (TR-92): deleting everything and importing a backup would give it back.
    if (lastShareMonth) await persister.setSetting('lastShareMonth', lastShareMonth);
    // Nor is what was bought (TR-96): Pro holds at the next launch, before the store is asked.
    if (isBought() && !demoStoreOn()) await persister.setSetting('pro', '1');
    lastTab = 'index'; // a fresh start opens on Today, after the onboarding
    healthUndone = new Set(); // the days went with the activities
    wiped();
    // Streaks go back to off and one grace day, as the settings just deleted will read at the next launch (TR-97).
    // The days' moods and hours of sleep go with the rest, and the switch is off again, as the database now has it
    // (TR-95). The routines go with their activities (TR-94).
    emit({ activities: [], logs: {}, routines: [], timer: null, area: null, hours: {}, onboarded: false, hintDismissed: false, proInterest: false, streaks: false, streakGrace: DEFAULT_GRACE_DAYS, wellness: false, dailyNotes: {} });
  },
};

export function useAppStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(appStore.subscribe, () => selector(state), () => selector(state));
}

/**
 * Whether this install has Pro, drawn again the moment it changes (TR-96). A screen that asks `proAccess`, `hasPro`
 * or anything built on them calls this too, or it would keep the look it had until something else redrew it.
 */
export function usePro(): boolean {
  return useAppStore((s) => s.pro);
}

/** One lookup per logs object (see `logLookup`). */
const lookups = new WeakMap<AppState['logs'], LogLookup>();

/**
 * The engine's lookup for a logs object, the same function every time it is asked for the same object.
 * The store never changes a logs object (each change makes a new one), so the lookup is the snapshot the
 * engine expects (see `LogLookup`): screens can memoise on it, and every screen asking about the same logs
 * shares what the engine works out from them.
 */
export function logLookup(logs: AppState['logs']): LogLookup {
  let lookup = lookups.get(logs);
  if (!lookup) lookups.set(logs, (lookup = (id, date) => logs[logKey(id, date)]?.state ?? null));
  return lookup;
}

/** The lookup for the current logs; it stays the same function until the logs change. */
export function useLogLookup(): LogLookup {
  return logLookup(useAppStore((s) => s.logs));
}

export function useLog(activityId: string, date: DateKey): Log | null {
  return useAppStore((s) => s.logs[logKey(activityId, date)] ?? null);
}

/** The mood and hours of sleep of `date`, or null for a day with neither (TR-95). */
export function useDailyNote(date: DateKey): DailyNote | null {
  return useAppStore((s) => s.dailyNotes[date] ?? null);
}

export function useActivity(id: string | undefined): Activity | undefined {
  return useAppStore((s) => s.activities.find((a) => a.id === id));
}

/** The timer there is to show (TR-168). */
export function useTimer(): ActivityTimer | null {
  return useAppStore(() => appStore.timer());
}

export function useRoutine(id: string | undefined): Routine | undefined {
  return useAppStore((s) => s.routines.find((r) => r.id === id));
}

export function newId(): string {
  return `a_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** The id of a new routine. */
export function newRoutineId(): string {
  return `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
