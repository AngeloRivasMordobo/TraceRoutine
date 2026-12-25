/**
 * What App Review sees on iOS v1 (owner decision, 2026-10-19: iOS sells nothing), checked on the real
 * screens rather than on the helpers alone: Settings and the editor are rendered to static markup in
 * Node, once as iOS and once as Android, with the native modules replaced by plain stand-ins
 * (src/test/nativeStubs.ts). Dropping a platform guard in a screen fails here even when the pure rules
 * in src/store/limits.ts still pass. Layout, keyboard and touch still need the real-iPhone QA (RELEASE-IOS.md §4).
 *
 * The repository holds both stores' RevenueCat keys since 2026-12-24 (TR-96), so its own build sells Pro on both
 * platforms. Every screen here is still drawn in a build with no store key unless a test says otherwise (`NO_KEYS`,
 * below): what builds 1.0.0 and 1.0.1 are, and what the app goes back to if a key leaves the file. What a build with
 * keys shows, the repository's own included, is in "TraceRoutine Pro, where the build sells it".
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, Fragment, type ComponentType, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAnalyticsSink } from '../analytics';
import { parseBackup, toBackup } from '../data/backup';
import { addDays, applyPreset, parseKey, PRESET_IDS, streak, weekday, type Activity, type CellState, type FrequencyRule, type HealthLink, type Log } from '../engine';
import { setHealthStatus } from '../health/status';
import type { HealthStatus } from '../health/store';
import { formatDayMonth, formatFullDate, formatMonthYear, formatNumber, formatRelativeDay, formatShortDate, freqLabel, LANGS, localizedCycleSteps, monthNames, t, tCount, weekdayNames, type Lang } from '../i18n';
import { holdDraft } from '../navigation/links';
import type { Billing } from '../purchases/billing';
import { setKeysForTests } from '../purchases/config';
import type { Outcome, Owned, Plan } from '../purchases/model';
import { isBought } from '../purchases/owned';
import { loadPlans, refreshPurchases, startPurchases } from '../purchases/service';
import { goOn, pauseTimer, runSteps, startRun, startTimer, STEP_SETTLE_MS, toggleTimer, withoutStep, withStep, withStepMinutes, withStepMoved, NO_TIMER, type Routine, type Run, type RunStep } from '../routines/routineModel';
import { compareActivities, monthExtremes, weeklyValues, yearHeatmap } from '../stats/advancedModel';
import { privacyPolicyUrl } from '../about/links';
import { appStore, bootstrapStore, logLookup } from '../store/appStore';
import { FREE_ACTIVE_LIMIT } from '../store/limits';
import { shareAccess } from '../store/shareLimit';
import { MIDNIGHT_MARGIN_MS, watchMidnight } from '../store/midnight';
import { fitNotice, templateActivities, templateById, TEMPLATES } from '../templates';
import { PURCHASE_WORDS, stringKeys, visibleText } from '../test/copy';
import { accessibilityAction, alerts, announced, linking, longPress, platform, press, pressables, reactNativeStub, resetStubs, shapes, tapAlert } from '../test/nativeStubs';
import { Cell } from '../ui/Cell';
import { Button, Seg } from '../ui/components';
import { Chip, Sheet, Stepper, Toggle } from '../ui/controls';
import { CycleStepChips } from '../ui/editor/CycleStepChips';
import { newDraft, toggleWeekday } from '../ui/editor/editorModel';
import { BlankFields } from '../ui/editor/SentenceEditor';
import { BLANK_LABEL, BLANKS, sentenceText, type Blank } from '../ui/editor/sentenceModel';
import { HealthSection } from '../ui/health/HealthSection';
import { LogSheet } from '../ui/LogSheet';
import { MonthRowMenu } from '../ui/month/MonthRowMenu';
import { CELL_STYLES, type AccentMode, type CellStyle } from '../ui/appearance';
import { ShareMonthSheet } from '../ui/share/ShareMonthSheet';
import { ShareYearSheet } from '../ui/share/ShareYearSheet';
import { SiriSheet } from '../ui/shortcuts/SiriSheet';
import { templatesFlow } from '../ui/templates/flow';
import { ReorderRows } from '../ui/ReorderRows';
import { RoutineForm } from '../ui/routines/RoutineForm';
import { RunView } from '../ui/routines/RunView';
import { ThemeProvider, type ThemeMode } from '../ui/theme';
import { WellnessSheet } from '../ui/wellness/WellnessMonthRow';
import { MOODS, SLEEP_OPTIONS } from '../wellness/dailyNotes';
import { currentToast, hideToast, showToast } from '../ui/toast';
import { accentRamp, activityColors, cellLook, dark, DISABLED_OPACITY, light, mix, neutral, rgba, space, type Theme } from '../ui/tokens';

(globalThis as Record<string, unknown>).__DEV__ = false;

/**
 * The route params of the screen rendered (`useLocalSearchParams`), the params a link brings it while it is open
 * (`relinked`), whether there is a screen under it (`canGoBack`), where the screens navigated to (`backs` counts the
 * goes back), the props of each <Link> drawn, the options the tab bar was given and each tab's own, by its name, and
 * the listeners it gives each tab's screen.
 */
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  relinked: null as Record<string, string> | null,
  canGoBack: true,
  backs: 0,
  navigated: [] as unknown[],
  pushed: [] as unknown[],
  replaced: [] as unknown[],
  dismissedTo: [] as unknown[],
  links: [] as Record<string, unknown>[],
  tabs: {} as Record<string, unknown>,
  screens: {} as Record<string, Record<string, unknown>>,
  listeners: null as ((props: { route: { name: string } }) => Record<string, () => void>) | null,
}));

vi.mock('react-native', async () => (await import('../test/nativeStubs')).reactNativeStub);
vi.mock('react-native-svg', async () => (await import('../test/nativeStubs')).svgStub);
vi.mock('react-native-reanimated', async () => (await import('../test/nativeStubs')).reanimatedStub);
// A phone with a 48-pt bar at the bottom: Android's 3-button navigation bar, or the iPhone's home indicator area.
vi.mock('react-native-safe-area-context', async () => ({
  SafeAreaView: (await import('../test/nativeStubs')).reactNativeStub.View,
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 48, left: 0 }),
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' }, platform: { ios: {} } } }));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-US' }] }));
vi.mock('expo-router', async () => {
  const { useState } = await import('react');
  return {
    // A link that comes while the screen is open (`route.relinked`) leaves it open and swaps its params, as expo-router
    // does for the route on top. The hook sets its own state as the screen draws, so React draws that screen again at
    // once, its state kept, and this time with the link's params.
    useLocalSearchParams: () => {
      const [relinked, setRelinked] = useState(false);
      if (route.relinked && !relinked) setRelinked(true);
      return relinked && route.relinked ? route.relinked : route.params;
    },
    useRouter: () => ({
      canGoBack: () => route.canGoBack,
      back: () => { route.backs += 1; },
      replace: (href: unknown) => { route.replaced.push(href); },
      push: (href: unknown) => { route.pushed.push(href); },
      navigate: (href: unknown) => { route.navigated.push(href); },
      dismissTo: (href: unknown) => { route.dismissedTo.push(href); },
    }),
    useNavigation: () => ({ setOptions: () => {}, addListener: () => () => {}, setParams: () => {} }),
    Link: ({ children, ...props }: { children?: unknown }) => {
      route.links.push(props);
      return children;
    },
    Stack: { Screen: () => null },
    // The tab bar keeps the options it is given, each tab's, and the listeners it gives each tab's screen (React
    // Navigation calls `focus` each time a tab comes into view); a tab draws only the button it brings (the "+").
    Tabs: Object.assign(
      ({ screenOptions, screenListeners, children }: { screenOptions?: Record<string, unknown>; screenListeners?: typeof route.listeners; children?: unknown }) => {
        route.tabs = screenOptions ?? {};
        route.listeners = screenListeners ?? null;
        return children;
      },
      {
        Screen: ({ name, options }: { name: string; options?: { tabBarButton?: () => unknown } }) => {
          route.screens[name] = options ?? {};
          return options?.tabBarButton?.() ?? null;
        },
      },
    ),
  };
});
// The screens' glyphs draw nothing; the interface's keep their name and colour, last drawn last.
const glyphs = vi.hoisted(() => ({ drawn: [] as { name: string; color: unknown }[] }));
vi.mock('../ui/icons', () => ({
  ActivityIcon: () => null,
  UIIcon: ({ name, color }: { name: string; color: unknown }) => {
    glyphs.drawn.push({ name, color });
    return null;
  },
  ICON_KEYS: ['paint', 'barbell', 'book', 'meditate', 'water', 'pill', 'plant', 'guitar', 'run', 'write'],
}));
vi.mock('../ui/Logo', () => ({ Logo: () => null }));
// Every haptic the screens play, by kind: "impact:light", "selection" on iOS, and on Android the system's touch
// feedback, which its Touch feedback setting turns off (TR-40): "android:confirm", "android:segment-tick" on Android 15.
const haptics = vi.hoisted(() => ({ played: [] as string[] }));
vi.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light', Soft: 'soft' },
  AndroidHaptics: { Confirm: 'confirm', Virtual_Key: 'virtual-key', Clock_Tick: 'clock-tick', Segment_Tick: 'segment-tick' },
  impactAsync: async (style: string) => { haptics.played.push(`impact:${style}`); },
  selectionAsync: async () => { haptics.played.push('selection'); },
  performAndroidHapticsAsync: async (type: string) => { haptics.played.push(`android:${type}`); },
}));
vi.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: async () => {}, deactivateKeepAwake: async () => {} }));
/** The haptic of each moment on each platform (src/ui/haptics.ts): done, a save and a Month tap. */
const FEEL = {
  done: { ios: 'impact:light', android: 'android:confirm' },
  saved: { ios: 'impact:soft', android: 'android:confirm' },
  tick: { ios: 'selection', android: 'android:segment-tick' },
} as const;
// A static render gives no control keyboard focus, and presses or hovers nothing: while `focus.all` is set, every
// control draws itself focused and every text field as one being typed in, and while `pointer.pressed` or
// `pointer.hovered` is, every control pressed or hovered.
const focus = vi.hoisted(() => ({ all: false }));
const pointer = vi.hoisted(() => ({ pressed: false, hovered: false }));
vi.mock('../ui/states', async (importOriginal) => {
  const real = await importOriginal<typeof import('../ui/states')>();
  return {
    ...real,
    usePressState: (...args: Parameters<typeof real.usePressState>) => ({
      ...real.usePressState(...args),
      ...(focus.all ? { focused: true } : {}),
      ...(pointer.pressed ? { pressed: true } : {}),
      ...(pointer.hovered ? { hovered: true } : {}),
    }),
    useFieldFocus: (...args: Parameters<typeof real.useFieldFocus>) => ({ ...real.useFieldFocus(...args), ...(focus.all ? { focused: true } : {}) }),
  };
});
// The editor a new activity opens in (src/store/experiments.ts): the form, as in every store build, unless a case
// turns the conversational editor's experiment on (TR-98).
const experiment = vi.hoisted(() => ({ editor: 'form' as 'form' | 'conversation' }));
vi.mock('../store/experiments', async (importOriginal) => ({ ...(await importOriginal<typeof import('../store/experiments')>()), editorVariant: () => experiment.editor }));
// Reduce Motion, off as on most phones. A static render reads the setting's server snapshot, which is always off; while
// `motion.reduce` is set, every screen reads it on (useReduceMotion, src/ui/motion.ts).
const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock('../ui/motion', async (importOriginal) => ({ ...(await importOriginal<typeof import('../ui/motion')>()), useReduceMotion: () => motion.reduce }));
vi.mock('../ui/TimeField', () => ({ TimeField: () => null }));
// The screens draw no time field (above); the real one is loaded on its own for its Android dialog.
const picker = vi.hoisted(() => ({ opened: [] as { positiveButton?: { label?: string }; negativeButton?: { label?: string } }[] }));
vi.mock('@react-native-community/datetimepicker', () => ({
  default: () => null,
  DateTimePickerAndroid: { open: (options: (typeof picker.opened)[number]) => { picker.opened.push(options); } },
}));
/** The file "Import backup" picks, whether the phone's database refuses its import (TR-66), and each file the screens share. */
const backupFile = vi.hoisted(() => ({ picked: null as string | null, refused: false, shared: [] as { name: string; text: string }[] }));
/**
 * The images handed to the share sheet (TR-92), the Svg view they are exported from, a stand-in that answers `png`
 * ('' as iOS answers an image it could not make) and keeps the sizes it was asked for, and whether this install has Pro.
 */
const shared = vi.hoisted(() => ({ images: [] as { name: string; base64: string }[], png: 'UE5H', asked: [] as unknown[] }));
const pro = vi.hoisted(() => ({ on: false }));
vi.mock('../data/files', () => ({
  shareText: async (name: string, text: string) => { backupFile.shared.push({ name, text }); },
  shareImage: async (name: string, base64: string) => { shared.images.push({ name, base64 }); },
  pickTextFile: async () => backupFile.picked,
}));
// A static render mounts no native view, so a share is given this one; the export and the share run as they are.
vi.mock('../ui/share/exportImage', async (importOriginal) => {
  const real = await importOriginal<typeof import('../ui/share/exportImage')>();
  const svg = { toDataURL: (callback: (base64: string) => void, options?: object) => { shared.asked.push(options); callback(shared.png); } };
  return { ...real, shareSvg: (run: Parameters<typeof real.shareSvg>[0]) => real.shareSvg({ ...run, svg }) };
});
// Who has Pro (src/purchases/owned.ts): nobody unless a test sets `pro.on`, as the purchase does (TR-96) and a QA
// build's seed link. Everything that asks takes it from there: how a Pro feature shows on each platform (the real
// `proAccess`), the limit of active activities, which Pro lifts, the share limit and the ads. One mock for every Pro
// feature's cases (TR-92, TR-93, TR-97): Vitest keeps only one per module.
vi.mock('../purchases/owned', async (importOriginal) => ({ ...(await importOriginal<typeof import('../purchases/owned')>()), hasPro: () => pro.on }));
// The home-screen widget's module (TR-91): none in a static render unless a case sets `widget.linked`; then Android's
// can be asked for a widget while `widget.canPin`.
const widget = vi.hoisted(() => ({ linked: false, canPin: true, pinned: [] as string[] }));
// Settings loads the widget's service, which tells the app icon's shortcuts of a day it logged: no module for them here.
vi.mock('../shortcuts/native', () => ({ shortcutsNative: null }));
vi.mock('../widget/native', () => ({
  get widgetNative() {
    if (!widget.linked) return null;
    return { addListener: () => ({ remove: () => {} }), write: () => {}, marks: () => '[]', drop: () => {}, clear: () => {}, canPin: () => widget.canPin, pin: (size: string) => (widget.canPin ? (widget.pinned.push(size), true) : false) };
  },
}));
// Whether the build carries the health link (TR-101): no store build does, so none here unless a case sets
// `health.build`. How it then shows is the real `proAccess`. The phone's health store is a stand-in, with each metric the
// app asked the user for.
const health = vi.hoisted(() => ({ build: false, asked: [] as string[] }));
vi.mock('../health/flag', async () => {
  const { proAccess } = await import('../store/entitlements');
  return { get HEALTH_BUILD() { return health.build; }, healthAccess: (os: string) => (health.build ? proAccess(os) : 'hidden') };
});
vi.mock('../health/native', () => ({
  loadHealthStore: async () => ({ status: async () => 'ask', request: async (metric: string) => { health.asked.push(metric); }, read: async () => 0 }),
}));
// The real reminder service runs; only the native notifications module is replaced. The system has not
// been asked yet, and saying yes to its alert grants the permission. On iOS the service listens from the
// moment it loads; no reminder has been tapped.
const notifications = vi.hoisted(() => ({ granted: false, asked: 0 }));
vi.mock('expo-notifications', () => ({
  addNotificationResponseReceivedListener: () => ({ remove: () => {} }),
  getLastNotificationResponse: () => null,
  clearLastNotificationResponse: () => {},
  getPermissionsAsync: async () => ({ granted: notifications.granted, canAskAgain: true }),
  requestPermissionsAsync: async () => { notifications.asked += 1; notifications.granted = true; return { granted: true, canAskAgain: true }; },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  cancelAllScheduledNotificationsAsync: async () => {},
  scheduleNotificationAsync: async () => 'id',
}));
vi.mock('../data/persistence', async () => {
  const memory = () => ({
    load: async () => ({ activities: [], logs: [], settings: { onboarded: '1' } }),
    saveActivity: async () => {},
    deleteActivity: async () => {},
    setLog: async () => {},
    setDailyNote: async () => {},
    setSetting: async () => {},
    saveRoutines: async () => {},
    clearAll: async () => {},
    importAll: async () => {
      if (backupFile.refused) throw new Error('CHECK constraint failed: type IN (...)');
    },
  });
  return { createMemoryPersister: memory, createPersister: async () => memory() };
});

let Settings: ComponentType;
let Editor: ComponentType;
let Today: ComponentType;
let Stats: ComponentType;
let Month: ComponentType;
let TabBar: ComponentType;
let Onboarding: ComponentType;
let FirstActivity: ComponentType;
let NotFound: ComponentType;
let Advanced: ComponentType;
let Pro: ComponentType;

/** ThemeProvider with its children optional, so they can go as createElement's third argument. */
const Themed = ThemeProvider as ComponentType<{ mode: ThemeMode; cellStyle?: CellStyle; accentMode?: AccentMode; children?: ReactNode }>;

/**
 * What the screen shows on `os`, in `lang` (and in the theme `mode`, dark by default as in the app). The theme carries
 * the store's appearance choices, as app/_layout.tsx hands them to it (TR-98): the defaults unless a case chose others.
 */
function render(screen: ComponentType, os: 'ios' | 'android', lang: Lang, mode: ThemeMode = 'dark'): { html: string; text: string } {
  resetStubs();
  platform.OS = os;
  appStore.setLang(lang);
  const { cellStyle, accentMode } = appStore.getState();
  const html = renderToStaticMarkup(createElement(Themed, { mode, cellStyle, accentMode }, createElement(screen)));
  return { html, text: visibleText(html) };
}

beforeAll(async () => {
  await bootstrapStore(false);
  Settings = (await import('../../app/(tabs)/settings')).default;
  Editor = (await import('../../app/editor')).default;
  Today = (await import('../../app/(tabs)/index')).default;
  Stats = (await import('../../app/(tabs)/stats')).default;
  Month = (await import('../../app/(tabs)/month')).default;
  TabBar = (await import('../../app/(tabs)/_layout')).default;
  Onboarding = (await import('../../app/onboarding')).default;
  FirstActivity = (await import('../../app/first-activity')).default;
  NotFound = (await import('../../app/+not-found')).default;
  Advanced = (await import('../../app/advanced-stats')).default;
  Pro = (await import('../../app/pro')).default;
});
/** A build with no store key: it sells nothing on either platform. */
const NO_KEYS = { ios: '', android: '' };
beforeEach(() => setKeysForTests(NO_KEYS));
afterEach(() => {
  platform.OS = 'ios';
  route.params = {};
  route.relinked = null;
  route.canGoBack = true;
  route.backs = 0;
  route.navigated = [];
  route.pushed = [];
  route.replaced = [];
  route.dismissedTo = [];
  route.links = [];
  route.tabs = {};
  route.screens = {};
  route.listeners = null;
  notifications.granted = false;
  notifications.asked = 0;
  haptics.played = [];
});
/** Let the screen's async handlers (permission checks, the store's write-through) run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Settings on iOS', () => {
  for (const lang of LANGS) {
    it(`shows no Pro card and no purchase copy (${lang})`, () => {
      const { text } = render(Settings, 'ios', lang);
      expect(text).toContain(t('settings.language', undefined, lang)); // the screen did render
      expect(text).not.toContain(`${t('app.name', undefined, lang)} Pro`);
      expect(text).not.toContain(t('settings.notifyMe', undefined, lang));
      expect(text).not.toMatch(PURCHASE_WORDS);
    });
    it(`shows no analytics switch, since the build sends nothing (${lang})`, () => {
      expect(render(Settings, 'ios', lang).text).not.toContain(t('settings.analytics', undefined, lang));
    });
    it(`links the privacy policy and the support inbox (${lang})`, () => {
      const { text } = render(Settings, 'ios', lang);
      expect(text).toContain(t('settings.privacy', undefined, lang));
      expect(text).toContain(t('settings.feedback', undefined, lang));
    });
  }
});

describe('Settings on Android, as live on Google Play', () => {
  it('keeps the Pro card, the interest button and the analytics switch', () => {
    const { text } = render(Settings, 'android', 'en');
    expect(text).toContain('TraceRoutine Pro');
    expect(text).toContain(t('settings.notifyMe', undefined, 'en'));
    expect(text).toContain(t('settings.privacy', undefined, 'en'));
    expect(text).toContain(t('settings.analytics', undefined, 'en'));
  });
});

describe('the home-screen widget in Settings (TR-91)', () => {
  const row = () => pressables.find((p) => p.testID === 'settings-widget');
  afterEach(() => Object.assign(widget, { linked: false, canPin: true, pinned: [] }, (pro.on = false, {})));
  for (const lang of LANGS) {
    it(`asks Android's home screen for the week or the month, for someone with Pro (${lang})`, () => {
      Object.assign(widget, { linked: true });
      pro.on = true;
      expect(render(Settings, 'android', lang).text).toContain(t('widget.add', undefined, lang));
      expect(row()?.label).toBe(t('widget.add', undefined, lang));
      press(t('widget.add', undefined, lang));
      expect(alerts.at(-1)).toMatchObject({ title: t('widget.add', undefined, lang), body: t('widget.addHelp', undefined, lang) });
      tapAlert(t('widget.addMonth', undefined, lang));
      press(t('widget.add', undefined, lang));
      tapAlert(t('widget.addWeek', undefined, lang));
      expect(widget.pinned).toEqual(['month', 'week']);
    });
  }
  it('has no row without Pro, on a home screen that cannot be asked, in a build without the module, or on an iPhone', () => {
    Object.assign(widget, { linked: true });
    expect(render(Settings, 'android', 'en').text).not.toContain(t('widget.add', undefined, 'en'));
    pro.on = true;
    widget.canPin = false;
    render(Settings, 'android', 'en');
    expect(row()).toBeUndefined();
    widget.canPin = true;
    render(Settings, 'ios', 'en');
    expect(row()).toBeUndefined();
    widget.linked = false;
    render(Settings, 'android', 'en');
    expect(row()).toBeUndefined();
  });
});

describe('Siri and Shortcuts in Settings (TR-172)', () => {
  const row = () => pressables.find((p) => p.testID === 'settings-siri');
  for (const lang of LANGS) {
    it(`has a row on iOS, and none on Android, which has neither (${lang})`, () => {
      const title = t('shortcuts.title', undefined, lang);
      expect(render(Settings, 'ios', lang).text).toContain(title);
      expect(row()?.label).toBe(title);
      expect(render(Settings, 'android', lang).text).not.toMatch(/Siri|Atajos|Shortcuts/);
      expect(row()).toBeUndefined();
    });
    it(`opens two phrases to say, with an activity of the user's, and how an automation marks one (${lang})`, () => {
      const sheet = () => render(() => createElement(SiriSheet, { visible: true, onClose: () => {} }), 'ios', lang).text;
      expect(sheet()).toContain(t('shortcuts.quoted', { phrase: t('shortcuts.markPhrase', { activity: t('shortcuts.example', undefined, lang), app: 'TraceRoutine' }, lang) }, lang));
      const yoga = { ...newDraft('yoga', appStore.getState().today), name: 'Yoga' };
      appStore.upsertActivity(yoga);
      try {
        const text = sheet();
        expect(text).toContain(lang === 'es' ? '«Marca Yoga en TraceRoutine»' : '“Mark Yoga in TraceRoutine”');
        expect(text).toContain(lang === 'es' ? '«Qué me queda hoy en TraceRoutine»' : "“What's left today in TraceRoutine”");
        expect(text).toContain('NFC');
        expect(text).toContain(t('shortcuts.markTitle', undefined, lang)); // the action's name, as the Shortcuts app lists it
        expect(text).not.toMatch(PURCHASE_WORDS);
      } finally {
        appStore.deleteActivity('yoga');
      }
    });
  }
});

describe('Importing a backup in Settings (TR-66)', () => {
  afterEach(() => {
    backupFile.picked = null;
    backupFile.refused = false;
    hideToast();
  });
  for (const os of ['ios', 'android'] as const) {
    for (const mode of ['importReplace', 'importMerge'] as const) {
      it(`says nothing changed when the phone refuses the file, with no "imported" toast (${os}, ${mode})`, async () => {
        backupFile.picked = toBackup([{ ...newDraft('walk', appStore.getState().today), name: 'Walk' }], [], {});
        backupFile.refused = true;
        render(Settings, os, 'es');
        const before = appStore.getState();
        press(t('settings.backupImport', undefined, 'es'));
        await settle();
        expect(alerts.at(-1)?.title).toBe(t('settings.backupImport', undefined, 'es')); // the preview, which took the file
        tapAlert(t(`settings.${mode}`, undefined, 'es'));
        await settle();
        expect(alerts.at(-1)?.title).toBe('No se pudo importar ese respaldo. Tus datos siguen como estaban.');
        expect(currentToast()).toBeNull();
        expect(appStore.getState()).toBe(before); // the activities and logs on screen, untouched
      });
    }
  }
  it('takes no file with an activity the phone could not keep, before asking anything', async () => {
    backupFile.picked = JSON.stringify({ version: 1, activities: [{ id: 'z', name: 'Z', freq: { type: 'daily' } }], logs: [] });
    render(Settings, 'ios', 'en');
    press(t('settings.backupImport', undefined, 'en'));
    await settle();
    expect(alerts.map((a) => a.title)).toEqual([t('settings.importError', undefined, 'en')]);
  });
});

describe("A day's mood and hours of sleep in Settings' backup (TR-95)", () => {
  const notes = [{ date: '2026-10-01', mood: 2 as const, sleepHours: 6 }, { date: '2026-10-02', mood: 5 as const, sleepHours: null }];
  const clear = async () => { for (const date of Object.keys(appStore.getState().dailyNotes)) await appStore.setDailyNote(date, { mood: null, sleepHours: null }); };
  afterEach(async () => {
    backupFile.picked = null;
    backupFile.shared = [];
    hideToast();
    await clear();
  });
  for (const os of ['ios', 'android'] as const) {
    it(`"Save backup (JSON)" writes them into the file, which reads back as it was saved (${os})`, async () => {
      for (const n of notes) await appStore.setDailyNote(n.date, n);
      render(Settings, os, 'en');
      backupFile.shared = [];
      press(t('settings.backupExport', undefined, 'en'));
      await settle();
      expect(backupFile.shared).toHaveLength(1);
      expect(JSON.parse(backupFile.shared[0].text).dailyNotes).toEqual(notes);
      const parsed = parseBackup(backupFile.shared[0].text);
      expect(parsed.ok && parsed.backup.dailyNotes).toEqual(notes);
    });
    it(`"Import backup" brings them in with a Merge, a value the phone has kept beside the backup's (${os})`, async () => {
      await appStore.setDailyNote('2026-10-02', { sleepHours: 8.5 });
      backupFile.picked = toBackup([], [], {}, notes);
      render(Settings, os, 'es');
      press(t('settings.backupImport', undefined, 'es'));
      await settle();
      tapAlert(t('settings.importMerge', undefined, 'es'));
      await settle();
      expect(appStore.getState().dailyNotes).toEqual({ '2026-10-01': notes[0], '2026-10-02': { date: '2026-10-02', mood: 5, sleepHours: 8.5 } });
      expect(currentToast()).toBe(t('settings.importDone', undefined, 'es'));
    });
  }
  it('a backup made before them imports as before, and leaves the days on the phone', async () => {
    await appStore.setDailyNote('2026-10-02', { sleepHours: 8.5 });
    backupFile.picked = JSON.stringify({ version: 1, exportedAt: '', activities: [], logs: [], settings: {} });
    render(Settings, 'ios', 'en');
    press(t('settings.backupImport', undefined, 'en'));
    await settle();
    expect(alerts.at(-1)?.body).toBe(t('settings.importPreview', { activities: 0, logs: 0, from: '–', to: '–' }, 'en'));
    tapAlert(t('settings.importMerge', undefined, 'en'));
    await settle();
    expect(appStore.getState().dailyNotes).toEqual({ '2026-10-02': { date: '2026-10-02', mood: null, sleepHours: 8.5 } });
    expect(currentToast()).toBe(t('settings.importDone', undefined, 'en'));
  });
});

describe('Importing a backup over the limit of 5 active activities in Settings (TR-161)', () => {
  const make = (id: string): Activity => ({ ...newDraft(id, appStore.getState().today), name: id });
  /** The backup "Import backup" picks: these activities, all of them active, and no logs. */
  const pick = (ids: string[]) => { backupFile.picked = toBackup(ids.map(make), [], {}); };
  const summary = (activities: number, lang: Lang) => t('settings.importPreview', { activities, logs: 0, from: '–', to: '–' }, lang);
  /** Settings' "Import backup" up to the preview, which it returns. */
  const preview = async (os: 'ios' | 'android', lang: Lang) => {
    render(Settings, os, lang);
    press(t('settings.backupImport', undefined, lang));
    await settle();
    const alert = alerts.at(-1);
    expect(alert?.title).toBe(t('settings.backupImport', undefined, lang));
    return alert!;
  };
  let before: ReturnType<typeof appStore.snapshot>;
  beforeEach(async () => {
    before = appStore.snapshot();
    await appStore.importSnapshot({ activities: ['h1', 'h2', 'h3'].map(make), logs: [], settings: {} }, 'replace'); // 3 active on the phone
  });
  afterEach(async () => {
    backupFile.picked = null;
    hideToast();
    expect(await appStore.importSnapshot(before, 'replace')).toBe(0); // back to the activities and logs the other tests left
  });

  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`says before the choice how many would come in archived with each one, and after a Merge how many did and where (${os}, ${lang})`, async () => {
        pick(['b1', 'b2', 'b3', 'b4']); // next to the 3 on the phone a Merge has 2 places for them, a Replace 5
        const alert = await preview(os, lang);
        expect(alert.body).toBe(`${summary(4, lang)}\n\n${t('settings.importArchivesEach', { merge: 2, replace: 0, limit: 5 }, lang)}`);
        expect(alert.buttons).toEqual([t('editor.cancel', undefined, lang), t('settings.importMerge', undefined, lang), t('settings.importReplace', undefined, lang)]);
        tapAlert(t('settings.importMerge', undefined, lang));
        await settle();
        expect(alerts.at(-1)).toMatchObject({ title: t('settings.importDone', undefined, lang), body: tCount('settings.importArchived', 2, { limit: 5 }, lang) });
        expect(currentToast()).toBeNull(); // said once, in the alert, which stays until it is read
        const today = appStore.getState().today;
        expect(appStore.getState().activities.filter((a) => a.archived).map((a) => [a.id, a.archivedOn])).toEqual([['b3', today], ['b4', today]]);
        // Settings → Archived lists them, each with its Unarchive.
        const { text } = render(Settings, os, lang);
        expect(text.slice(text.indexOf(t('settings.archivedTitle', undefined, lang)))).toMatch(/b3.*b4/);
      });
    }
    it(`gives one number when both choices agree, and a Replace brings that many in archived (${os})`, async () => {
      await appStore.importSnapshot({ activities: [], logs: [], settings: {} }, 'replace'); // a phone with no activities
      pick(['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7']);
      expect((await preview(os, 'en')).body).toBe(`${summary(7, 'en')}\n\n2 activities will come in archived: 5 can be active at a time.`);
      tapAlert('Replace everything');
      await settle();
      expect(alerts.at(-1)).toMatchObject({ title: 'Backup imported', body: '2 activities came in archived: 5 can be active at a time. Bring them back in Settings → Archived.' });
      expect(appStore.getState().activities.filter((a) => a.archived).map((a) => a.id)).toEqual(['a6', 'a7']);
    });
    it(`says nothing about the limit when everything fits, and imports with its toast (${os})`, async () => {
      pick(['b1', 'b2']); // 3 + 2
      expect((await preview(os, 'es')).body).toBe(summary(2, 'es'));
      tapAlert(t('settings.importMerge', undefined, 'es'));
      await settle();
      expect(alerts).toHaveLength(1); // the preview, and no other alert
      expect(currentToast()).toBe('Respaldo importado');
    });
    it(`counts an import the limit left partly archived as reaching it, marked as an import, and one that fits as an import alone (${os}, TR-163)`, async () => {
      // docs/metrics.md: the free limit's metric and the funnel to interest in Pro read free_limit_reached.
      const events: [string, unknown][] = [];
      setAnalyticsSink({ track: (event, props) => { events.push([event, props]); } });
      try {
        pick(['b1', 'b2', 'b3', 'b4']); // next to the 3 on the phone: 2 come in archived
        await preview(os, 'en');
        tapAlert(t('settings.importMerge', undefined, 'en'));
        await settle();
        expect(events).toEqual([['import', { mode: 'merge', logs: 0 }], ['free_limit_reached', { active: 5, source: 'import' }]]);
        events.length = 0;
        await appStore.importSnapshot({ activities: ['h1', 'h2', 'h3'].map(make), logs: [], settings: {} }, 'replace');
        pick(['b1', 'b2']); // 3 + 2
        await preview(os, 'en');
        tapAlert(t('settings.importMerge', undefined, 'en'));
        await settle();
        expect(events).toEqual([['import', { mode: 'merge', logs: 0 }]]);
      } finally {
        setAnalyticsSink({ track: () => {} });
      }
    });
  }
  it('words the messages in the product voice, with the labels the app shows and nothing about paying, in both languages', () => {
    expect(t('settings.importArchivesEach', { merge: 2, replace: 0, limit: 5 }, 'en')).toBe('Activities that will come in archived: 2 if you choose Merge, 0 if you choose Replace everything. 5 can be active at a time.');
    expect(t('settings.importArchivesEach', { merge: 2, replace: 0, limit: 5 }, 'es')).toBe('Actividades que se importarán archivadas: 2 si eliges Combinar, 0 si eliges Reemplazar todo. Puede haber 5 activas a la vez.');
    expect(tCount('settings.importArchived', 2, { limit: 5 }, 'es')).toBe('2 actividades se importaron archivadas: puede haber 5 activas a la vez. Recupéralas en Ajustes → Archivadas.');
    for (const lang of LANGS) {
      const label = (key: string) => t(key, undefined, lang);
      const each = t('settings.importArchivesEach', { merge: 2, replace: 1, limit: 5 }, lang);
      for (const key of ['settings.importMerge', 'settings.importReplace']) expect(each).toContain(label(key));
      for (const n of [1, 2]) {
        const done = tCount('settings.importArchived', n, { limit: 5 }, lang);
        expect(done).toContain(`${label('tabs.settings')} → ${label('settings.archivedTitle')}`);
        for (const text of [done, tCount('settings.importArchives', n, { limit: 5 }, lang), each]) {
          expect(text).toContain('5');
          expect(text).not.toMatch(/\{\w+\}/); // every number filled in
          expect(text).not.toMatch(PURCHASE_WORDS);
        }
      }
    }
  });
});

describe('Editor on iOS', () => {
  for (const lang of LANGS) {
    it(`says nothing about paid features under Frequency (${lang})`, () => {
      const { text } = render(Editor, 'ios', lang);
      expect(text).toContain(t('editor.frequency', undefined, lang)); // the screen did render
      expect(text).not.toContain(t('freq.neverPaid', undefined, lang));
      expect(text).not.toMatch(PURCHASE_WORDS);
    });
  }
  it('keeps "never a paid feature" on Android', () => {
    expect(render(Editor, 'android', 'en').text).toContain(t('freq.neverPaid', undefined, 'en'));
  });
  describe('the minimum suggested by the name (TR-138)', () => {
    const offer = (lang: Lang) => t('editor.minimalSuggestion', { text: t('editor.minimalSuggestRun', undefined, lang) }, lang);
    const offered = (lang: Lang) => pressables.some((p) => p.label === offer(lang));
    afterAll(() => appStore.deleteActivity('jog'));

    for (const os of ['ios', 'android'] as const) {
      it(`offers "Walk 10 min" for "Run 5 km" while the minimum is empty (${os})`, () => {
        route.params = { name: 'Run 5 km' };
        const { text } = render(Editor, os, 'en');
        expect(offered('en')).toBe(true);
        expect(text).toContain(`${t('editor.minimalHelp', undefined, 'en')} Walk 10 min`);
        render(Editor, os, 'es');
        expect(offered('es')).toBe(true);
      });
    }
    it('offers nothing with no name, or once the minimum is written', () => {
      render(Editor, 'ios', 'en');
      expect(offered('en')).toBe(false);
      appStore.upsertActivity({ ...newDraft('jog', appStore.getState().today), name: 'Run 5 km', minimal: 'Stretch' });
      route.params = { id: 'jog' };
      render(Editor, 'android', 'en');
      expect(offered('en')).toBe(false);
    });
  });
  it('says nothing about off days while the frequency is the one saved, even with a log on an off day (TR-131)', () => {
    const today = appStore.getState().today;
    appStore.upsertActivity({ ...newDraft('fern', addDays(today, -6)), name: 'Fern' }); // every other day
    appStore.setLog('fern', addDays(today, -6), 'done');
    appStore.setLog('fern', addDays(today, -5), 'done'); // an off day, logged anyway
    route.params = { id: 'fern' };
    for (const lang of LANGS) {
      const { text } = render(Editor, 'android', lang);
      expect(text).toContain(t('editor.editTitle', undefined, lang)); // the activity's own editor
      for (const n of [1, 2]) expect(text).not.toContain(tCount('editor.offSchedule', n, {}, lang));
    }
    appStore.deleteActivity('fern');
  });
  for (const os of ['ios', 'android'] as const) {
    it(`wraps the presets onto more lines, as the canvas does, instead of a row that scrolls sideways (TR-33, ${os})`, () => {
      const { html, text } = render(Editor, os, 'es');
      expect(text).toContain(['daily', 'everyOtherDay', 'mwf', 'threePerWeek', 'everyN', 'weekends', 'pushPullLegs'].map((p) => t(`presets.${p}`, undefined, 'es')).join(' '));
      expect(html).not.toContain('data-horizontal');
    });
  }
});

describe("A cycle's steps in the editor (TR-137, TR-33)", () => {
  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`lists the steps as buttons that remove them, and says how to reorder them (${os}, ${lang})`, () => {
        route.params = { preset: 'pushPullLegs' };
        const { text } = render(Editor, os, lang);
        expect(text).toContain(t('editor.stepsHelp', undefined, lang));
        const removes = localizedCycleSteps(lang).map((s) => t('editor.removeStep', { label: s.label }, lang));
        expect(removes).toHaveLength(4);
        expect(pressables.filter((p) => removes.includes(p.label)).map((p) => p.label)).toEqual(removes);
      });
    }
  }
  it('says nothing about reordering a cycle with no steps left', () => {
    appStore.upsertActivity({ ...newDraft('bare', appStore.getState().today), name: 'Bare', freq: { type: 'cycle', steps: [] } });
    route.params = { id: 'bare' };
    const { text } = render(Editor, 'android', 'en');
    expect(text).toContain(t('editor.editTitle', undefined, 'en')); // the activity's own editor
    expect(text).toContain(t('editor.addRest', undefined, 'en')); // with its cycle's step controls
    expect(text).not.toContain(t('editor.stepsHelp', undefined, 'en'));
    appStore.deleteActivity('bare');
  });
  it('lights the P/U/L cycle preset for its own steps alone, in their order, in either language', () => {
    const today = appStore.getState().today;
    // As SQLite gives them back: rest: false on the steps that are not a rest.
    const steps = (labels: string[]) => labels.map((label, i) => ({ label, rest: i === labels.length - 1 }));
    const saved: [id: string, labels: string[], lit: string][] = [
      ['pplEn', localizedCycleSteps('en').map((s) => s.label), 'true'],
      ['pplEs', localizedCycleSteps('es').map((s) => s.label), 'true'],
      ['pplDragged', ['Legs', 'Push', 'Pull', 'Rest'], 'false'], // Legs dragged to the front, Rest still last
      ['pplWritten', ['Arms', 'Back', 'Core', 'Rest'], 'false'],
    ];
    /** The aria-selected of the button a screen reader calls `label`. */
    const selected = (html: string, label: string) => html.match(/<button [^>]*>/g)?.find((tag) => tag.includes(`aria-label="${label}"`))?.match(/aria-selected="(\w+)"/)?.[1];
    for (const [id, labels] of saved) appStore.upsertActivity({ ...newDraft(id, today), name: id, freq: { ...newDraft(id, today).freq, type: 'cycle', steps: steps(labels) } });
    try {
      for (const os of ['ios', 'android'] as const) {
        for (const lang of LANGS) {
          for (const [id, , lit] of saved) {
            route.params = { id };
            const { html, text } = render(Editor, os, lang);
            expect(text).toContain(t('editor.editTitle', undefined, lang)); // the activity's own editor
            expect(selected(html, t('presets.pushPullLegs', undefined, lang)), `${id} (${os}, ${lang})`).toBe(lit);
          }
        }
      }
    } finally {
      for (const [id] of saved) appStore.deleteActivity(id);
    }
  });
});

describe("The chips of a cycle's steps (TR-137)", () => {
  const steps = [{ label: 'Push' }, { label: 'Pull' }, { label: 'Legs' }, { label: 'Rest', rest: true }];
  const calls = { removed: [] as number[], moved: [] as [number, number][], dragging: [] as boolean[] };
  function ChipsHarness() {
    return createElement(CycleStepChips, {
      steps,
      onRemove: (i) => calls.removed.push(i),
      onMove: (from, to) => calls.moved.push([from, to]),
      onDragChange: (on) => calls.dragging.push(on),
    });
  }
  afterEach(() => {
    calls.removed = [];
    calls.moved = [];
    calls.dragging = [];
  });
  /** The labels of the screen reader's actions on the control labelled `label`. */
  const actionsOf = (label: string) => pressables.find((p) => p.label === label)?.actions.map((a) => a.label);

  it('removes a step with a tap', () => {
    render(ChipsHarness, 'android', 'en');
    press('Remove Rest');
    expect(calls.removed).toEqual([3]);
  });
  it('lifts a step that is held, and the hold removes nothing', () => {
    render(ChipsHarness, 'ios', 'en');
    longPress('Remove Rest');
    expect(calls.dragging).toEqual([true]);
    expect(calls.removed).toEqual([]);
  });
  for (const lang of LANGS) {
    it(`moves a step earlier or later for a screen reader, in the app's language (${lang})`, () => {
      render(ChipsHarness, 'ios', lang);
      const remove = (label: string) => t('editor.removeStep', { label }, lang);
      const earlier = t('editor.moveStepEarlier', undefined, lang);
      const later = t('editor.moveStepLater', undefined, lang);
      expect(actionsOf(remove('Push'))).toEqual([later]);
      expect(actionsOf(remove('Pull'))).toEqual([earlier, later]);
      expect(actionsOf(remove('Rest'))).toEqual([earlier]);
      accessibilityAction(remove('Rest'), 'moveEarlier');
      accessibilityAction(remove('Push'), 'moveLater');
      expect(calls.moved).toEqual([[3, 2], [0, 1]]);
      expect(calls.removed).toEqual([]);
    });
  }
});

describe('On/off switches (TR-135)', () => {
  // Android's system switch (SwitchCompat) named its state in the phone's language, "ACTIVAR" / "DESACTIVAR" in an
  // English app on a Spanish phone, and had no label. Android now draws the canvas's toggle: a switch to TalkBack,
  // named in the app's language. iOS keeps the system switch, now with the same label.
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** The opening tag of the toggle the app draws, named `label`, or '' when there is none. */
  const drawn = (html: string, label: string) => html.match(new RegExp(`<button aria-label="${escape(label)}" role="switch"[^>]*>`))?.[0] ?? '';
  /** The opening tag of the system switch named `label`, or '' when there is none. */
  const system = (html: string, label: string) => html.match(new RegExp(`<input aria-label="${escape(label)}"[^>]*>`))?.[0] ?? '';
  afterEach(() => appStore.setMorningSummary(true));

  for (const lang of LANGS) {
    it(`on Android, the editor's reminder is a switch named in the app's language (${lang})`, () => {
      const { html } = render(Editor, 'android', lang);
      const label = t('editor.reminder', undefined, lang);
      expect(drawn(html, label)).toContain('aria-checked="true"'); // a new activity starts with its 08:00 reminder
      expect(system(html, label)).toBe('');
    });
    it(`on Android, Settings' morning summary and usage stats are switches named in the app's language (${lang})`, () => {
      const { html } = render(Settings, 'android', lang);
      for (const key of ['settings.morningSummary', 'settings.analytics']) expect(drawn(html, t(key, undefined, lang)), key).toContain('aria-checked="true"');
      expect(html).not.toContain('<input');
    });
  }
  it('on Android, a switch that is off says so, and a tap turns it on', () => {
    appStore.setMorningSummary(false);
    expect(drawn(render(Settings, 'android', 'en').html, 'Morning summary')).toContain('aria-checked="false"');
    press('Morning summary');
    expect(appStore.getState().morningSummary).toBe(true);
  });
  it("on Android draws the canvas's toggle: an accent-600 track when on, the line colour when off, a neutral-100 knob", () => {
    const toggle = (html: string, label: string) => html.match(new RegExp(`<button aria-label="${label}" role="switch"[^>]*><div data-bg="([^"]+)"><div data-bg="([^"]+)"></div></div></button>`))?.slice(1) ?? [];
    expect(toggle(render(Settings, 'android', 'en').html, 'Morning summary')).toEqual([accentRamp[600], neutral[100]]);
    appStore.setMorningSummary(false);
    expect(toggle(render(Settings, 'android', 'en').html, 'Morning summary')).toEqual([dark.line, neutral[100]]);
  });
  for (const lang of LANGS) {
    it(`on Android, the time dialog's buttons are in the app's language too (${lang})`, async () => {
      const { TimeField } = await vi.importActual<typeof import('../ui/TimeField')>('../ui/TimeField');
      picker.opened.length = 0;
      render(() => createElement(TimeField, { value: '08:00', onChange: () => {}, accessibilityLabel: 'Time' }), 'android', lang);
      press('Time, 08:00');
      expect(picker.opened.map((o) => [o.positiveButton?.label, o.negativeButton?.label])).toEqual([[t('dates.pickerOk', undefined, lang), t('dates.pickerCancel', undefined, lang)]]);
    });
  }
  it('on iOS keeps the system switch, with its label', () => {
    expect(render(Editor, 'ios', 'en').html).toContain('<input aria-label="Reminder" data-value="true"');
    expect(system(render(Settings, 'ios', 'es').html, t('settings.morningSummary', undefined, 'es'))).toContain('data-value="true"');
    expect(render(Settings, 'ios', 'en').html).not.toContain('role="switch"');
  });
});

describe('Creating a sixth activity', () => {
  const ids = ['a1', 'a2', 'a3', 'a4', 'a5'];
  beforeAll(() => {
    for (const id of ids) appStore.upsertActivity({ ...newDraft(id, appStore.getState().today), name: id });
  });
  afterAll(() => { for (const id of ids) appStore.deleteActivity(id); });

  /** Fill in a name, tap Create, and return the alert that stops the save. */
  const createSixth = (os: 'ios' | 'android', lang: Lang) => {
    route.params = { name: 'Read' };
    render(Editor, os, lang);
    press(t('editor.create', undefined, lang));
    expect(alerts).toHaveLength(1);
    expect(appStore.getState().activities.map((a) => a.id)).toEqual(ids); // nothing was saved
    return alerts[0];
  };

  for (const lang of LANGS) {
    it(`on iOS states the limit and leads to the activities, with no Pro way out (${lang})`, () => {
      const alert = createSixth('ios', lang);
      expect(alert.title).toBe(t('settings.activeLimitTitle', { limit: 5 }, lang));
      expect(alert.buttons).toEqual([t('editor.cancel', undefined, lang), t('settings.activeLimitSee', undefined, lang)]);
      expect([alert.title, alert.body, ...alert.buttons].join(' ')).not.toMatch(PURCHASE_WORDS);
    });
  }
  it('on Android keeps the free-plan alert with See archived and About Pro', () => {
    const alert = createSixth('android', 'en');
    expect(alert.title).toBe(t('settings.freeLimitTitle', { limit: 5 }, 'en'));
    expect(alert.buttons).toEqual(['Cancel', t('settings.freeLimitArchive', undefined, 'en'), t('settings.freeLimitPro', undefined, 'en')]);
  });
});

describe('Reminders permission', () => {
  it('on iOS, Settings explains reminders with a single Continue that leads to the system alert', async () => {
    render(Settings, 'ios', 'en');
    press(t('reminders.enable', undefined, 'en'));
    expect(alerts.at(-1)).toMatchObject({ title: t('reminders.prePromptTitle', undefined, 'en'), buttons: ['Continue'] });
    tapAlert('Continue');
    await settle();
    expect(notifications.asked).toBe(1);
  });
  it('on Android, Settings keeps "Not now" and "Turn on reminders", as live on Google Play', () => {
    render(Settings, 'android', 'es');
    press(t('reminders.enable', undefined, 'es'));
    expect(alerts.at(-1)?.buttons).toEqual(['Ahora no', 'Activar avisos']);
  });
  for (const os of ['ios', 'android'] as const) {
    it(`asks when an activity with a reminder is saved and the system was never asked (${os})`, async () => {
      route.params = { name: 'Read' };
      render(Editor, os, 'en');
      press(t('editor.create', undefined, 'en'));
      await settle();
      expect(appStore.getState().activities.some((a) => a.name === 'Read' && a.reminder)).toBe(true);
      expect(alerts.at(-1)?.title).toBe(t('reminders.prePromptTitle', undefined, 'en'));
      tapAlert(t(os === 'ios' ? 'reminders.prePromptContinue' : 'reminders.prePromptOk', undefined, 'en'));
      await settle();
      expect(notifications.asked).toBe(1);
      for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    });
  }
  it('does not ask again once the system has answered', async () => {
    notifications.granted = true;
    route.params = { name: 'Walk' };
    render(Editor, 'ios', 'en');
    press(t('editor.create', undefined, 'en'));
    await settle();
    expect(alerts).toEqual([]);
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
});

describe('Saving in the editor (TR-132, TR-37)', () => {
  // The canvas confirms a new activity with a toast in the button's verb; an edit says its changes are saved.
  // Both play the haptic of a save (TR-37): a soft impact on iOS, the system's Confirm on Android (TR-40).
  const today = () => appStore.getState().today;
  afterEach(() => {
    hideToast();
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });

  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`says the activity is created, in the verb of "Create activity" (${os}, ${lang})`, async () => {
        notifications.granted = true;
        route.params = { name: 'Read' };
        render(Editor, os, lang);
        press(t('editor.create', undefined, lang));
        await settle();
        expect(appStore.getState().activities.map((a) => a.name)).toEqual(['Read']);
        expect(currentToast()).toBe(t('editor.created', undefined, lang));
        expect(haptics.played).toEqual([FEEL.saved[os]]);
      });
    }
    it(`says the changes are saved when an activity is edited (${os})`, async () => {
      notifications.granted = true;
      appStore.upsertActivity({ ...newDraft('pen', today()), name: 'Pen' });
      route.params = { id: 'pen' };
      render(Editor, os, 'es');
      press(t('editor.save', undefined, 'es'));
      await settle();
      expect(currentToast()).toBe(t('editor.saved', undefined, 'es'));
      expect(haptics.played).toEqual([FEEL.saved[os]]);
    });
  }
  /**
   * What a screen reader is told when an error stops Create or Save: the words drawn under the first wrong field, on
   * iOS queued behind what VoiceOver is reading. VoiceOver and TalkBack stay on the button, where neither the scroll nor
   * those words reach them, and with nothing told the tap seemed to do nothing (TR-132, TR-75). Read as the tap is made,
   * so no toast a test before left to be said can come in between.
   */
  const toldError = (key: string, os: 'ios' | 'android', lang: Lang) => ({ message: t(key, undefined, lang), ...(os === 'ios' ? { queue: true } : {}) });
  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`draws no toast, plays nothing and saves nothing while the form has an error, and tells a screen reader that error (${os}, ${lang})`, async () => {
        // Stored with no weekday, which no form lets through: Save stops at the weekdays' error.
        notifications.granted = true;
        appStore.upsertActivity({ ...newDraft('dim', today()), name: 'Dim', freq: { type: 'weekdays', days: [] } });
        route.params = { id: 'dim' };
        render(Editor, os, lang);
        press(t('editor.save', undefined, lang));
        expect(announced).toEqual([toldError('editor.errDays', os, lang)]);
        await settle();
        expect(currentToast()).toBeNull();
        expect(haptics.played).toEqual([]);
        expect(appStore.getState().activities[0].freq).toEqual({ type: 'weekdays', days: [] });
      });
    }
  }
  // "Create activity" was dimmed until the name had a letter, with "Add a name to save" under it. It is always active
  // now, as the canvas's: with no name a tap stops at the Name field, which comes first in the form, and its error,
  // "Give the activity a name.", shows under it as every field's does (TR-132, TR-31). Nothing pops up; a screen reader,
  // which stays on the button, is told those words.
  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`keeps "Create activity" active with no name: a tap saves nothing, draws no toast and plays nothing, and a screen reader hears why (${os}, ${lang})`, async () => {
        notifications.granted = true;
        const { text } = render(Editor, os, lang);
        expect(pressables.find((p) => p.label === t('editor.create', undefined, lang))).toMatchObject({ disabled: false, style: { opacity: 1 } });
        expect(text).not.toContain({ en: 'Add a name to save', es: 'Ponle un nombre para guardar' }[lang]);
        press(t('editor.create', undefined, lang));
        // Told again on each tap: the words under Name are there from the first, so a live region would say nothing more.
        press(t('editor.create', undefined, lang));
        expect(announced).toEqual([toldError('editor.errName', os, lang), toldError('editor.errName', os, lang)]);
        await settle();
        expect(appStore.getState().activities).toEqual([]);
        expect(currentToast()).toBeNull();
        expect(haptics.played).toEqual([]);
        expect(alerts).toEqual([]);
      });
    }
    it(`keeps "Save" active on an edit whose name is gone, saves nothing there and tells a screen reader why (${os})`, async () => {
      // Stored with no name, which no form lets through, as the field reads once its name is cleared.
      notifications.granted = true;
      appStore.upsertActivity({ ...newDraft('nameless', today()), name: '' });
      route.params = { id: 'nameless' };
      render(Editor, os, 'en');
      expect(pressables.find((p) => p.label === t('editor.save', undefined, 'en'))?.disabled).toBe(false);
      press(t('editor.save', undefined, 'en'));
      expect(announced).toEqual([toldError('editor.errName', os, 'en')]);
      await settle();
      expect(currentToast()).toBeNull();
      expect(haptics.played).toEqual([]);
      expect(appStore.getState().activities.map((a) => a.name)).toEqual(['']);
    });
  }
  it('has no words left for the dimmed button', () => {
    for (const lang of LANGS) expect(t('editor.saveDisabled', undefined, lang), lang).toBe('editor.saveDisabled');
  });
  // A reminder not written "HH:MM" comes only from a hand-edited backup (TR-107). Its field shows the time it says
  // ("7:30" as 07:30), and Save used to stop at "Invalid time (HH:MM)." under it: it now keeps that time.
  for (const os of ['ios', 'android'] as const) {
    it(`saves a reminder not written "HH:MM" as the time its field shows, "7:30" as 07:30 (${os}, TR-107)`, async () => {
      notifications.granted = true;
      appStore.upsertActivity({ ...newDraft('walk', today()), name: 'Walk', reminder: '7:30' });
      appStore.upsertActivity({ ...newDraft('swim', today()), name: 'Swim', reminder: '8 pm' });
      for (const id of ['walk', 'swim']) {
        hideToast();
        route.params = { id };
        render(Editor, os, 'en');
        press(t('editor.save', undefined, 'en'));
        await settle();
        expect(currentToast(), id).toBe(t('editor.saved', undefined, 'en'));
      }
      expect(appStore.getState().activities.map((a) => a.reminder)).toEqual(['07:30', '20:00']);
    });
  }
  it('still stops at the time\'s error for a reminder that says no time, "soon" (TR-107)', async () => {
    notifications.granted = true;
    appStore.upsertActivity({ ...newDraft('nap', today()), name: 'Nap', reminder: 'soon' });
    route.params = { id: 'nap' };
    render(Editor, 'ios', 'en');
    press(t('editor.save', undefined, 'en'));
    expect(announced).toEqual([toldError('editor.errTime', 'ios', 'en')]);
    await settle();
    expect(currentToast()).toBeNull();
    expect(appStore.getState().activities[0].reminder).toBe('soon');
  });
});

describe('A link that comes while the editor is open (TR-144)', () => {
  // traceroutine://new over a new activity's editor reaches this same screen, which expo-router keeps with the link's
  // params. Over an edit the link opens a new editor on top instead (src/navigation/links.test.ts); one that did reach
  // the edit would still leave it an edit, never a create that takes the edited activity's id, and its history with it.
  // The first activity's editor stays the first activity's. Every new editor lands on Month after Create (TR-37), so
  // what tells it apart is its arrow, back to the first-activity screen (TR-159), and the create_activity it sends.
  const events: { event: string; props?: Record<string, unknown> }[] = [];
  beforeAll(() => setAnalyticsSink({ track: (event, props) => { events.push({ event, props }); } }));
  afterAll(() => setAnalyticsSink({ track: () => {} }));
  afterEach(() => {
    hideToast();
    events.length = 0;
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });

  for (const os of ['ios', 'android'] as const) {
    it(`keeps an edit an edit, with Save, Archive and Delete, and saves it as one (${os})`, async () => {
      notifications.granted = true;
      appStore.upsertActivity({ ...newDraft('gym', appStore.getState().today), name: 'Gym' });
      route.params = { id: 'gym' };
      route.relinked = {}; // traceroutine://new
      const { text } = render(Editor, os, 'en');
      expect(text).toContain(t('editor.editTitle', undefined, 'en'));
      expect(text).not.toContain(t('editor.newTitle', undefined, 'en'));
      for (const key of ['editor.save', 'editor.archive', 'editor.delete']) expect(pressables.some((p) => p.label === t(key, undefined, 'en')), key).toBe(true);
      press(t('editor.save', undefined, 'en'));
      await settle();
      expect(currentToast()).toBe(t('editor.saved', undefined, 'en'));
      expect(events.map((e) => e.event)).not.toContain('create_activity');
      expect(appStore.getState().activities.map((a) => a.name)).toEqual(['Gym']);
    });
    it(`keeps the first activity's editor the first activity's: its arrow still goes back to the first-activity screen (${os})`, () => {
      route.params = { first: '1', name: 'Read' };
      route.relinked = {}; // traceroutine://new
      route.canGoBack = false; // first-activity replaced itself with the editor
      render(Editor, os, 'en');
      press(t('editor.cancel', undefined, 'en'));
      expect(alerts).toEqual([]); // nothing changed: nothing to ask
      expect(route.replaced).toEqual(['/first-activity']); // a plain new editor's arrow leaves for Today, '/(tabs)'
    });
  }
  it("keeps the first activity's editor counting its Create as the first activity, and leading to Month", async () => {
    notifications.granted = true;
    route.params = { first: '1', name: 'Read' };
    route.relinked = {}; // traceroutine://new
    route.canGoBack = false; // first-activity replaced itself with the editor
    render(Editor, 'android', 'en');
    press(t('editor.create', undefined, 'en'));
    await settle();
    expect(appStore.getState().activities.map((a) => a.name)).toEqual(['Read']);
    expect(events.find((e) => e.event === 'create_activity')?.props).toMatchObject({ first_activity: true });
    expect(route.replaced).toEqual(['/(tabs)/month']);
  });
});

describe('The first activity (TR-71)', () => {
  // A suggestion says the activity and its frequency, and the editor opens named after the activity alone. The name was
  // cut from the suggestion at its frequency words ("every", "cada", "3 ", "lunes"…): "Entrenar día por medio" has none
  // of them, so in Spanish the editor opened named "Entrenar día por medio".
  /** Each suggestion, as the screen shows it in each language, and the name it means. */
  const SUGGESTIONS: Record<Lang, Record<string, string>> = {
    en: { 'Train every other day': 'Train', 'Treatment every 2 days': 'Treatment', 'Read 3 times a week': 'Read', 'Practice Monday, Wednesday and Friday': 'Practice' },
    es: { 'Entrenar día por medio': 'Entrenar', 'Tratamiento cada 2 días': 'Tratamiento', 'Leer 3 veces por semana': 'Leer', 'Practicar lunes, miércoles y viernes': 'Practicar' },
  };
  for (const lang of LANGS) {
    it(`opens the editor named after the activity each suggestion means, without its frequency (${lang})`, () => {
      render(FirstActivity, 'ios', lang);
      const [other, notNow] = [t('firstActivity.other', undefined, lang), t('firstActivity.skip', undefined, lang)];
      const suggestions = pressables.map((p) => p.label).filter((label) => label !== other && label !== notNow);
      expect(suggestions, 'every suggestion the screen offers, in its order').toEqual(Object.keys(SUGGESTIONS[lang]));
      const named = suggestions.map((label) => {
        press(label);
        const editor = route.replaced.at(-1) as { pathname: string; params: Record<string, string> };
        expect(editor.pathname, label).toBe('/editor');
        return editor.params.name;
      });
      expect(named).toEqual(Object.values(SUGGESTIONS[lang]));
      press(other); // an editor with no name
      expect(route.replaced.at(-1)).toEqual({ pathname: '/editor', params: { first: '1' } });
    });
  }
});

describe("The editor's back arrow (TR-159)", () => {
  // The first activity's editor has nothing under it: first-activity replaces itself with it. With changes, Android's
  // back asks and Discard goes back to the first-activity screen; the arrow (Cancel to a screen reader) landed on Today,
  // after Discard or with no changes. It goes where Android's back goes now. Every other editor's arrow is as it was.
  // With no changes the arrow leaves at once; with changes it asks first and Discard leaves the same way, which a
  // static render cannot reach (src/ui/editor/editorModel.test.ts reads it from the screen).
  afterEach(() => {
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  /** Tap the arrow of the editor opened with `params`, with a screen under it or not, and say where the app went. */
  function arrow(os: 'ios' | 'android', params: Record<string, string>, canGoBack: boolean) {
    route.params = params;
    route.canGoBack = canGoBack;
    route.replaced = [];
    route.backs = 0;
    render(Editor, os, 'en');
    press(t('editor.cancel', undefined, 'en'));
    expect(alerts).toEqual([]); // nothing changed: nothing to ask
    return { replaced: route.replaced, backs: route.backs };
  }
  for (const os of ['ios', 'android'] as const) {
    it(`takes the first activity's editor back to the first-activity screen (${os})`, () => {
      // Opened from a suggestion ("Train every other day") or from "Something else".
      for (const params of [{ first: '1', preset: 'everyOtherDay', icon: 'barbell', color: 'amber', name: 'Train', end: '' }, { first: '1' }] as Record<string, string>[]) {
        expect(arrow(os, params, false), JSON.stringify(params)).toEqual({ replaced: ['/first-activity'], backs: 0 });
      }
    });
    it(`leaves every other editor's arrow as it was: Today alone, back over a screen (${os})`, () => {
      expect(arrow(os, {}, false), "a link's editor, with the app closed").toEqual({ replaced: ['/(tabs)'], backs: 0 });
      expect(arrow(os, {}, true), "the \"+\"'s").toEqual({ replaced: [], backs: 1 });
      appStore.upsertActivity({ ...newDraft('ink', appStore.getState().today), name: 'Ink' });
      expect(arrow(os, { id: 'ink' }, true), 'an edit').toEqual({ replaced: [], backs: 1 });
    });
  }
});

describe('Where the app lands after Create (TR-37)', () => {
  // The canvas lands on Month after Create, wherever the editor was opened from: Today's "+" (or any tab's), Month's
  // and Stats' "New activity", traceroutine://new, the first activity. The app went back to that screen, all but the
  // first activity, which already went to Month. An edit still goes back to where it was.
  const today = () => appStore.getState().today;
  const releases: (() => void)[] = [];
  /** Another editor open under this one (traceroutine://new over an edit, TR-144), with changes or with none left. */
  const editorUnder = (unsaved: boolean) => releases.push(holdDraft({ unsaved: () => unsaved, ask: async () => false, discard: () => {}, close: () => {} }));
  afterEach(() => {
    hideToast();
    for (const release of releases.splice(0)) release();
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  /** Create an activity named Read in the editor opened with `params`, and say where the app went. */
  async function create(os: 'ios' | 'android', params: Record<string, string> = {}) {
    notifications.granted = true;
    route.params = { name: 'Read', ...params };
    render(Editor, os, 'en');
    press(t('editor.create', undefined, 'en'));
    await settle();
    expect(appStore.getState().activities.map((a) => a.name)).toEqual(['Read']);
    expect(currentToast()).toBe(t('editor.created', undefined, 'en'));
    return { dismissedTo: route.dismissedTo, replaced: route.replaced, backs: route.backs };
  }

  for (const os of ['ios', 'android'] as const) {
    it(`closes the editor onto Month, whichever tab is under it (${os})`, async () => {
      // The same editor opens from the "+", from "New activity" and from traceroutine://new while the app is open.
      expect(await create(os)).toEqual({ dismissedTo: ['/(tabs)/month'], replaced: [], backs: 0 });
    });
    it(`puts Month in place of an editor with nothing under it: the first activity's, or a link's with the app closed (${os})`, async () => {
      for (const params of [{ first: '1' }, {}] as Record<string, string>[]) {
        route.canGoBack = false;
        route.dismissedTo = [];
        route.replaced = [];
        expect(await create(os, params), JSON.stringify(params)).toEqual({ dismissedTo: [], replaced: ['/(tabs)/month'], backs: 0 });
        appStore.deleteActivity(appStore.getState().activities[0].id);
      }
    });
    it(`goes back to another editor open under it that still has changes, which Month would close (${os})`, async () => {
      editorUnder(true);
      expect(await create(os)).toEqual({ dismissedTo: [], replaced: [], backs: 1 });
    });
    it(`says "Activity created" on the editor it goes back to, which covers the tabs and the toast they draw (${os})`, async () => {
      // The edit is a page sheet on iOS and fills the screen on Android: only the tabs drew the toast, so a sighted
      // user was told nothing but the haptic.
      notifications.granted = true;
      appStore.upsertActivity({ ...newDraft('gym', today()), name: 'Gym' });
      editorUnder(true); // Gym's edit, changed, under the new editor
      route.params = { name: 'Read' };
      render(Editor, os, 'en');
      press(t('editor.create', undefined, 'en'));
      await settle();
      expect(route.backs).toBe(1);
      route.params = { id: 'gym' }; // the edit, on top again
      const { text } = render(Editor, os, 'en');
      expect(text).toContain(t('editor.editTitle', undefined, 'en'));
      expect(text).toContain(t('editor.created', undefined, 'en'));
    });
    it(`still lands on Month over another editor with no changes left (${os})`, async () => {
      editorUnder(false);
      expect(await create(os)).toEqual({ dismissedTo: ['/(tabs)/month'], replaced: [], backs: 0 });
    });
    it(`goes back to where it was after an edit is saved (${os})`, async () => {
      notifications.granted = true;
      appStore.upsertActivity({ ...newDraft('ink', today()), name: 'Ink' });
      route.params = { id: 'ink' };
      render(Editor, os, 'en');
      press(t('editor.save', undefined, 'en'));
      await settle();
      expect(currentToast()).toBe(t('editor.saved', undefined, 'en'));
      expect({ dismissedTo: route.dismissedTo, replaced: route.replaced, backs: route.backs }).toEqual({ dismissedTo: [], replaced: [], backs: 1 });
    });
  }
});

describe('The new-activity screen and its templates (TR-93)', () => {
  // What "+" opens has two tabs where templates may show: "New", the editor as it was, and "Templates". With Pro both
  // open. Without it, Android draws "Templates" with the Pro tag and a tap leads to Settings, where the Pro card is; iOS,
  // which sells nothing, draws no tabs at all. A template is reviewed before anything is saved: each activity can be
  // left out, or opened in the editor's form. Create saves the chosen ones together and lands on Month.
  const events: { event: string; props?: Record<string, unknown> }[] = [];
  beforeAll(() => setAnalyticsSink({ track: (event, props) => { events.push({ event, props }); } }));
  afterAll(() => setAnalyticsSink({ track: () => {} }));
  afterEach(() => {
    pro.on = false;
    templatesFlow.reset();
    hideToast();
    events.length = 0;
    focus.all = false;
    pointer.pressed = false;
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  const OSES = ['ios', 'android'] as const;
  const today = () => appStore.getState().today;
  const tabNew = (lang: Lang) => t('templates.tabNew', undefined, lang);
  const tabTemplates = (lang: Lang) => t('templates.tabTemplates', undefined, lang);
  const lockedTab = (lang: Lang) => `${tabTemplates(lang)}, ${t('templates.pro', undefined, lang)}`;
  /**
   * A tab as a screen reader names it, which is how a test finds it: its words on Android, where TalkBack says "tab"
   * itself; on iOS, which has no tab role for a view, "New, tab, 1 of 2", as the tab bar names its own.
   */
  const tab = (which: 'new' | 'templates', os: 'ios' | 'android', lang: Lang) => {
    const name = which === 'new' ? tabNew(lang) : tabTemplates(lang);
    return os === 'ios' ? t('tabs.named', { name, n: which === 'new' ? 1 : 2, count: 2 }, lang) : name;
  };
  /** How many controls the screen draws as tabs. */
  const tabsDrawn = (html: string) => html.match(/role="tab"/g)?.length ?? 0;
  /** A template's card in the gallery, as a screen reader names it: its name, its line, how many activities. */
  const card = (id: string, lang: Lang) => {
    const tpl = templateById(id)!;
    return `${t(tpl.name, undefined, lang)}. ${t(tpl.about, undefined, lang)} ${tCount('templates.count', tpl.activities.length, {}, lang)}`;
  };
  /** The button that creates `n` activities. */
  const createLabel = (n: number, lang: Lang) => (n > 1 ? t('templates.create', { n }, lang) : t('editor.create', undefined, lang));
  /** With Pro: the "Templates" tab, a tap on a template's card, and its review as the screen then draws it. */
  const review = (os: 'ios' | 'android', lang: Lang, id: string) => {
    pro.on = true;
    templatesFlow.show('templates');
    render(Editor, os, lang);
    press(card(id, lang));
    return render(Editor, os, lang);
  };
  const made = () => appStore.getState().activities;
  /** `count` activities the phone already has active. */
  const here = (count: number) => { for (let i = 1; i <= count; i++) appStore.upsertActivity({ ...newDraft(`h${i}`, today()), name: `h${i}` }); };

  describe('who sees the tabs', () => {
    for (const lang of LANGS) {
      it(`iOS without Pro: none, and nothing about templates or Pro; the screen is the editor (${lang})`, () => {
        // Even if a template were being reviewed, one of its activities in the form, the screen draws its own form: the
        // gate is asked on every draw.
        const morning = templateById('morning')!;
        templatesFlow.open(morning, templateActivities(morning, { today: today(), lang, newId: () => 'left-over' }));
        templatesFlow.edit(0);
        const { html, text } = render(Editor, 'ios', lang);
        expect(tabsDrawn(html)).toBe(0);
        expect(text).toContain(t('editor.newTitle', undefined, lang));
        expect(html).toContain(`<input aria-label="${t('editor.name', undefined, lang)}" data-value=""`); // its own activity, not the template's
        expect(text).toContain(t('editor.frequency', undefined, lang));
        expect(text).not.toContain(tabTemplates(lang));
        expect(text).not.toMatch(PURCHASE_WORDS);
        expect(pressables.some((p) => p.label === t('editor.create', undefined, lang))).toBe(true);
      });
      it(`Android without Pro: "New" and "Templates" with the Pro tag, and a tap on it leads to Settings (${lang})`, () => {
        const { html, text } = render(Editor, 'android', lang);
        expect(tabsDrawn(html)).toBe(2);
        expect(html).toContain(`role="tab" aria-selected="true"`);
        expect(text).toContain(`${tabNew(lang)} ${tabTemplates(lang)} Pro`);
        expect(text).toContain(t('editor.frequency', undefined, lang)); // the form, under the tabs
        expect(pressables.find((p) => p.label === lockedTab(lang))?.hint).toBe(t('templates.proHint', undefined, lang));
        press(lockedTab(lang));
        expect(alerts).toEqual([]); // nothing changed in the form: nothing to ask
        expect({ backs: route.backs, pushed: route.pushed }).toEqual({ backs: 1, pushed: ['/(tabs)/settings'] });
        expect(templatesFlow.get().pane).toBe('new'); // the gallery never opens
        press(tabNew(lang));
        expect(route.pushed).toHaveLength(1);
      });
    }
    it('Android without Pro draws the form even when the gallery was left open by a Pro that is gone', () => {
      templatesFlow.show('templates');
      const { text } = render(Editor, 'android', 'en');
      expect(text).toContain(t('editor.frequency', undefined, 'en'));
      expect(text).not.toContain(t('templates.intro', undefined, 'en'));
    });
    for (const os of OSES) {
      for (const lang of LANGS) {
        it(`with Pro: both tabs, no tag, and "Templates" opens the gallery of five (${os}, ${lang})`, () => {
          pro.on = true;
          const first = render(Editor, os, lang);
          expect(tabsDrawn(first.html)).toBe(2);
          expect(first.text).toContain(`${tabNew(lang)} ${tabTemplates(lang)} ${t('editor.name', undefined, lang).toUpperCase()}`); // no tag between the tabs and the form
          expect(pressables.some((p) => p.label === lockedTab(lang))).toBe(false);
          expect(pressables.find((p) => p.label === tab('templates', os, lang))).toMatchObject({ hint: undefined, disabled: false });
          press(tab('templates', os, lang));
          expect(route.pushed).toEqual([]);
          const gallery = render(Editor, os, lang);
          expect(tabsDrawn(gallery.html)).toBe(2);
          expect(gallery.text).toContain(t('templates.intro', undefined, lang));
          expect(gallery.text).not.toContain(t('editor.frequency', undefined, lang)); // the form is the other tab
          expect(pressables.map((p) => p.label).filter((label) => TEMPLATES.some((tpl) => label === card(tpl.id, lang)))).toEqual(TEMPLATES.map((tpl) => card(tpl.id, lang)));
          for (const tpl of TEMPLATES) expect(gallery.text).toContain(`${t(tpl.name, undefined, lang)} ${t(tpl.about, undefined, lang)} ${tCount('templates.count', tpl.activities.length, {}, lang)}`);
          press(tab('new', os, lang));
          expect(render(Editor, os, lang).text).toContain(t('editor.frequency', undefined, lang));
        });
        it(`never on an edit, nor on the first activity's editor, with Pro or without (${os}, ${lang})`, () => {
          appStore.upsertActivity({ ...newDraft('ink', today()), name: 'Ink' });
          // A template under review in the new-activity screen, one of its activities in the form: none of it is theirs.
          const study = templateById('study')!;
          templatesFlow.open(study, templateActivities(study, { today: today(), lang, newId: () => 'other-screen' }));
          templatesFlow.edit(1);
          for (const has of [true, false]) {
            pro.on = has;
            for (const params of [{ id: 'ink' }, { first: '1' }, { first: '1', preset: 'mwf', name: 'Practice' }] as Record<string, string>[]) {
              route.params = params;
              const { html, text } = render(Editor, os, lang);
              expect(tabsDrawn(html), JSON.stringify(params)).toBe(0);
              expect(text).toContain(t(params.id ? 'editor.editTitle' : 'editor.newTitle', undefined, lang));
              expect(html).toContain(`<input aria-label="${t('editor.name', undefined, lang)}" data-value="${params.id ? 'Ink' : (params.name ?? '')}"`);
              expect(pressables.some((p) => p.label === t(params.id ? 'editor.save' : 'editor.create', undefined, lang))).toBe(true);
              expect(text).toContain(t('editor.frequency', undefined, lang));
              expect(text).not.toContain(tabTemplates(lang));
            }
          }
        });
      }
    }
    it('names the tabs as tabs to a screen reader, the one shown selected: by their role on Android, in words on iOS', () => {
      pro.on = true;
      const android = render(Editor, 'android', 'en').html;
      expect(android).toContain('<button role="tab" aria-selected="true"');
      expect(android).toContain('<button role="tab" aria-selected="false"');
      // iOS has no tab role for a view: each is named as the tab bar names its own, in the app's language.
      expect(render(Editor, 'ios', 'en').html).toContain('<button aria-label="New, tab, 1 of 2" role="tab" aria-selected="true"');
      templatesFlow.show('templates');
      const es = render(Editor, 'ios', 'es').html;
      expect(es).toContain('<button aria-label="Nueva, pestaña, 1 de 2" role="tab" aria-selected="false"');
      expect(es).toContain('<button aria-label="Plantillas, pestaña, 2 de 2" role="tab" aria-selected="true"');
    });
  });

  describe('the review of a template', () => {
    for (const os of OSES) {
      for (const lang of LANGS) {
        it(`lists its activities with their name and frequency, all chosen, each with Edit (${os}, ${lang})`, () => {
          const { text, html } = review(os, lang, 'skincare');
          const drafts = templatesFlow.get().review!.drafts;
          expect(drafts.map((a) => [a.name, a.start])).toEqual([['Retinol', today()], [t('templates.items.skincare.cleanse', undefined, lang), today()]]);
          expect(text).toContain(`${t('templates.items.skincare.name', undefined, lang)} ${t('templates.reviewHelp', undefined, lang)}`);
          for (const a of drafts) {
            expect(text).toContain(`${a.name} ${freqLabel(a.freq, lang)} ${t('today.edit', undefined, lang)}`);
            expect(html).toContain(`<button aria-label="${a.name}" role="checkbox" aria-checked="true"`);
            expect(pressables.some((p) => p.label === t('templates.editNamed', { name: a.name }, lang))).toBe(true);
          }
          expect(pressables.find((p) => p.label === createLabel(2, lang))).toMatchObject({ disabled: false });
          expect(tabsDrawn(html)).toBe(2);
          expect(made()).toEqual([]); // nothing is saved by looking
        });
      }
      it(`says when a treatment ends, 21 days counting today (${os})`, () => {
        const { text } = review(os, 'en', 'treatment');
        const end = addDays(today(), 20);
        expect(text).toContain(`Treatment Every other day · ${t('today.until', { date: formatShortDate(end, 'en') }, 'en')} Edit`);
      });
    }
    it('leaves an activity out and puts it back, and Create says how many it will create', () => {
      review('android', 'en', 'morning');
      press('Stretch');
      let drawn = render(Editor, 'android', 'en');
      expect(drawn.html).toContain('<button aria-label="Stretch" role="checkbox" aria-checked="false"');
      expect(drawn.html).toContain('<button aria-label="Drink water" role="checkbox" aria-checked="true"');
      expect(pressables.some((p) => p.label === createLabel(2, 'en'))).toBe(true);
      press('Drink water');
      render(Editor, 'android', 'en');
      expect(pressables.some((p) => p.label === t('editor.create', undefined, 'en'))).toBe(true); // one left: "Create activity"
      press('Read 10 minutes');
      render(Editor, 'android', 'en');
      // Every one left out: nothing to create, and the button is dimmed as every disabled control is.
      expect(pressables.find((p) => p.label === t('editor.create', undefined, 'en'))).toMatchObject({ disabled: true, style: { opacity: DISABLED_OPACITY } });
      press('Stretch');
      drawn = render(Editor, 'android', 'en');
      expect(drawn.html).toContain('<button aria-label="Stretch" role="checkbox" aria-checked="true"');
    });
    for (const lang of LANGS) {
      it(`goes back to all the templates from its arrow and from its tab, with nothing to ask while nothing was changed (${lang})`, () => {
        review('ios', lang, 'study');
        expect(pressables.some((p) => p.label === t('editor.cancel', undefined, lang))).toBe(false); // the arrow goes one step back here
        press(t('templates.all', undefined, lang));
        expect(alerts).toEqual([]);
        expect(templatesFlow.get()).toEqual({ pane: 'templates', review: null });
        expect(route.backs).toBe(0); // the screen stays
        review('ios', lang, 'study');
        press(tab('templates', 'ios', lang));
        expect(templatesFlow.get().review).toBeNull();
        // In the gallery the arrow is the editor's Cancel again, and closes the screen.
        render(Editor, 'ios', lang);
        press(t('editor.cancel', undefined, lang));
        expect(route.backs).toBe(1);
      });
    }
    it('asks before leaving a review in which an activity was changed: Keep editing stays, Discard goes back to the templates', () => {
      review('android', 'es', 'morning');
      templatesFlow.edit(0);
      templatesFlow.change((d) => ({ ...d, name: 'Té' }));
      templatesFlow.keep(templatesFlow.get().review!.part!.draft);
      render(Editor, 'android', 'es');
      press(t('templates.all', undefined, 'es'));
      expect(alerts.at(-1)).toMatchObject({ title: t('editor.unsaved', undefined, 'es'), buttons: [t('editor.keepEditing', undefined, 'es'), t('editor.discard', undefined, 'es')] });
      tapAlert(t('editor.keepEditing', undefined, 'es'));
      expect(templatesFlow.get().review?.drafts[0].name).toBe('Té');
      press(t('templates.all', undefined, 'es'));
      tapAlert(t('editor.discard', undefined, 'es'));
      expect(templatesFlow.get()).toEqual({ pane: 'templates', review: null });
      expect(route.backs).toBe(0);
    });
    it('keeps the review under the "New" tab, and comes back to it', () => {
      review('ios', 'en', 'study');
      press(tab('new', 'ios', 'en'));
      expect(render(Editor, 'ios', 'en').text).toContain(t('editor.frequency', undefined, 'en'));
      press(tab('templates', 'ios', 'en'));
      expect(render(Editor, 'ios', 'en').text).toContain(t('templates.reviewHelp', undefined, 'en'));
    });
  });

  describe('Create in the review', () => {
    for (const os of OSES) {
      for (const lang of LANGS) {
        it(`creates "Push / Pull / Legs" as one activity whose cycle waits, says so and lands on Month (${os}, ${lang})`, async () => {
          notifications.granted = true;
          review(os, lang, 'pushPullLegs');
          press(t('editor.create', undefined, lang));
          await settle();
          expect(made()).toHaveLength(1);
          expect(made()[0]).toMatchObject({ name: t('firstActivity.names.train', undefined, lang), start: today(), end: null, icon: 'barbell', color: 'amber', reminder: '08:00', freq: { type: 'cycle', anchor: 'relative', steps: localizedCycleSteps(lang) } });
          expect(currentToast()).toBe(t('editor.created', undefined, lang));
          expect(haptics.played).toEqual([FEEL.saved[os]]);
          expect({ dismissedTo: route.dismissedTo, replaced: route.replaced, backs: route.backs }).toEqual({ dismissedTo: ['/(tabs)/month'], replaced: [], backs: 0 });
          expect(alerts).toEqual([]);
        });
        it(`creates the three of "Morning routine" together, in their order, with one toast that counts them (${os}, ${lang})`, async () => {
          notifications.granted = true;
          review(os, lang, 'morning');
          let changes = 0;
          const stop = appStore.subscribe(() => { changes += 1; });
          press(createLabel(3, lang));
          await settle();
          stop();
          expect(changes).toBe(1);
          expect(made().map((a) => [a.name, a.freq.type, a.record])).toEqual([
            [t('templates.items.morning.water', undefined, lang), 'daily', 'check'],
            [t('templates.items.morning.stretch', undefined, lang), 'daily', 'check'],
            [t('templates.items.morning.read', undefined, lang), 'daily', 'minutes'],
          ]);
          expect(currentToast()).toBe({ en: "3 activities created — they're on your grid now", es: '3 actividades creadas — ya están en tu cuadrícula' }[lang]);
          expect(haptics.played).toEqual([FEEL.saved[os]]);
          expect(route.dismissedTo).toEqual(['/(tabs)/month']);
        });
      }
      it(`creates only the ones chosen, and tells analytics the template and each frequency, never a name (${os})`, async () => {
        notifications.granted = true;
        review(os, 'es', 'study');
        press('Estudiar'); // left out
        render(Editor, os, 'es');
        press(t('editor.create', undefined, 'es'));
        await settle();
        expect(made().map((a) => a.name)).toEqual(['Repasar']);
        expect(events).toEqual([{ event: 'create_activity', props: { type: 'weekdays', anchor: 'calendar', first_activity: false, template: 'study' } }]);
        expect(currentToast()).toBe(t('editor.created', undefined, 'es'));
      });
      it(`offers the reminders once, after saving, when the system was never asked (${os})`, async () => {
        review(os, 'en', 'morning');
        press(createLabel(3, 'en'));
        await settle();
        expect(made()).toHaveLength(3);
        expect(alerts.map((a) => a.title)).toEqual([t('reminders.prePromptTitle', undefined, 'en')]);
        expect(currentToast()).toBeNull(); // the toast waits for the answer, as the editor's does
        tapAlert(t(os === 'ios' ? 'reminders.prePromptContinue' : 'reminders.prePromptOk', undefined, 'en'));
        await settle();
        expect(notifications.asked).toBe(1);
        expect(currentToast()).toBe("3 activities created — they're on your grid now");
        expect(route.dismissedTo).toEqual(['/(tabs)/month']);
      });
      it(`puts Month in place of a screen with nothing under it (${os})`, async () => {
        notifications.granted = true;
        route.canGoBack = false;
        review(os, 'en', 'skincare');
        press(createLabel(2, 'en'));
        await settle();
        expect({ dismissedTo: route.dismissedTo, replaced: route.replaced }).toEqual({ dismissedTo: [], replaced: ['/(tabs)/month'] });
      });
    }
    it('gives Month the cycle\'s steps and its rest from today, as the screen then draws them', async () => {
      notifications.granted = true;
      review('android', 'en', 'pushPullLegs');
      press(t('editor.create', undefined, 'en'));
      await settle();
      const { html } = render(Month, 'android', 'en');
      /** A day's cell as a screen reader names it: the activity, the day, its state and, on a due day, the cycle's step. */
      const cell = (offset: number, state: CellState, step?: string) =>
        `aria-label="${t('month.cellLabel', { name: 'Train', date: formatShortDate(addDays(today(), offset), 'en'), state: t(`states.${state}`, undefined, 'en') }, 'en')}${step ? ` · ${step}` : ''}"`;
      expect(html).toContain(cell(0, 'pending', 'Push'));
      // Month draws this month's days: today is one of them, and the next ones are unless the month ends first.
      const inMonth = (offset: number) => addDays(today(), offset).slice(0, 7) === today().slice(0, 7);
      for (const [offset, state, step] of [[1, 'future', 'Pull'], [2, 'future', 'Legs'], [3, 'none', undefined], [4, 'future', 'Push']] as const) {
        if (inMonth(offset)) expect(html, `day +${offset}`).toContain(cell(offset, state, step));
      }
      if (addDays(today(), -1).slice(0, 7) === today().slice(0, 7)) expect(html).toContain(cell(-1, 'none')); // before it existed
    });
  });

  // Templates are a Pro feature, and Pro has no limit of active activities (TR-96): whoever reaches a template's
  // review can create all of it. What the review would say against the limit (`fitNotice`, src/templates/index.ts,
  // "Only 2 of these 3 fit") is for someone with a limit, and nobody with one gets this far.
  describe('no limit of active activities, as Pro has none (TR-96)', () => {
    for (const os of OSES) {
      for (const lang of LANGS) {
        it(`creates a template that fits in the places left (${os}, ${lang})`, async () => {
          notifications.granted = true;
          here(2);
          const { text } = review(os, lang, 'morning');
          expect(text).not.toContain(String(FREE_ACTIVE_LIMIT)); // nothing about the limit
          press(createLabel(3, lang));
          await settle();
          expect(appStore.activeCount()).toBe(5);
          expect(events.map((e) => e.event)).toEqual(['create_activity', 'create_activity', 'create_activity']);
        });
        it(`creates a whole template past ${FREE_ACTIVE_LIMIT} active ones, with no word about a limit, plans or paying (${os}, ${lang})`, async () => {
          notifications.granted = true;
          here(4);
          const { text } = review(os, lang, 'morning');
          for (const fit of [0, 1, 2]) expect(text).not.toContain(fitNotice(fit, 3, lang)!);
          expect(text).not.toContain(String(FREE_ACTIVE_LIMIT));
          expect(text.slice(text.indexOf(t('templates.items.morning.name', undefined, lang)))).not.toMatch(PURCHASE_WORDS);
          press(createLabel(3, lang));
          await settle();
          expect(appStore.activeCount()).toBe(7);
          expect(alerts).toEqual([]);
          for (const fit of [0, 1, 2]) expect(announced.map((a) => a.message)).not.toContain(fitNotice(fit, 3, lang)!);
          expect(events.map((e) => e.event)).toEqual(['create_activity', 'create_activity', 'create_activity']); // no free_limit_reached
          expect(route.dismissedTo).toEqual(['/(tabs)/month']);
        });
        it(`with ${FREE_ACTIVE_LIMIT} already active, still creates it: no alert about the limit (${os}, ${lang})`, async () => {
          notifications.granted = true;
          here(5);
          const { text } = review(os, lang, 'skincare');
          expect(text).not.toContain(fitNotice(0, 2, lang)!);
          press(createLabel(2, lang));
          await settle();
          expect(appStore.activeCount()).toBe(7);
          expect(alerts).toEqual([]);
          expect(events.some((e) => e.event === 'free_limit_reached')).toBe(false);
        });
      }
    }
    it('the line the review keeps for a limit says how many fit, in words that sell nothing', () => {
      for (const lang of LANGS) {
        expect(fitNotice(3, 3, lang)).toBeNull();
        for (const [fit, chosen] of [[2, 3], [0, 2], [0, 1]] as const) {
          const notice = fitNotice(fit, chosen, lang)!;
          expect(notice).toContain(String(FREE_ACTIVE_LIMIT));
          expect(notice).not.toMatch(PURCHASE_WORDS);
        }
      }
    });
  });

  describe("one of a template's activities in the editor's form", () => {
    /** The review of `id`, then "Edit" on the activity at `index`, and the form as the screen then draws it. */
    const edit = (os: 'ios' | 'android', lang: Lang, id: string, index: number) => {
      review(os, lang, id);
      press(t('templates.editNamed', { name: templatesFlow.get().review!.drafts[index].name }, lang));
      return render(Editor, os, lang);
    };
    for (const os of OSES) {
      for (const lang of LANGS) {
        it(`opens it with what the template gave it, under "Edit activity", with Done and no tabs (${os}, ${lang})`, () => {
          const { html, text } = edit(os, lang, 'morning', 2);
          const name = t('templates.items.morning.read', undefined, lang);
          expect(templatesFlow.get().review?.part).toMatchObject({ index: 2, touched: false, draft: { name } });
          expect(text).toContain(t('editor.editTitle', undefined, lang));
          expect(text).not.toContain(t('editor.newTitle', undefined, lang));
          expect(tabsDrawn(html)).toBe(0);
          expect(html).toContain(`<input aria-label="${t('editor.name', undefined, lang)}" data-value="${name}"`);
          const labels = pressables.map((p) => p.label);
          expect(labels).toContain(t('templates.done', undefined, lang));
          for (const key of ['editor.create', 'editor.save', 'editor.archive', 'editor.delete']) expect(labels, key).not.toContain(t(key, undefined, lang));
          expect(html).toMatch(new RegExp(`<button role="radio" aria-selected="true"[^>]*><span[^>]*>${t('editor.recordMinutes', undefined, lang)}</span>`)); // logged in minutes
        });
        it(`Done goes back to the review and saves nothing; what the form changed is kept there (${os}, ${lang})`, async () => {
          here(5); // the limit is the review's business, not the form's
          edit(os, lang, 'skincare', 0);
          press(t('presets.daily', undefined, lang)); // a tap in the form itself
          expect(templatesFlow.get().review?.part).toMatchObject({ touched: true, draft: { name: 'Retinol', freq: { type: 'daily' } } });
          templatesFlow.change((d) => ({ ...d, name: '  Retinol 0.5  ' })); // typed in the Name field
          render(Editor, os, lang);
          press(t('templates.done', undefined, lang));
          await settle();
          expect(templatesFlow.get().review).toMatchObject({ part: null, edited: true, chosen: [true, true] });
          expect(templatesFlow.get().review?.drafts[0]).toMatchObject({ name: 'Retinol 0.5', freq: { type: 'daily' } });
          expect(appStore.activeCount()).toBe(5);
          expect(alerts).toEqual([]);
          expect(currentToast()).toBeNull();
          expect(haptics.played).toEqual([]);
          expect(route.backs).toBe(0);
          expect(render(Editor, os, lang).text).toContain(`Retinol 0.5 ${freqLabel({ type: 'daily' }, lang)}`);
        });
      }
      it(`stops Done at an error, as Create does, and tells a screen reader (${os})`, () => {
        edit(os, 'en', 'study', 1);
        templatesFlow.change((d) => ({ ...d, name: ' ' }));
        render(Editor, os, 'en');
        press(t('templates.done', undefined, 'en'));
        expect(announced).toEqual([{ message: t('editor.errName', undefined, 'en'), ...(os === 'ios' ? { queue: true } : {}) }]);
        expect(templatesFlow.get().review?.part?.index).toBe(1); // still in the form
        expect(templatesFlow.get().review?.drafts[1].name).toBe('Review');
      });
      it(`Cancel goes back to the review: at once with nothing changed, after Discard with changes, which are dropped (${os})`, () => {
        edit(os, 'en', 'study', 0);
        press(t('editor.cancel', undefined, 'en'));
        expect(alerts).toEqual([]);
        expect(templatesFlow.get().review).toMatchObject({ part: null, edited: false });
        expect(route.backs).toBe(0); // the screen stays, on the review
        render(Editor, os, 'en');
        press(t('templates.editNamed', { name: 'Study' }, 'en'));
        render(Editor, os, 'en');
        press(t('presets.weekends', undefined, 'en'));
        render(Editor, os, 'en');
        press(t('editor.cancel', undefined, 'en'));
        expect(alerts.at(-1)?.title).toBe(t('editor.unsaved', undefined, 'en'));
        tapAlert(t('editor.keepEditing', undefined, 'en'));
        expect(templatesFlow.get().review?.part?.draft.freq.type).toBe('weekdays');
        press(t('editor.cancel', undefined, 'en'));
        tapAlert(t('editor.discard', undefined, 'en'));
        expect(templatesFlow.get().review).toMatchObject({ part: null, edited: false });
        expect(templatesFlow.get().review?.drafts[0].freq.type).toBe('perWeek');
        expect(route.backs).toBe(0);
      });
    }
    it('creates the activity as it was changed', async () => {
      notifications.granted = true;
      edit('ios', 'en', 'treatment', 0);
      press(t('editor.duration4w', undefined, 'en'));
      render(Editor, 'ios', 'en');
      press(t('templates.done', undefined, 'en'));
      render(Editor, 'ios', 'en');
      press(t('editor.create', undefined, 'en'));
      await settle();
      expect(made().map((a) => [a.name, a.end])).toEqual([['Treatment', addDays(today(), 27)]]);
    });
  });

  describe('pressed looks and touch targets', () => {
    const styleOf = (label: string) => [...pressables].reverse().find((p) => p.label === label)?.style;
    for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
      it(`tints a template's card pressed, mixed into its surface, and rings it for keyboard focus (${mode})`, () => {
        pro.on = true;
        templatesFlow.show('templates');
        render(Editor, 'android', 'en', mode);
        expect(styleOf(card('study', 'en'))).toMatchObject({ backgroundColor: th.surface, borderColor: th.line });
        pointer.pressed = true;
        render(Editor, 'android', 'en', mode);
        expect(styleOf(card('study', 'en'))?.backgroundColor).toBe(mix(th.surface, th.text, 0.14));
        pointer.pressed = false;
        focus.all = true;
        render(Editor, 'android', 'en', mode);
        expect(styleOf(card('study', 'en'))).toMatchObject({ outlineColor: th.accent, outlineOffset: 2 });
      });
      it(`fills an activity's box with its colour while it is in, and tints it pressed (${mode})`, () => {
        review('ios', 'en', 'skincare'); // Retinol in violet, Cleanse in sky
        templatesFlow.toggle(1);
        const box = (html: string, name: string) => html.match(new RegExp(`<button aria-label="${name}" role="checkbox"[^>]*><div[^>]*data-bg="([^"]*)"[^>]*data-border-color="([^"]*)"`))?.slice(1);
        let { html } = render(Editor, 'ios', 'en', mode);
        expect(box(html, 'Retinol')).toEqual([th.hues.accent, th.hues.accent]);
        expect(box(html, 'Cleanse')).toEqual(['transparent', th.muted]);
        pointer.pressed = true;
        ({ html } = render(Editor, 'ios', 'en', mode));
        expect(box(html, 'Retinol')?.[0]).toBe(mix(th.hues.accent, th.text, 0.14));
        expect(box(html, 'Cleanse')?.[0]).toBe(rgba(th.text, 0.14));
      });
    }
    it("takes taps over 44 points on an activity's box and its Edit, which never reach the next row", () => {
      review('android', 'en', 'morning');
      expect(pressables.find((p) => p.label === 'Stretch')).toMatchObject({ hitSlop: 4, style: { width: 36, height: 36 } });
      expect(pressables.find((p) => p.label === 'Edit Stretch')).toMatchObject({ hitSlop: { left: 8, right: 8 }, style: { minHeight: 44 } });
    });
  });
});

describe('The screen for a link the app has no screen for (TR-145, TR-146)', () => {
  // "Go to Today" goes back to the tabs under it. A plain link opened a second copy of the tabs over it, and that copy
  // jumped to the tab the app was left on, so the user landed on Stats instead of Today.
  for (const lang of LANGS) {
    it(`says so, and goes back to the tabs under it for Today (${lang})`, () => {
      const { text } = render(NotFound, 'android', lang);
      expect(text).toBe(`${t('notFound.body', undefined, lang)} ${t('notFound.goToday', undefined, lang)}`);
      expect(route.links).toEqual([expect.objectContaining({ href: '/', dismissTo: true })]);
    });
  }
});

describe('The toast on each tab (TR-132)', () => {
  afterEach(() => hideToast());

  it('is drawn by Today and Settings while there is one, and gone after', () => {
    showToast('Changes saved');
    for (const screen of [Today, Settings]) expect(render(screen, 'ios', 'en').text).toContain('Changes saved');
    hideToast();
    for (const screen of [Today, Settings]) expect(render(screen, 'android', 'en').text).not.toContain('Changes saved');
  });
  it('is drawn as the canvas draws it: neutral-900, with neutral-200 text in the dark theme, its words wrapping at a larger text size', () => {
    showToast('Data deleted');
    // Up to 3 lines where the canvas cuts one with an ellipsis: the toast takes no tap, so the rest could not be read.
    expect(render(Settings, 'android', 'en').html).toMatch(new RegExp(`data-bg="${neutral[900]}"[^>]*><span data-number-of-lines="3" data-color="${neutral[200]}">Data deleted</span>`));
    expect(render(Today, 'ios', 'en', 'light').html).toMatch(new RegExp(`data-bg="${light.surface2}"[^>]*><span data-number-of-lines="3" data-color="${light.text}">Data deleted</span>`));
  });
});

describe("Today's value sheet with the decimal pad up", () => {
  // The "How much?" sheet is mounted inside each row of the Today list. With the list's default
  // keyboardShouldPersistTaps ("never"), the first tap on "Done" only closed the keyboard and nothing was
  // logged. The list has to hand the first tap to the sheet's buttons, on both platforms (Android before
  // 11 always treats a focused field as an open keyboard).
  beforeAll(() => {
    const today = appStore.getState().today;
    appStore.upsertActivity({ ...newDraft('run', today), name: 'Run', record: 'amount', unit: 'km', freq: { type: 'daily' } });
  });
  afterAll(() => appStore.deleteActivity('run'));

  for (const os of ['ios', 'android'] as const) {
    it(`lets the first tap reach the sheet's buttons (${os})`, () => {
      const { html, text } = render(Today, os, 'en');
      expect(text).toContain('Run'); // the row is in the list
      // SafeAreaView, then the list.
      expect(html).toMatch(/^<div[^>]*><div data-keyboard-should-persist-taps="handled"/);
    });
  }
});

describe('Settings in the light theme', () => {
  /** The background of the option labelled `label` and the colour of its label. */
  const pill = (html: string, label: string) => {
    const m = html.match(new RegExp(`<button[^>]*data-bg="([^"]+)"[^>]*><span[^>]*data-color="([^"]+)"[^>]*>${label}</span></button>`));
    if (!m) throw new Error(`No selected option "${label}"`);
    return { bg: m[1], color: m[2] };
  };
  for (const lang of LANGS) {
    it(`shows the selected language and theme on a light tint with a readable label (${lang})`, () => {
      const { html } = render(Settings, 'ios', lang, 'light');
      for (const label of [lang.toUpperCase(), t('settings.dark', undefined, lang)]) {
        // The store's theme is still dark here; the screen is drawn in the light theme around it.
        const { bg, color } = pill(html, label);
        expect(bg).toBe(light.accentTint);
        expect(color).toBe(light.onAccentTint);
        expect(color).not.toBe(bg);
      }
    });
  }
  it('draws the kicker in the light theme kicker colour', () => {
    const { html } = render(Settings, 'ios', 'en', 'light');
    expect(html).toContain(`data-color="${light.kicker}">SETTINGS</span>`);
  });
  it("draws a row's help in the light theme's subtle ink (TR-147)", () => {
    const { html } = render(Settings, 'ios', 'en', 'light');
    expect(html).toContain(`data-color="${light.subtle}">${t('settings.morningSummaryHelp', undefined, 'en').replace(/'/g, '&#x27;')}</span>`);
  });
  // TR-133: the card faded down from accent-900 in both themes, so in the light one its dark ink sat on a dark top.
  for (const [mode, th] of [['light', light], ['dark', dark]] as const) {
    it(`on Android, draws the Pro card on its theme's tint, with the title and the body in the theme's inks (${mode})`, () => {
      const { html } = render(Settings, 'android', 'en', mode);
      expect(html).toContain(`<stop offset="0" stop-color="${th.proTint}" stop-opacity="0.55">`);
      expect(html).toContain(`data-color="${th.text}">TraceRoutine Pro</span>`);
      expect(html).toContain(`data-color="${th.muted}">${t('settings.proBody', undefined, 'en')}</span>`);
    });
  }
});

describe('The tab bar (TR-134)', () => {
  // In the light theme the shown tab was a pale lilac (1.4:1) and the others neutral-600 on neutral-300 (2.9:1).
  for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
    it(`labels the tab shown and the others in the theme's nav colours, on the theme's bar (${mode})`, () => {
      render(TabBar, 'ios', 'en', mode);
      expect(route.tabs).toMatchObject({ tabBarActiveTintColor: th.navActive, tabBarInactiveTintColor: th.navInactive, tabBarStyle: { backgroundColor: th.chrome } });
      // The "+" is drawn on the ground, in the canvas's accent-500 ring.
      expect(pressables.find((p) => p.label === t('editor.newTitle', undefined, 'en'))?.style).toMatchObject({ backgroundColor: th.bg, borderColor: accentRamp[500] });
    });
  }
});

describe("The tab bar's tabs (TR-150)", () => {
  // React Navigation drew the four labelled tabs: nothing pressed on iOS, a black ripple on Android, no hover and the
  // platform's own keyboard focus. They take the app's states now, as every other control does.
  afterEach(() => {
    focus.all = false;
    pointer.pressed = false;
    pointer.hovered = false;
  });
  type Bar = {
    tabBarButton: (p: { 'aria-selected': boolean; onPress: () => void; children: ReactNode }) => ReactNode;
    tabBarLabel: (p: { focused: boolean; color: string; position: 'below-icon' | 'beside-icon'; children: string }) => ReactNode;
    tabBarActiveTintColor: string;
    tabBarInactiveTintColor: string;
  };
  type Tab = { title: string; tabBarIcon: (p: { focused: boolean; color: string; size: number }) => ReactNode; tabBarAccessibilityLabel?: string };
  /**
   * The tab `name`, shown or not, as React Navigation draws it in the theme `mode`: the bar's button round both copies
   * of the icon (it fades between them) and the label, each in the bar's colour for it. Returns the button's style, the
   * ink of its label and of the copy of the icon that shows.
   */
  function drawTab(name: string, shown: boolean, mode: ThemeMode = 'dark') {
    render(TabBar, 'android', 'en', mode);
    const bar = route.tabs as Bar;
    const { title, tabBarIcon } = route.screens[name] as Tab;
    glyphs.drawn = [];
    const { html } = render(
      () =>
        bar.tabBarButton({
          'aria-selected': shown,
          onPress: () => {},
          children: createElement(
            Fragment,
            null,
            tabBarIcon({ focused: true, color: bar.tabBarActiveTintColor, size: 25 }),
            tabBarIcon({ focused: false, color: bar.tabBarInactiveTintColor, size: 25 }),
            bar.tabBarLabel({ focused: shown, color: shown ? bar.tabBarActiveTintColor : bar.tabBarInactiveTintColor, position: 'below-icon', children: title }),
          ),
        }),
      'android',
      'en',
      mode,
    );
    return {
      style: pressables.find((p) => p.label === title)?.style,
      label: html.match(new RegExp(`<span[^>]*data-color="([^"]+)"[^>]*>${title}</span>`))?.[1],
      glyph: glyphs.drawn[shown ? 0 : 1]?.color,
    };
  }
  it('rings a tab 2 inside it under keyboard focus, since the tabs touch, and draws no ring otherwise', () => {
    expect(drawTab('month', false).style).not.toHaveProperty('outlineColor');
    focus.all = true;
    expect(drawTab('month', false).style).toMatchObject({ outlineWidth: 2, outlineColor: dark.accent, outlineOffset: -2 });
    expect(drawTab('index', true, 'light').style).toMatchObject({ outlineColor: light.accent, outlineOffset: -2 });
  });
  // The accent text is accent-300 in the dark theme, the canvas's hover on the bar (tokens.test.ts).
  for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
    it(`turns a tab not shown the accent text, icon and label, pressed or hovered, and leaves the tab shown as it is (${mode})`, () => {
      expect(drawTab('stats', false, mode)).toMatchObject({ label: th.navInactive, glyph: th.navInactive });
      expect(drawTab('stats', true, mode)).toMatchObject({ label: th.navActive, glyph: th.navActive });
      pointer.pressed = true;
      expect(drawTab('stats', false, mode)).toMatchObject({ label: th.accentText, glyph: th.accentText });
      expect(drawTab('stats', true, mode)).toMatchObject({ label: th.navActive, glyph: th.navActive });
      pointer.pressed = false;
      pointer.hovered = true;
      expect(drawTab('settings', false, mode)).toMatchObject({ label: th.accentText, glyph: th.accentText });
    });
  }
  it("names each tab for VoiceOver as React Navigation did while it drew the labels, in the app's language", () => {
    const named = () => ['index', 'month', 'stats', 'settings'].map((name) => (route.screens[name] as Tab).tabBarAccessibilityLabel);
    render(TabBar, 'ios', 'en');
    expect(named()).toEqual(['Today, tab, 1 of 5', 'Month, tab, 2 of 5', 'Stats, tab, 4 of 5', 'Settings, tab, 5 of 5']);
    render(TabBar, 'ios', 'es');
    expect(named()).toEqual(['Hoy, pestaña, 1 de 5', 'Mes, pestaña, 2 de 5', 'Estadísticas, pestaña, 4 de 5', 'Ajustes, pestaña, 5 de 5']);
    // TalkBack reads the label and the tab's role, as it did.
    render(TabBar, 'android', 'en');
    expect(named()).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe('Month coming into view (TR-163)', () => {
  // docs/metrics.md counts "open_grid" each time Month is shown: it was defined, and nothing sent it.
  const events: [string, unknown][] = [];
  beforeAll(() => setAnalyticsSink({ track: (event, props) => { events.push([event, props]); } }));
  afterAll(() => setAnalyticsSink({ track: () => {} }));
  afterEach(() => {
    events.length = 0;
    appStore.setLastTab('index'); // each focus below saved its tab
  });

  for (const os of ['ios', 'android'] as const) {
    it(`sends "open_grid" once each time Month comes into view, with nothing in it, and for no other tab (${os})`, () => {
      render(TabBar, os, 'en');
      const shown = (name: string) => route.listeners?.({ route: { name } }).focus();
      for (const name of ['index', 'month', 'stats', 'month', 'settings']) shown(name);
      expect(events).toEqual([['open_grid', undefined], ['open_grid', undefined]]);
      expect(appStore.lastTab()).toBe('settings'); // the tab the app reopens on still follows each one shown (TR-146)
    });
  }
});

describe('Keyboard focus on a Month cell (TR-150)', () => {
  // The ring is drawn 2 inside the cell, since the next day is a point and a half away. On a done day it was the accent
  // over the solid hue, at 1.0 to 1.6:1, so a focused done day looked like every other one.
  afterEach(() => { focus.all = false; });
  /** The markup of one day of Month in the state `state`, in the theme `mode`. */
  const day = (state: CellState, mode: ThemeMode, th: Theme) =>
    render(() => createElement(Cell, { state, color: th.hues.sky, size: 9.5, accessibilityLabel: state, onPress: () => {} }), 'android', 'en', mode).html;
  for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
    it(`rings a done day in the ink drawn on its hue, and every other day in the accent (${mode})`, () => {
      focus.all = true;
      expect(day('done', mode, th)).toContain(`data-outline-color="${th.onAccent}"`);
      expect(day('done', mode, th)).not.toContain(`data-outline-color="${th.accent}"`);
      for (const state of ['min', 'skip', 'pending', 'missed', 'none'] as const) {
        expect(day(state, mode, th), state).toContain(`data-outline-color="${th.accent}"`);
      }
    });
  }
  it('draws no ring without keyboard focus', () => {
    expect(day('done', 'dark', dark)).not.toContain('data-outline-color');
  });
});

describe("Month's days without colour (TR-123, TR-49)", () => {
  // In grey, a skipped day read as a day to do, and a missed day as an off day. A skipped day now carries a dash, a
  // missed day a firmer outline, and an off day keeps a hairline well under it (cellLook, src/ui/tokens.ts).
  /** The markup of one day of Month in the state `state`, in the theme `mode`. */
  const day = (state: CellState, mode: ThemeMode, th: Theme) =>
    render(() => createElement(Cell, { state, color: th.hues.sky, size: 9.5, accessibilityLabel: state, onPress: () => {} }), 'ios', 'en', mode).html;
  /** The dash across a skipped day: a view of no other colour, inside the day. */
  const dash = (th: Theme) => `<div data-bg="${th.faint}"></div>`;
  for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
    it(`crosses a skipped day with a dash, and no other day (${mode})`, () => {
      expect(day('skip', mode, th)).toContain(`<div data-bg="${th.surface2}" data-border-color="transparent">${dash(th)}</div>`);
      for (const state of ['done', 'min', 'pending', 'future', 'missed', 'flex', 'flex-future', 'none'] as const) expect(day(state, mode, th), state).not.toContain(dash(th));
    });
    it(`outlines a missed day in its firmer line and an off day in the theme's line at 55 % (${mode})`, () => {
      expect(day('missed', mode, th)).toContain(`data-border-color="${th.missedLine}"`);
      expect(day('none', mode, th)).toContain(`data-border-color="${rgba(th.line, 0.55)}"`);
    });
  }
  it("draws the legend's skipped swatch with the dash too, in both themes", () => {
    const today = appStore.getState().today;
    appStore.upsertActivity({ ...newDraft('legend', today), name: 'Legend', reminder: null, freq: { type: 'daily' } });
    try {
      for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
        const { html } = render(Month, 'android', 'en', mode);
        const swatch = new RegExp(`<div data-bg="${th.surface2}" data-border-color="transparent">${dash(th)}</div><span[^>]*>${t('states.skip', undefined, 'en')}</span>`);
        expect(html, mode).toMatch(swatch);
      }
    } finally {
      appStore.deleteActivity('legend');
    }
  });
});

describe('Disabled controls (TR-150)', () => {
  // Every disabled control drops to Nocturne's 45 %, from the one definition in tokens.ts: a stepper at the end of its
  // range (it showed nothing) and a disabled button (Delete all data before the word is typed used its own 0.4).
  it('dims the − of a stepper at its minimum, and leaves the + as it is', () => {
    render(() => createElement(Stepper, { value: 1, min: 1, max: 30, onChange: () => {}, accessibilityLabel: 'Days' }), 'ios', 'en');
    const [minus, plus] = ['Days −', 'Days +'].map((label) => pressables.find((p) => p.label === label));
    expect(minus).toMatchObject({ disabled: true, style: { opacity: DISABLED_OPACITY } });
    expect(plus?.disabled).toBe(false);
    expect(plus?.style.opacity).toBeUndefined();
  });
  it('dims a disabled button, a danger one included', () => {
    render(() => createElement(Button, { label: 'Delete all data', tone: 'danger', disabled: true, onPress: () => {} }), 'android', 'en');
    expect(pressables.find((p) => p.label === 'Delete all data')).toMatchObject({ disabled: true, style: { opacity: DISABLED_OPACITY, borderColor: dark.danger } });
  });
  it("draws the editor's Delete as a danger ghost button, which asks before deleting", () => {
    appStore.upsertActivity({ ...newDraft('ink', appStore.getState().today), name: 'Ink' });
    route.params = { id: 'ink' };
    const { html } = render(Editor, 'ios', 'en');
    expect(html).toContain(`data-color="${dark.danger}">${t('editor.delete', undefined, 'en')}</span></button>`);
    press(t('editor.delete', undefined, 'en'));
    expect(alerts.at(-1)?.buttons).toEqual([t('editor.cancel', undefined, 'en'), t('editor.delete', undefined, 'en')]);
    appStore.deleteActivity('ink');
  });
});

describe('Rows the canvas gives no state, pressed or hovered (TR-150, TR-118)', () => {
  // Month's overall number, a Month row's header, a Stats row and a "Coming up" row on Today each take a tap, and showed
  // nothing while pressed. They take a secondary control's tint now, the theme's text at 14 % pressed and 7 % hovered,
  // mixed into a chosen Stats row's own ground; at rest they are as before.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00'));
    appStore.refreshToday();
    appStore.upsertActivity({ ...newDraft('walk', '2026-08-01'), name: 'Walk', reminder: null, freq: { type: 'daily' } });
    for (let day = 1; day <= 13; day++) appStore.setLog('walk', `2026-08-${String(day).padStart(2, '0')}`, 'done');
    // Due from tomorrow: Today lists it under "Coming up".
    appStore.upsertActivity({ ...newDraft('swim', '2026-08-28'), name: 'Swim', reminder: null, freq: { type: 'daily' } });
  });
  afterAll(() => {
    for (const id of ['walk', 'swim']) appStore.deleteActivity(id);
    vi.useRealTimers();
    appStore.refreshToday();
  });
  afterEach(() => {
    pointer.pressed = false;
    pointer.hovered = false;
  });
  /** The ground each row is drawn on in the theme `mode`: Month's number and Walk's header, Walk's Stats row, Swim's "Coming up" row. */
  function grounds(mode: ThemeMode) {
    const ground = (match: (label: string) => boolean) => pressables.find((p) => match(p.label))?.style.backgroundColor;
    render(Month, 'ios', 'en', mode);
    const month = ground((l) => l.startsWith(`${t('month.overall', undefined, 'en')}: `));
    const header = ground((l) => l.startsWith('Walk, ') && !l.includes(': '));
    render(Stats, 'ios', 'en', mode);
    const stats = ground((l) => l.startsWith('Walk'));
    render(Today, 'ios', 'en', mode);
    const comingUp = ground((l) => l.startsWith('Swim'));
    return { month, header, stats, comingUp };
  }
  for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
    it(`draws nothing at rest, the text at 14 % pressed and at 7 % hovered (${mode})`, () => {
      expect(grounds(mode)).toEqual({ month: undefined, header: undefined, stats: undefined, comingUp: undefined });
      pointer.pressed = true;
      const pressed = rgba(th.text, 0.14);
      expect(grounds(mode)).toEqual({ month: pressed, header: pressed, stats: pressed, comingUp: pressed });
      pointer.pressed = false;
      pointer.hovered = true;
      const hovered = rgba(th.text, 0.07);
      expect(grounds(mode)).toEqual({ month: hovered, header: hovered, stats: hovered, comingUp: hovered });
    });
    it(`mixes the tint into a chosen Stats row's ground, its hue at 8 % (${mode})`, () => {
      route.params = { activity: 'walk', at: '1' };
      const chosen = mix(th.bg, th.hues.sky, 0.08); // a new activity's colour
      expect(grounds(mode).stats).toBe(chosen);
      pointer.pressed = true;
      expect(grounds(mode).stats).toBe(mix(chosen, th.text, 0.14));
    });
  }
});

describe('Controls that showed nothing pressed or hovered (TR-150)', () => {
  // The editor's icons, colours and weekdays, a Today row's name and line, the close of Today's hint, Android's toggle
  // and the not-found screen's "Go to Today" changed nothing pressed, and a chosen chip, segment or pill neither. Each
  // takes the shared look that fits it now: a secondary control's tint on a tile or a row, the text at 14 % pressed and
  // 7 % hovered, mixed into a chosen one's own ground so it still reads as chosen; the accent text on a bare glyph; a
  // ghost button's tint on accent words. At rest they are drawn as before.
  afterEach(() => {
    pointer.pressed = false;
    pointer.hovered = false;
    focus.all = false;
  });
  /** `ground` with the theme's text mixed in, at 14 % pressed and 7 % hovered: what a press or a pointer draws over it. */
  const pressedOn = (th: Theme, ground: string) => mix(ground, th.text, 0.14);
  const hoveredOn = (th: Theme, ground: string) => mix(ground, th.text, 0.07);
  /** The style of the last control drawn labelled `label`. */
  const styleOf = (label: string) => [...pressables].reverse().find((p) => p.label === label)?.style;

  describe("the editor's icons, colours and weekdays", () => {
    // A new activity on Monday, Wednesday and Friday: its icon is the paint brush, its colour sky.
    const draw = (mode: ThemeMode) => {
      route.params = { preset: 'mwf' };
      render(Editor, 'android', 'en', mode);
      const at = (label: string) => {
        const s = styleOf(label);
        return { bg: s?.backgroundColor, line: s?.borderColor, width: s?.borderWidth };
      };
      return {
        icon: at(t('editor.chooseIcon', { name: t('icons.paint', undefined, 'en') }, 'en')),
        otherIcon: at(t('editor.chooseIcon', { name: t('icons.barbell', undefined, 'en') }, 'en')),
        colour: at(t('editor.chooseColor', { name: t('colors.sky', undefined, 'en') }, 'en')),
        otherColour: at(t('editor.chooseColor', { name: t('colors.amber', undefined, 'en') }, 'en')),
        monday: at('Monday'),
        tuesday: at('Tuesday'),
      };
    };
    for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
      it(`tint pressed and hovered, a chosen one's tint mixed into its ground, its line kept (${mode})`, () => {
        const chosenIcon = mix(th.bg, th.accent, 0.12); // the accent at 12 % on the form's ground, as before
        expect(draw(mode)).toEqual({
          icon: { bg: chosenIcon, line: th.accent, width: 1.5 },
          otherIcon: { bg: 'transparent', line: th.line, width: 1 },
          colour: { bg: undefined, line: th.hues.sky, width: 1.5 },
          otherColour: { bg: undefined, line: 'transparent', width: 1.5 },
          monday: { bg: th.accent, line: th.accent, width: 1.5 },
          tuesday: { bg: th.surface, line: th.line, width: 1.5 },
        });
        pointer.pressed = true;
        expect(draw(mode)).toEqual({
          icon: { bg: pressedOn(th, chosenIcon), line: th.accent, width: 1.5 },
          otherIcon: { bg: rgba(th.text, 0.14), line: th.line, width: 1 },
          colour: { bg: rgba(th.text, 0.14), line: th.hues.sky, width: 1.5 },
          otherColour: { bg: rgba(th.text, 0.14), line: 'transparent', width: 1.5 },
          monday: { bg: pressedOn(th, th.accent), line: th.accent, width: 1.5 },
          tuesday: { bg: pressedOn(th, th.surface), line: th.line, width: 1.5 },
        });
        pointer.pressed = false;
        pointer.hovered = true;
        expect(draw(mode)).toMatchObject({
          icon: { bg: hoveredOn(th, chosenIcon) },
          otherIcon: { bg: rgba(th.text, 0.07) },
          colour: { bg: rgba(th.text, 0.07) },
          monday: { bg: hoveredOn(th, th.accent) },
          tuesday: { bg: hoveredOn(th, th.surface) },
        });
      });
    }
  });

  describe('a Today row and its hint', () => {
    const today = () => appStore.getState().today;
    beforeAll(() => appStore.upsertActivity({ ...newDraft('walk', today()), name: 'Walk', reminder: null, freq: { type: 'daily' } }));
    afterEach(() => {
      appStore.setLog('walk', today(), null);
      route.params = {};
    });
    afterAll(() => appStore.deleteActivity('walk'));
    /** Walk's row on Today in the theme `mode`: its ground and its line. */
    const row = (mode: ThemeMode) => {
      const m = render(Today, 'ios', 'en', mode).html.match(/<div data-bg="([^"]+)" data-border-color="([^"]+)"><button aria-label="Walk: /);
      if (!m) throw new Error("No row for Walk on Today");
      return { ground: m[1], line: m[2] };
    };
    for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
      it(`tints the whole row while its name and line are pressed or hovered, mixed into its ground in each state (${mode})`, () => {
        const hue = th.hues.sky;
        const states: [string, () => void, { ground: string; line: string }][] = [
          ['pending', () => {}, { ground: th.bg, line: th.surface2 }],
          ['done', () => appStore.setLog('walk', today(), 'done'), { ground: mix(th.bg, hue, 0.06), line: rgba(hue, 0.4) }],
          ['skipped', () => appStore.setLog('walk', today(), 'skip'), { ground: mix(th.surface2, th.bg, 0.55), line: th.surface2 }],
          // Pointed out by a tapped reminder (TR-152): its colour on the line, 12 % of it on the ground.
          ['pointed out', () => { route.params = { focus: 'walk' }; }, { ground: mix(th.bg, hue, 0.12), line: hue }],
        ];
        for (const [name, set, rest] of states) {
          set();
          pointer.pressed = false;
          pointer.hovered = false;
          expect(row(mode), name).toEqual(rest);
          pointer.pressed = true;
          expect(row(mode), name).toEqual({ ground: pressedOn(th, rest.ground), line: rest.line });
          pointer.pressed = false;
          pointer.hovered = true;
          expect(row(mode), name).toEqual({ ground: hoveredOn(th, rest.ground), line: rest.line });
          appStore.setLog('walk', today(), null);
          route.params = {};
        }
      });
      it(`turns the close of the hint the accent text, pressed or hovered (${mode})`, () => {
        const close = () => {
          glyphs.drawn = [];
          render(Today, 'android', 'en', mode);
          const drawn = glyphs.drawn.filter((g) => g.name === 'close');
          expect(drawn).toHaveLength(1); // the hint is up
          return drawn[0].color;
        };
        expect(close()).toBe(th.faint);
        pointer.pressed = true;
        expect(close()).toBe(th.accentText);
        pointer.pressed = false;
        pointer.hovered = true;
        expect(close()).toBe(th.accentText);
      });
    }
  });

  for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
    it(`tints Android's toggle's track, off and on, and leaves its knob (${mode})`, () => {
      const knob = mode === 'dark' ? neutral[100] : light.text;
      const toggle = (value: boolean) => {
        const m = render(() => createElement(Toggle, { value, onValueChange: () => {}, accessibilityLabel: 'Reminder' }), 'android', 'en', mode).html.match(
          /role="switch" aria-checked="(?:true|false)"[^>]*><div data-bg="([^"]+)"><div data-bg="([^"]+)">/,
        );
        if (!m) throw new Error('No toggle');
        return { track: m[1], knob: m[2] };
      };
      expect([toggle(false), toggle(true)]).toEqual([{ track: th.line, knob }, { track: accentRamp[600], knob }]);
      pointer.pressed = true;
      expect([toggle(false), toggle(true)]).toEqual([{ track: pressedOn(th, th.line), knob }, { track: pressedOn(th, accentRamp[600]), knob }]);
      pointer.pressed = false;
      pointer.hovered = true;
      expect([toggle(false), toggle(true)]).toEqual([{ track: hoveredOn(th, th.line), knob }, { track: hoveredOn(th, accentRamp[600]), knob }]);
    });
    it(`mixes the tint into a chosen chip's, segment's and pill's accent tint, and leaves the others' as they were (${mode})`, () => {
      const draw = () => {
        render(() => createElement(Fragment, null, createElement(Chip, { label: 'Daily', on: true, onPress: () => {} }), createElement(Chip, { label: 'Weekends', onPress: () => {} })), 'android', 'en', mode);
        const chips = [styleOf('Daily')?.backgroundColor, styleOf('Weekends')?.backgroundColor];
        render(() => createElement(Seg<'check' | 'minutes'>, { options: [{ value: 'check', label: 'Check' }, { value: 'minutes', label: 'Minutes' }], value: 'check', onChange: () => {} }), 'android', 'en', mode);
        const segments = [styleOf('Check')?.backgroundColor, styleOf('Minutes')?.backgroundColor];
        render(Settings, 'android', 'en', mode); // English is the language chosen
        const pills = [styleOf('EN')?.backgroundColor, styleOf('ES')?.backgroundColor];
        return { chips, segments, pills };
      };
      expect(draw()).toEqual({ chips: [th.accentTint, 'transparent'], segments: [th.accentTint, undefined], pills: [th.accentTint, undefined] });
      pointer.pressed = true;
      const chosen = pressedOn(th, th.accentTint);
      const other = rgba(th.text, 0.14);
      expect(draw()).toEqual({ chips: [chosen, other], segments: [chosen, other], pills: [chosen, other] });
      pointer.pressed = false;
      pointer.hovered = true;
      expect(draw()).toMatchObject({ chips: [hoveredOn(th, th.accentTint), rgba(th.text, 0.07)] });
    });
    it(`gives the not-found screen's "Go to Today" a ghost button's tint pressed or hovered, and the ring for keyboard focus (${mode})`, () => {
      const link = () => {
        render(NotFound, 'android', 'en', mode);
        return styleOf(t('notFound.goToday', undefined, 'en'));
      };
      expect(link()?.backgroundColor).toBeUndefined();
      expect(link()).not.toHaveProperty('outlineColor');
      expect(render(NotFound, 'ios', 'en', mode).html).toContain(`data-color="${th.accentText}">${t('notFound.goToday', undefined, 'en')}</span>`); // as before
      pointer.pressed = true;
      expect(link()?.backgroundColor).toBe(rgba(th.accent, 0.18));
      pointer.pressed = false;
      pointer.hovered = true;
      expect(link()?.backgroundColor).toBe(rgba(th.accent, 0.1));
      pointer.hovered = false;
      focus.all = true;
      expect(link()).toMatchObject({ outlineWidth: 2, outlineColor: th.accent, outlineOffset: 2 });
    });
  }
});

describe('A text field being typed in (TR-150)', () => {
  // A field that held focus drew only its accent border. It draws Nocturne's 2-point accent ring round it too, on every
  // field of the app, whether a tap or a keyboard gave it focus; a control's ring stays the keyboard's.
  afterEach(() => {
    focus.all = false;
    pointer.pressed = false;
  });
  /** The opening tag of every text field the markup draws. */
  const fields = (html: string) => html.match(/<input [^>]*>/g) ?? [];
  /** Whether a field's tag draws it as one being typed in: the accent ring round its accent border. */
  const typedIn = (tag: string, th: Theme) => tag.includes(`data-outline-color="${th.accent}"`) && tag.includes(`data-border-color="${th.accent}"`);

  for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
    it(`rings each of the editor's fields while it is typed in, and none at rest (${mode})`, () => {
      // An amount in a cycle shows every field: the name, the unit, the minimum, a new step, the start and the end.
      appStore.upsertActivity({ ...newDraft('lift', appStore.getState().today), name: 'Lift', record: 'amount', unit: 'kg', reminder: null, freq: { type: 'cycle', steps: [{ label: 'A' }] } });
      route.params = { id: 'lift' };
      try {
        const rest = fields(render(Editor, 'android', 'en', mode).html);
        expect(rest).toHaveLength(6);
        for (const tag of rest) {
          expect(tag).toContain(`data-border-color="${th.line}"`);
          // The ring is there from the start, unseen, and no tint of React Native's hides it once it is the accent (TR-173).
          expect(tag).toContain('data-outline-color="transparent"');
          expect(tag).toContain('data-untinted="true"');
        }
        focus.all = true;
        const typed = fields(render(Editor, 'android', 'en', mode).html);
        expect(typed).toHaveLength(6);
        for (const tag of typed) expect(typedIn(tag, th), tag).toBe(true);
      } finally {
        appStore.deleteActivity('lift');
      }
    });
  }
  it('rings the fields of the sheets too: the value, a day\'s note and the words for "Other"', () => {
    const today = appStore.getState().today;
    const run = { ...newDraft('run', today), name: 'Run', record: 'amount' as const, unit: 'km', reminder: null };
    appStore.upsertActivity(run);
    appStore.setLog('run', today, 'done', { value: 5 });
    try {
      focus.all = true;
      const sheet = (mode: 'full' | 'skip') => fields(render(() => createElement(LogSheet, { activity: run, date: today, mode, visible: true, onClose: () => {} }), 'ios', 'en').html);
      const day = sheet('full');
      expect(day).toHaveLength(2); // the value and the note
      appStore.setLog('run', today, 'skip', { reason: 'other' });
      const other = sheet('skip');
      expect(other).toHaveLength(1);
      for (const tag of [...day, ...other]) expect(typedIn(tag, dark), tag).toBe(true);
    } finally {
      appStore.deleteActivity('run');
    }
  });
  it("draws Android's time field, a button that looks like a field, in the accent border pressed, and rings it for keyboard focus only", async () => {
    const { TimeField } = await vi.importActual<typeof import('../ui/TimeField')>('../ui/TimeField');
    const field = () => {
      render(() => createElement(TimeField, { value: '08:00', onChange: () => {}, accessibilityLabel: 'Time' }), 'android', 'en');
      return pressables.find((p) => p.label === 'Time, 08:00')?.style;
    };
    expect(field()).toMatchObject({ borderColor: dark.line });
    expect(field()).not.toHaveProperty('outlineColor');
    pointer.pressed = true;
    expect(field()).toMatchObject({ borderColor: dark.accent });
    expect(field()).not.toHaveProperty('outlineColor');
    pointer.pressed = false;
    focus.all = true;
    expect(field()).toMatchObject({ borderColor: dark.accent, outlineColor: dark.accent, outlineWidth: 2, outlineOffset: 2 });
  });
});

describe('Icon buttons (TR-148)', () => {
  // The round buttons were drawn by hand on each screen. They are Button's icon variant now: the canvas's sizes, the
  // line colour at rest, and taps over the 44 points of the touch target.
  const button = (label: string) => pressables.find((p) => p.label === label);
  const arrows = [t('month.prev', undefined, 'en'), t('month.next', undefined, 'en')];
  it("draws Month's arrows at the canvas's 34 points, which stop halfway to each other", () => {
    render(Month, 'ios', 'en');
    for (const label of arrows) expect(button(label), label).toMatchObject({ style: { width: 34, height: 34, borderColor: dark.line } });
    // 5.6 apart: 5 on each side ran "Next month" over the gap and took the taps nearer "Previous month".
    const [prev, next] = arrows.map((label) => button(label));
    expect(prev?.hitSlop).toEqual({ top: 5, bottom: 5, left: 5, right: 2.8 });
    expect(next?.hitSlop).toEqual({ top: 5, bottom: 5, left: 2.8, right: 5 });
  });
  it("draws Stats' arrows at 26 points", () => {
    render(Stats, 'android', 'en', 'light');
    for (const label of arrows) expect(button(label), label).toMatchObject({ hitSlop: 9, style: { width: 26, height: 26, borderColor: light.line } });
  });
  it("draws the editor's back at 32 points and its preview's arrows at 26, which stop halfway to each other", () => {
    render(Editor, 'ios', 'en');
    expect(button(t('editor.cancel', undefined, 'en'))).toMatchObject({ hitSlop: 6, style: { width: 32, height: 32, borderColor: dark.line } });
    // 8.4 apart: 9 on each side ran "Next month" over the gap and the edge of "Previous month".
    const [prev, next] = arrows.map((label) => button(label));
    expect(prev).toMatchObject({ hitSlop: { top: 9, bottom: 9, left: 9, right: 4.2 }, style: { width: 26, height: 26 } });
    expect(next).toMatchObject({ hitSlop: { top: 9, bottom: 9, left: 4.2, right: 9 }, style: { width: 26, height: 26 } });
  });
});

describe('Unarchive in Settings with 5 active activities', () => {
  const ids = ['b1', 'b2', 'b3', 'b4', 'b5'];
  beforeAll(() => {
    const today = appStore.getState().today;
    for (const id of ids) appStore.upsertActivity({ ...newDraft(id, today), name: id });
    appStore.upsertActivity({ ...newDraft('old', today), name: 'Old', archived: true });
  });
  afterAll(() => { for (const id of [...ids, 'old']) appStore.deleteActivity(id); });
  const stillArchived = () => appStore.getState().activities.find((a) => a.id === 'old')?.archived;
  it('takes taps over the 44 points of its row, and never over the next one (TR-75)', () => {
    render(Settings, 'ios', 'en');
    const unarchive = pressables.find((p) => p.label === t('settings.unarchive', undefined, 'en'));
    expect(unarchive?.style).toMatchObject({ minHeight: 44, marginVertical: -space[3] });
    expect(unarchive?.hitSlop).toEqual({ left: 8, right: 8 }); // nothing above or below, where the other rows are
  });

  for (const lang of LANGS) {
    it(`on iOS shows the neutral limit message and keeps it archived (${lang})`, () => {
      render(Settings, 'ios', lang);
      press(t('settings.unarchive', undefined, lang));
      expect(alerts).toHaveLength(1);
      expect(alerts[0].title).toBe(t('settings.activeLimitTitle', { limit: 5 }, lang));
      expect(alerts[0].buttons).toEqual([t('editor.cancel', undefined, lang), t('settings.activeLimitSee', undefined, lang)]);
      expect(stillArchived()).toBe(true);
    });
  }
  it('on Android shows the free-plan alert and keeps it archived', () => {
    render(Settings, 'android', 'en');
    press(t('settings.unarchive', undefined, 'en'));
    expect(alerts[0].title).toBe(t('settings.freeLimitTitle', { limit: 5 }, 'en'));
    expect(stillArchived()).toBe(true);
  });
  it('brings it back with no alert once another one is archived', () => {
    appStore.setArchived('b5', true);
    render(Settings, 'ios', 'en');
    press(t('settings.unarchive', undefined, 'en')); // the last archived row is "Old" (rows keep the activities' order)
    expect(alerts).toEqual([]);
    expect(stillArchived()).toBe(false);
    appStore.setArchived('old', true);
    appStore.setArchived('b5', false);
  });
});

describe('Editor keyboard', () => {
  /** The opening tag of the date field with this placeholder. */
  const dateField = (html: string, placeholder: string) => html.match(new RegExp(`<input[^>]*data-placeholder="${placeholder}"[^>]*>`))?.[0] ?? '';

  it('on iOS lowers the keyboard when the form is dragged', () => {
    expect(render(Editor, 'ios', 'en').html).toContain('data-keyboard-dismiss-mode="interactive"');
  });
  it('on iOS types the start and end dates on the number keyboard, with no autocorrect', () => {
    const { html } = render(Editor, 'ios', 'en');
    for (const placeholder of ['2026-08-27', '—']) {
      expect(dateField(html, placeholder)).toContain('data-keyboard-type="numbers-and-punctuation"');
      expect(dateField(html, placeholder)).toContain('data-auto-correct="false"');
    }
  });
  it("on Android keeps the date fields' keyboard and the form's drag that are live on Google Play", () => {
    const { html } = render(Editor, 'android', 'en');
    expect(html).not.toContain('data-keyboard-dismiss-mode');
    for (const placeholder of ['2026-08-27', '—']) {
      expect(dateField(html, placeholder)).not.toBe('');
      expect(dateField(html, placeholder)).not.toContain('data-keyboard-type');
    }
  });
  it('on Android ends the form where the keyboard starts, since the app is drawn edge to edge (TR-142)', () => {
    // SafeAreaView, the head, then the form's frame around the scroll view.
    expect(render(Editor, 'android', 'en').html).toMatch(/<div data-behavior="height"[^>]*><div data-keyboard-should-persist-taps="handled"/);
  });
  it('on iOS keeps the plain frame, since the page sheet would throw off its measure', () => {
    expect(render(Editor, 'ios', 'en').html).not.toContain('data-behavior');
  });
});

describe('A skipped row on Today', () => {
  // The "SKIP" swipe label sits behind each row. Fading the whole row let it show through.
  beforeAll(() => {
    const today = appStore.getState().today;
    appStore.upsertActivity({ ...newDraft('walk', today), name: 'Walk', freq: { type: 'daily' } });
    appStore.setLog('walk', today, 'skip');
  });
  afterAll(() => appStore.deleteActivity('walk'));

  it('keeps an opaque, faded ground and fades only what is on it', () => {
    const { html } = render(Today, 'ios', 'en');
    const label = html.indexOf('>SKIP</span>');
    expect(label).toBeGreaterThan(-1);
    // After the label: the swipe's Animated.View, then the row itself.
    const row = html.slice(label).match(/<div[^>]*><div([^>]*)>/)?.[1] ?? '';
    expect(row).toContain(`data-bg="${mix(dark.surface2, dark.bg, 0.55)}"`);
    expect(row).not.toContain('data-opacity');
    expect(html).toMatch(/<button aria-label="Walk: skipped, tap to undo"[^>]*data-opacity="0.55"/);
  });
  it('says when the next one is due (TR-128)', () => {
    expect(render(Today, 'ios', 'en').text).toContain('Walk skipped the next one is tomorrow · tap the circle to undo');
    expect(render(Today, 'android', 'es').text).toContain('Walk omitida el siguiente es mañana · toca el círculo para deshacer');
  });
  it('lets that line wrap as far as the text size needs, so how to undo is never cut off (TR-128, TR-75)', () => {
    // At 130 % on a 360-point phone the "times a week" line takes three lines, and a cap of two cut off "undo".
    // A row that is not skipped keeps its two lines.
    const today = appStore.getState().today;
    appStore.upsertActivity({ ...newDraft('yoga', today), name: 'Yoga', freq: { type: 'daily' } });
    try {
      for (const lang of LANGS) {
        const { html } = render(Today, 'android', lang);
        const skipped = `${t('today.skippedNext', { when: formatRelativeDay(addDays(today, 1), today, lang) }, lang)} · ${t('today.skippedUndo', undefined, lang)}`;
        expect(html).toContain(`<span data-color="${dark.subtle}">${skipped}</span>`);
        expect(html).toContain(`<span data-number-of-lines="2" data-color="${dark.subtle}">${freqLabel({ type: 'daily' }, lang)}</span>`);
      }
    } finally {
      appStore.deleteActivity('yoga'); // a failure here would leave a second row on Today for the tests after it
    }
  });
});

describe('A skipped cycle that waits until you do it', () => {
  // The skip uses up today's step, and the rest step after it passes on its own: the next one is in two days.
  beforeAll(() => {
    const today = appStore.getState().today;
    appStore.upsertActivity({ ...newDraft('lift', today), name: 'Lift', freq: { type: 'cycle', anchor: 'relative', steps: [{ label: 'Legs' }, { label: 'Rest', rest: true }, { label: 'Push' }] } });
    appStore.setLog('lift', today, 'skip');
  });
  afterAll(() => appStore.deleteActivity('lift'));

  it('names the day after the rest step', () => {
    const today = appStore.getState().today;
    expect(render(Today, 'ios', 'en').text).toContain(`Lift skipped the next one is ${formatRelativeDay(addDays(today, 2), today, 'en')} · tap the circle to undo`);
  });
});

describe('A skipped activity that ends today', () => {
  beforeAll(() => {
    const today = appStore.getState().today;
    appStore.upsertActivity({ ...newDraft('last', today), name: 'Last', end: today, freq: { type: 'daily' } });
    appStore.setLog('last', today, 'skip');
  });
  afterAll(() => appStore.deleteActivity('last'));

  it('only says how to undo, since nothing comes next', () => {
    expect(render(Today, 'ios', 'en').text).toContain('Last skipped tap the circle to undo');
    expect(render(Today, 'ios', 'es').text).toContain('Last omitida toca el círculo para deshacer');
  });
  it('reads only its name on the row to a screen reader: the check before it says it is skipped and how to undo (TR-75)', () => {
    for (const lang of LANGS) {
      render(Today, 'ios', lang);
      expect(pressables.filter((p) => p.hint === t('today.menuHint', undefined, lang)).map((p) => p.label), lang).toEqual(['Last']);
    }
  });
});

describe('A skipped "times a week" activity', () => {
  // It has no set day while its week has room, so the user picks it. The week runs Monday to Sunday.
  const on = (date: string) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${date}T12:00:00`));
    appStore.refreshToday();
    appStore.upsertActivity({ ...newDraft('books', date), name: 'Books', freq: { type: 'perWeek', times: 3 } });
    appStore.setLog('books', date, 'skip');
  };
  afterEach(() => {
    appStore.setLog('books', appStore.getState().today, null);
    appStore.deleteActivity('books');
    vi.useRealTimers();
    appStore.refreshToday();
  });

  it('leaves the next one to the user while the week has room', () => {
    on('2026-11-18'); // a Wednesday
    expect(render(Today, 'ios', 'en').text).toContain('Books skipped the next one is whenever you choose this week · tap the circle to undo');
    expect(render(Today, 'android', 'es').text).toContain('Books omitida el siguiente, cuando tú elijas esta semana · toca el círculo para deshacer');
  });
  it('names tomorrow on a Sunday, when a new week starts', () => {
    on('2026-11-22'); // a Sunday
    expect(render(Today, 'ios', 'en').text).toContain('Books skipped the next one is tomorrow · tap the circle to undo');
  });
  it('reads that the next one is up to the user on the row to a screen reader, without how to undo (TR-75)', () => {
    on('2026-11-18'); // a Wednesday
    for (const [lang, label] of [['en', 'Books, the next one is whenever you choose this week'], ['es', 'Books, el siguiente, cuando tú elijas esta semana']] as const) {
      render(Today, 'android', lang);
      expect(pressables.filter((p) => p.hint === t('today.menuHint', undefined, lang)).map((p) => p.label)).toEqual([label]);
    }
  });
});

describe('A Today row for a screen reader (TR-75)', () => {
  // VoiceOver and TalkBack read the row's name as "More options for Walk" and skipped the line under it. The row now
  // reads the name and that line, each " · " a pause; "More options" is its hint. The state's chip is left out: the
  // check, read just before the row, says it, and read on the row too the state came twice.
  const today = () => appStore.getState().today;
  /** The row's own control (not the check): the one whose hint is "More options". */
  const row = (lang: Lang) => {
    const rows = pressables.filter((p) => p.hint === t('today.menuHint', undefined, lang));
    expect(rows).toHaveLength(1);
    return rows[0];
  };
  /** The check's label, read just before the row's. */
  const check = () => pressables.find((p) => p.actions.some((a) => a.name === 'minimum'))?.label;
  /**
   * Where a screen reader stops on a screen, in order, read from its markup as React Native exposes it: a control (a
   * button, a field) is one stop, read by its label or its text, and a text outside a control is one of its own; a view
   * is no stop, but what it holds is read, unless it hides itself from the screen reader of `os`
   * (accessibilityElementsHidden on iOS, importantForAccessibility "no-hide-descendants" on Android), as a text can.
   */
  const stops = (html: string, os: 'ios' | 'android'): string[] => {
    const hides = os === 'ios' ? 'data-elements-hidden="true"' : 'data-important-for-accessibility="no-hide-descendants"';
    const decode = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const read: string[] = [];
    const open: { hidden: boolean; stop?: { label?: string; text: string } }[] = [];
    const end = (e: (typeof open)[number]) => {
      const words = e.stop && !e.hidden && !open.some((o) => o.hidden) ? (e.stop.label ?? e.stop.text).trim() : '';
      if (words) read.push(decode(words));
    };
    for (const [, close, name, attrs, self, text] of html.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>|([^<]+)/g)) {
      if (text !== undefined) {
        const stop = open.find((e) => e.stop)?.stop;
        if (stop && !open.some((e) => e.hidden)) stop.text += text;
      } else if (close) {
        const e = open.pop();
        if (e) end(e);
      } else {
        const control = !open.some((e) => e.stop) && ['button', 'input', 'span'].includes(name);
        const e = { hidden: attrs.includes(hides), stop: control ? { label: /aria-label="([^"]*)"/.exec(attrs)?.[1], text: '' } : undefined };
        if (self) end(e);
        else open.push(e);
      }
    }
    return read;
  };
  beforeAll(() => appStore.upsertActivity({ ...newDraft('walk', today()), name: 'Walk', minimal: 'Walk 10 min' })); // every other day, from today
  afterEach(() => appStore.setLog('walk', today(), null));
  afterAll(() => appStore.deleteActivity('walk'));

  for (const os of ['ios', 'android'] as const) {
    it(`reads a pending row's name, frequency and minimum, with "More options" as its hint (${os})`, () => {
      render(Today, os, 'en');
      expect(row('en')).toMatchObject({ label: 'Walk, Every other day, min: Walk 10 min', hint: 'More options' });
      render(Today, os, 'es');
      expect(row('es')).toMatchObject({ label: 'Walk, Día por medio, mín: Walk 10 min', hint: 'Más opciones' });
    });
    it(`reads a row logged at the minimum or done without its state, which the check says, and no minimum left to do (${os})`, () => {
      appStore.setLog('walk', today(), 'min');
      render(Today, os, 'en');
      expect([check(), row('en').label]).toEqual(['Walk: minimum, tap to mark as done', 'Walk, Every other day']);
      render(Today, os, 'es');
      expect([check(), row('es').label]).toEqual(['Walk: mínima, toca para marcar como hecha', 'Walk, Día por medio']);
      appStore.setLog('walk', today(), 'done');
      render(Today, os, 'en');
      expect([check(), row('en').label]).toEqual(['Walk: done, tap to undo', 'Walk, Every other day']);
      render(Today, os, 'es');
      expect([check(), row('es').label]).toEqual(['Walk: hecha, toca para deshacer', 'Walk, Día por medio']);
    });
    it(`reads when a skipped row's next one is due, without "skipped" or how to undo, which the check says (${os})`, () => {
      // The line under the row ends "· tap the circle to undo". Read on the row, it came after the check had said how to
      // undo ("Walk: skipped, tap to undo"), and it asked a screen-reader user to tap a circle. The line on screen keeps it.
      appStore.setLog('walk', today(), 'skip');
      for (const lang of LANGS) {
        const { text } = render(Today, os, lang);
        const [next, undo] = [t('today.skippedNext', { when: formatRelativeDay(addDays(today(), 2), today(), lang) }, lang), t('today.skippedUndo', undefined, lang)];
        expect(check()).toBe(t('today.undoSkip', { name: 'Walk' }, lang));
        expect(row(lang).label).toBe(`Walk, ${next}`);
        expect(row(lang).label).not.toContain(undo);
        expect(row(lang).label).not.toContain('·');
        expect(row(lang).label).not.toContain(t('states.skip', undefined, lang));
        expect(text, 'the line on screen still says how to undo').toContain(`${next} · ${undo}`);
      }
    });
    it(`leaves the check its own label and actions, and the row its tap (${os})`, () => {
      render(Today, os, 'en');
      const check = pressables.find((p) => p.label === 'Walk: mark as done');
      expect(check?.actions.map((a) => a.name)).toEqual(['minimum', 'skip']);
      expect(row('en').onPress).toBeTypeOf('function');
    });
    it(`reads a row as its check and then the row, never the swipe's "SKIP" drawn under it (${os})`, () => {
      // The label is seen only as the row slides. Read, it was one more stop before every row's check, naming a gesture
      // a screen-reader user does not make, who skips with the check's Skip action or the row's menu.
      for (const state of [null, 'skip'] as const) {
        appStore.setLog('walk', today(), state);
        for (const lang of LANGS) {
          const { html } = render(Today, os, lang);
          const label = t('today.skip', undefined, lang).toUpperCase();
          expect(html, 'still drawn under the row').toContain(`>${label}</span>`);
          const read = stops(html, os);
          const at = read.indexOf(check() ?? '');
          expect(at, `${lang}, ${state}`).toBeGreaterThan(-1);
          expect(read.slice(at, at + 2)).toEqual([check(), row(lang).label]);
          expect(read, `${lang}, ${state}`).not.toContain(label);
        }
      }
    });
  }
});

describe("Today's check", () => {
  // TR-40: the label says what a tap does in each state, and logging done or the minimum pops the circle
  // (the canvas's trPop) with a light haptic. Undoing is quiet. TR-130: the touch target is 48 points.
  const today = () => appStore.getState().today;
  const stateOf = () => logLookup(appStore.getState().logs)('tea', today());
  beforeAll(() => appStore.upsertActivity({ ...newDraft('tea', today()), name: 'Tea', freq: { type: 'daily' } }));
  afterEach(() => {
    appStore.setLog('tea', today(), null);
    vi.restoreAllMocks();
  });
  afterAll(() => appStore.deleteActivity('tea'));

  it('says what a tap does in each state', () => {
    expect(render(Today, 'ios', 'en').html).toContain('aria-label="Tea: mark as done"');
    appStore.setLog('tea', today(), 'min');
    expect(render(Today, 'ios', 'en').html).toContain('aria-label="Tea: minimum, tap to mark as done"');
    expect(render(Today, 'android', 'es').html).toContain('aria-label="Tea: mínima, toca para marcar como hecha"');
    appStore.setLog('tea', today(), 'done');
    expect(render(Today, 'ios', 'es').html).toContain('aria-label="Tea: hecha, toca para deshacer"');
    appStore.setLog('tea', today(), 'skip');
    expect(render(Today, 'android', 'es').html).toContain('aria-label="Tea: omitida, toca para deshacer"');
  });
  for (const os of ['ios', 'android'] as const) {
    it(`pops with a light haptic when a tap marks it done (${os})`, () => {
      const sequence = vi.spyOn(reactNativeStub.Animated, 'sequence');
      render(Today, os, 'en');
      press('Tea: mark as done');
      expect(stateOf()).toBe('done');
      expect(haptics.played).toEqual([FEEL.done[os]]);
      expect(sequence).toHaveBeenCalledTimes(1);
    });
  }
  it('pops with a light haptic when a long-press logs the minimum', () => {
    const sequence = vi.spyOn(reactNativeStub.Animated, 'sequence');
    render(Today, 'ios', 'en');
    longPress('Tea: mark as done');
    expect(stateOf()).toBe('min');
    expect(haptics.played).toEqual([FEEL.done.ios]);
    expect(sequence).toHaveBeenCalledTimes(1);
  });
  it("takes taps over 48 points and still takes the circle's 40 in the row (TR-130)", () => {
    render(Today, 'android', 'en');
    const check = pressables.find((p) => p.label === 'Tea: mark as done');
    expect(check?.style).toMatchObject({ width: 48, height: 48, margin: -4 });
  });
  it('stays still when a tap undoes', () => {
    const sequence = vi.spyOn(reactNativeStub.Animated, 'sequence');
    appStore.setLog('tea', today(), 'done');
    render(Today, 'ios', 'en');
    press('Tea: done, tap to undo');
    expect(stateOf()).toBeNull();
    expect(haptics.played).toEqual([]);
    expect(sequence).not.toHaveBeenCalled();
  });
});

describe("Today's check and a Month day pressed under Reduce Motion (TR-150, TR-75)", () => {
  // Both showed a press only by shrinking (pressScale), which Reduce Motion turns off, so under it a press showed nothing.
  // Under Reduce Motion they take a secondary control's pressed tint now: the check's circle, the theme's text at 14 %
  // (mixed into the hue of a done check), and a layer of it over a day's fill. Without Reduce Motion nothing changes.
  const today = () => appStore.getState().today;
  beforeAll(() => appStore.upsertActivity({ ...newDraft('tea', today()), name: 'Tea', color: 'sky', freq: { type: 'daily' } }));
  afterEach(() => {
    motion.reduce = false;
    pointer.pressed = false;
    appStore.setLog('tea', today(), null);
  });
  afterAll(() => appStore.deleteActivity('tea'));
  /** What a tap on Tea's check does in each state: its label (TR-40). */
  const CHECK = { none: 'today.markDone', min: 'today.minToDone', done: 'today.undo', skip: 'today.undoSkip' } as const;
  /** The ground of the circle of Tea's check on Today, logged `state`, in the theme `mode`. */
  const circle = (state: keyof typeof CHECK, mode: ThemeMode) => {
    appStore.setLog('tea', today(), state === 'none' ? null : state);
    const { html } = render(Today, 'ios', 'en', mode);
    const label = t(CHECK[state], { name: 'Tea' }, 'en');
    return html.match(new RegExp(`<button aria-label="${label}"[^>]*><div data-bg="([^"]*)"`))?.[1];
  };
  /** The markup of one day of Month in the state `state`, in the theme `mode`. */
  const day = (state: CellState, mode: ThemeMode, th: Theme, disabled = false) =>
    render(() => createElement(Cell, { state, color: th.hues.sky, size: 9.5, accessibilityLabel: state, onPress: () => {}, disabled }), 'ios', 'en', mode).html;
  const DAYS = ['done', 'min', 'skip', 'pending', 'future', 'missed', 'flex', 'flex-future', 'none'] as const;

  for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
    const tint = rgba(th.text, 0.14);
    it(`tints the check's circle while pressed, in every state, a done check's hue mixed (${mode})`, () => {
      motion.reduce = true;
      pointer.pressed = true;
      expect({ none: circle('none', mode), min: circle('min', mode), skip: circle('skip', mode), done: circle('done', mode) }).toEqual({ none: tint, min: tint, skip: tint, done: mix(th.hues.sky, th.text, 0.14) });
      pointer.pressed = false; // at rest, as before
      expect({ none: circle('none', mode), done: circle('done', mode) }).toEqual({ none: 'transparent', done: th.hues.sky });
    });
    it(`lays the tint over a pressed day, on every kind of day, and not on a disabled one (${mode})`, () => {
      motion.reduce = true;
      pointer.pressed = true;
      for (const state of DAYS) expect(day(state, mode, th), state).toContain(`<div data-bg="${tint}"></div>`);
      expect(day('done', mode, th, true)).not.toContain(tint);
      pointer.pressed = false;
      for (const state of DAYS) expect(day(state, mode, th), state).not.toContain(tint);
    });
    it(`changes nothing without Reduce Motion, where the press shrinks them (${mode})`, () => {
      pointer.pressed = true;
      expect({ none: circle('none', mode), done: circle('done', mode) }).toEqual({ none: 'transparent', done: th.hues.sky });
      for (const state of DAYS) expect(day(state, mode, th), state).not.toContain(tint);
    });
  }
  it("tints Month's own days pressed under Reduce Motion", () => {
    motion.reduce = true;
    pointer.pressed = true;
    expect(render(Month, 'android', 'en').html).toContain(`<div data-bg="${rgba(dark.text, 0.14)}"></div>`);
    motion.reduce = false;
    expect(render(Month, 'android', 'en').html).not.toContain(`<div data-bg="${rgba(dark.text, 0.14)}"></div>`);
  });
});

describe('Today and Month past midnight with the app open (TR-160)', () => {
  // The store's day moved only when the app came back to the foreground: past midnight with the app on screen, Today
  // and Month kept the day before as today, and a tap at 00:05 logged it. The watch moves the day just after midnight,
  // and the screens, drawn again for the store's change, show the new one.
  const app = { addEventListener: () => ({ remove: () => {} }) };
  let stop = () => {};
  const stateOn = (date: string) => logLookup(appStore.getState().logs)('owl', date);
  const cell = (date: string, state: CellState) => t('month.cellLabel', { name: 'Owl', date: formatShortDate(date, 'en'), state: t(`states.${state}`, undefined, 'en') }, 'en');
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date(2026, 10, 27, 23, 59, 30)); // Friday 27 November, 30 seconds before midnight
    appStore.refreshToday();
    appStore.upsertActivity({ ...newDraft('owl', '2026-11-01'), name: 'Owl', reminder: null, freq: { type: 'daily' } });
    stop = watchMidnight(app);
  });
  afterEach(() => {
    stop();
    appStore.deleteActivity('owl');
    vi.useRealTimers();
    appStore.refreshToday();
  });

  for (const os of ['ios', 'android'] as const) {
    it(`shows the new day on Today and logs a tap on it, just after midnight (${os})`, () => {
      expect(render(Today, os, 'en').text).toContain(formatDayMonth('2026-11-27', 'en'));
      vi.advanceTimersByTime(30_000 + MIDNIGHT_MARGIN_MS);
      const { text } = render(Today, os, 'en');
      expect(text).toContain(formatDayMonth('2026-11-28', 'en'));
      expect(text).not.toContain(formatDayMonth('2026-11-27', 'en'));
      press('Owl: mark as done');
      expect(stateOn('2026-11-28')).toBe('done');
      expect(stateOn('2026-11-27')).toBeNull();
    });
  }
  it('marks the new day as today on Month, and takes a tap on it', () => {
    render(Month, 'ios', 'en');
    expect(pressables.map((p) => p.label)).toEqual(expect.arrayContaining([cell('2026-11-27', 'pending'), cell('2026-11-28', 'future')]));
    vi.advanceTimersByTime(30_000 + MIDNIGHT_MARGIN_MS);
    render(Month, 'ios', 'en');
    expect(pressables.map((p) => p.label)).toEqual(expect.arrayContaining([cell('2026-11-27', 'missed'), cell('2026-11-28', 'pending')]));
    press(cell('2026-11-28', 'pending'));
    expect(stateOn('2026-11-28')).toBe('done');
  });
});

describe('Today opened from a reminder (TR-152)', () => {
  // A tap on a reminder's body opens Today with `focus`: that row takes the canvas's chosen look in its own colour
  // (the whole colour on the border, 12 % of it on the ground) for 2.5 s. Two rows of the same colour, one pointed out.
  const today = () => appStore.getState().today;
  beforeAll(() => {
    appStore.upsertActivity({ ...newDraft('yoga', today()), name: 'Yoga', color: 'teal', freq: { type: 'daily' } });
    appStore.upsertActivity({ ...newDraft('swim', today()), name: 'Swim', color: 'teal', freq: { type: 'daily' } });
  });
  afterAll(() => {
    appStore.deleteActivity('yoga');
    appStore.deleteActivity('swim');
  });

  for (const mode of ['dark', 'light'] as const) {
    it(`rings the row of the reminder's activity, and no other (${mode})`, () => {
      const th = mode === 'dark' ? dark : light;
      const ring = `data-bg="${mix(th.bg, th.hues.teal, 0.12)}"`;
      expect(render(Today, 'ios', 'en', mode).html).not.toContain(ring);
      route.params = { focus: 'swim' };
      const { html } = render(Today, 'android', 'en', mode);
      expect(html.split(ring)).toHaveLength(2);
      expect(html.slice(html.indexOf(ring)).match(/aria-label="(\w+): mark as done"/)?.[1]).toBe('Swim');
      expect(html.split(`data-bg="${th.bg}"`).length).toBeGreaterThan(1); // Yoga's row keeps its ground
    });
  }
  it('rings nothing for an activity that is not due today', () => {
    route.params = { focus: 'later' };
    expect(render(Today, 'ios', 'en').html).not.toContain(`data-bg="${mix(dark.bg, activityColors.teal, 0.12)}"`);
  });
});

describe("An activity's colour in each theme (TR-147)", () => {
  // The canvas's hues read at 1.9 to 2.8:1 on the light ground. Each theme now carries its own.
  const today = () => appStore.getState().today;
  beforeAll(() => {
    appStore.upsertActivity({ ...newDraft('tea', today()), name: 'Tea', color: 'amber', freq: { type: 'daily' } });
    appStore.setLog('tea', today(), 'done');
  });
  afterAll(() => appStore.deleteActivity('tea'));
  for (const [mode, th, amber] of [['dark', dark, activityColors.amber], ['light', light, light.hues.amber]] as const) {
    it(`fills a done check and colours its tag in the ${mode} theme's amber`, () => {
      const { html } = render(Today, 'ios', 'en', mode);
      expect(html).toContain(`data-bg="${amber}"`);
      expect(html).toContain(`data-color="${amber}">${t('states.done', undefined, 'en')}</span>`);
      expect(th.hues.amber).toBe(amber);
    });
  }
});

describe('Today with nothing due', () => {
  // TR-154: with no activity, Today is a message on the ground, not a card that reads as a button which does
  // nothing (creating one is the + in the tab bar). TR-73: archived activities alone leave it empty too.
  const today = () => appStore.getState().today;

  for (const lang of LANGS) {
    it(`with no activities, reads as a message, not a card (${lang})`, () => {
      expect(appStore.getState().activities).toEqual([]);
      const { html, text } = render(Today, 'ios', lang);
      expect(text).toContain(t('today.emptyTitle', undefined, lang));
      expect(html).not.toContain(`data-bg="${dark.surface}"`);
    });
  }
  it('with only archived activities, is empty rather than a free day', () => {
    appStore.upsertActivity({ ...newDraft('gone', today()), name: 'Gone', archived: true, freq: { type: 'daily' } });
    const { html, text } = render(Today, 'android', 'en');
    expect(text).toContain(t('today.emptyTitle', undefined, 'en'));
    expect(text).not.toContain(t('today.freeDay', undefined, 'en').toUpperCase());
    expect(html).not.toContain(`data-bg="${dark.surface}"`);
    appStore.deleteActivity('gone');
  });
  it('with an active activity not due today, keeps the free-day card and what comes next', () => {
    // Every 2 days from yesterday: due yesterday and tomorrow.
    appStore.upsertActivity({ ...newDraft('later', addDays(today(), -1)), name: 'Later', freq: { type: 'everyN', n: 2, anchor: 'calendar' } });
    const { html, text } = render(Today, 'ios', 'en');
    expect(text).toContain(`${t('today.freeDay', undefined, 'en').toUpperCase()} ${t('today.freeDayBody', undefined, 'en')}`);
    expect(text).toContain(t('today.nextIs', { name: 'Later', when: t('dates.tomorrow', undefined, 'en') }, 'en'));
    expect(text).not.toContain(t('today.emptyTitle', undefined, 'en'));
    expect(html).toContain(`data-bg="${dark.surface}"`);
    appStore.deleteActivity('later');
  });
});

describe('The "How much?" sheet', () => {
  const sheet = (record: 'minutes' | 'amount', unit: string | null) =>
    function ValueSheetHarness() {
      return createElement(LogSheet, {
        activity: { ...newDraft('x', appStore.getState().today), name: 'X', record, unit },
        date: appStore.getState().today,
        mode: 'value',
        visible: true,
        onClose: () => {},
      });
    };

  for (const lang of LANGS) {
    it(`says the number is in minutes for a "Minutes" activity (${lang})`, () => {
      const { html, text } = render(sheet('minutes', null), 'ios', lang);
      expect(text).toContain(`${t('today.valueHelp', undefined, lang)} · min`);
      expect(html).toContain('data-placeholder="min"');
    });
  }
  it('keeps the unit of an amount', () => {
    const { html, text } = render(sheet('amount', 'km'), 'android', 'en');
    expect(text).toContain(`${t('today.valueHelp', undefined, 'en')} · km`);
    expect(html).toContain('data-placeholder="km"');
  });
  it('offers the value of the last time, written the way the language writes numbers (TR-44)', () => {
    const today = appStore.getState().today;
    expect(render(sheet('amount', 'km'), 'ios', 'en').text).not.toContain('Last time');
    appStore.setLog('x', addDays(today, -3), 'done', { value: 12.5 });
    appStore.setLog('x', addDays(today, -1), 'done'); // logged since with "No value": the suggestion stays
    expect(render(sheet('amount', 'km'), 'ios', 'es').text).toContain('La última vez: 12,5 km');
    expect(render(sheet('amount', 'km'), 'android', 'en').text).toContain('Last time: 12.5 km');
    expect(render(sheet('minutes', null), 'ios', 'en').text).toContain('Last time: 12.5 min +5 +10 +15 +30');
    appStore.setLog('x', addDays(today, -3), null);
    appStore.setLog('x', addDays(today, -1), null);
  });
});

describe('The sheets Today opens from a row', () => {
  // Done logged from the "How much?" sheet pops Today's check like a tap (TR-40); a skip does not. The
  // sheet plays nothing itself: Month opens it without onDone, and an edit there stays quiet.
  const today = () => appStore.getState().today;
  const sheet = (mode: 'value' | 'skip', onDone: () => void) =>
    function RowSheetHarness() {
      return createElement(LogSheet, {
        activity: { ...newDraft('ink', today()), name: 'Ink', record: 'amount', unit: 'ml' },
        date: today(),
        mode,
        visible: true,
        onClose: () => {},
        onDone,
      });
    };
  afterEach(() => appStore.setLog('ink', today(), null));

  it('tell the row when the value sheet logs done, with a value or without one', () => {
    const onDone = vi.fn();
    render(sheet('value', onDone), 'ios', 'en');
    press(t('today.confirm', undefined, 'en'));
    expect(onDone).toHaveBeenCalledTimes(1);
    render(sheet('value', onDone), 'ios', 'en');
    press(t('today.noValue', undefined, 'en'));
    expect(onDone).toHaveBeenCalledTimes(2);
    expect(logLookup(appStore.getState().logs)('ink', today())).toBe('done');
    expect(haptics.played).toEqual([]);
  });
  it('stay quiet for a skip', () => {
    const onDone = vi.fn();
    render(sheet('skip', onDone), 'android', 'en');
    press(t('today.confirmSkip', undefined, 'en'));
    expect(logLookup(appStore.getState().logs)('ink', today())).toBe('skip');
    expect(onDone).not.toHaveBeenCalled();
  });
  it('send the check\'s "complete" for Done, with a number or without one, carrying the frequency type alone (TR-163)', () => {
    // The check sends it for an activity logged by a tick; for one logged in minutes or an amount, Done goes through this
    // sheet, which sent nothing. The number, the note and the name stay on the phone.
    const events: [string, unknown][] = [];
    setAnalyticsSink({ track: (event, props) => { events.push([event, props]); } });
    try {
      appStore.setLog('ink', today(), 'min', { value: 250, note: 'Blue-black' }); // the sheet opens on 250
      render(sheet('value', () => {}), 'ios', 'en');
      press(t('today.confirm', undefined, 'en'));
      expect(appStore.getState().logs[`ink|${today()}`]).toMatchObject({ state: 'done', value: 250, note: 'Blue-black' });
      render(sheet('value', () => {}), 'android', 'en');
      press(t('today.noValue', undefined, 'en'));
      // newDraft's rule, every 2 days, is the activity's: the event the check sends for it.
      expect(events).toEqual([['complete', { type: 'everyN' }], ['complete', { type: 'everyN' }]]);
    } finally {
      setAnalyticsSink({ track: () => {} });
    }
  });
});

describe('The skip sheet and "Other"', () => {
  // TR-42: "Other" takes a short free text. The words are the day's note and stay on the phone: the skip event
  // carries the reason key only.
  const today = () => appStore.getState().today;
  const stored = () => appStore.getState().logs[`moss|${today()}`];
  function SkipSheetHarness() {
    return createElement(LogSheet, { activity: { ...newDraft('moss', today()), name: 'Moss' }, date: today(), mode: 'skip', visible: true, onClose: () => {} });
  }
  const events: [string, unknown][] = [];
  beforeAll(() => setAnalyticsSink({ track: (event, props) => { events.push([event, props]); } }));
  afterAll(() => setAnalyticsSink({ track: () => {} }));
  afterEach(() => {
    appStore.setLog('moss', today(), null);
    events.length = 0;
  });

  for (const lang of LANGS) {
    it(`asks for a few words only once "Other" is picked (${lang})`, () => {
      const words = `data-placeholder="${t('today.reasonOtherPlaceholder', undefined, lang)}"`;
      expect(render(SkipSheetHarness, 'ios', lang).html).not.toContain(words); // no reason picked
      appStore.setLog('moss', today(), 'skip', { reason: 'sick' });
      expect(render(SkipSheetHarness, 'android', lang).html).not.toContain(words);
      appStore.setLog('moss', today(), 'skip', { reason: 'other' });
      expect(render(SkipSheetHarness, 'ios', lang).html).toContain(words);
    });
  }
  it("keeps the words as the day's note, up to 140 characters, and sends only the reason", () => {
    appStore.setLog('moss', today(), 'skip', { reason: 'other', note: 'Flat tyre' });
    expect(render(SkipSheetHarness, 'ios', 'en').html).toMatch(/<input aria-label="Other" data-value="Flat tyre"[^>]*data-max-length="140"/);
    press(t('today.confirmSkip', undefined, 'en'));
    expect(stored()).toMatchObject({ state: 'skip', reason: 'other', note: 'Flat tyre' });
    expect(events).toEqual([['skip', { reason: 'other' }]]);
  });
  it('leaves the note a day already had when the reason is another one', () => {
    appStore.setLog('moss', today(), 'skip', { reason: 'travel', note: 'Lisbon' });
    render(SkipSheetHarness, 'android', 'en');
    press(t('today.confirmSkip', undefined, 'en'));
    expect(stored()).toMatchObject({ state: 'skip', reason: 'travel', note: 'Lisbon' });
    expect(events).toEqual([['skip', { reason: 'travel' }]]);
  });
  it('drops the minutes the day was done with, since a skip has no value (TR-44)', () => {
    // The sheet shows no value field, but it held the day's 30 minutes and used to save them into the skip.
    function MinutesSkipSheetHarness() {
      return createElement(LogSheet, { activity: { ...newDraft('moss', today()), name: 'Moss', record: 'minutes' }, date: today(), mode: 'skip', visible: true, onClose: () => {} });
    }
    appStore.setLog('moss', today(), 'done', { value: 30 });
    render(MinutesSkipSheetHarness, 'ios', 'en');
    press(t('today.confirmSkip', undefined, 'en'));
    expect(stored()).toMatchObject({ state: 'skip', value: null });
  });
});

describe("Month's day sheet", () => {
  // Long-press on a Month cell (TR-51) edits one day: its state, its value, its reason and a note (TR-121).
  const day = () => addDays(appStore.getState().today, -1);
  const stored = () => appStore.getState().logs[`stroll|${day()}`];
  const sheet = (activity: Partial<ReturnType<typeof newDraft>> = {}) =>
    function DaySheetHarness() {
      return createElement(LogSheet, { activity: { ...newDraft('stroll', '2026-01-01'), name: 'Stroll', ...activity }, date: day(), mode: 'full', visible: true, onClose: () => {} });
    };
  /** The opening tag of the text field labelled `label`, or '' when the sheet has none. */
  const field = (html: string, label: string) => html.match(new RegExp(`<input aria-label="${label.replace(/[()]/g, '\\$&')}"[^>]*>`))?.[0] ?? '';
  afterEach(() => appStore.setLog('stroll', day(), null));

  it('shows the note of the day, up to 140 characters, and Done keeps it (TR-121)', () => {
    appStore.setLog('stroll', day(), 'done', { note: 'Knee felt fine' });
    const note = field(render(sheet(), 'android', 'en').html, t('month.note', undefined, 'en'));
    expect(note).toContain('data-value="Knee felt fine"');
    expect(note).toContain(`data-placeholder="${t('month.notePlaceholder', undefined, 'en')}"`);
    expect(note).toContain('data-max-length="140"');
    press(t('today.confirm', undefined, 'en'));
    expect(stored()).toMatchObject({ state: 'done', note: 'Knee felt fine' });
  });
  for (const lang of LANGS) {
    it(`offers the note on a logged day, with or without a value, and not on an empty one (${lang})`, () => {
      const label = t('month.note', undefined, lang);
      expect(field(render(sheet(), 'ios', lang).html, label)).toBe('');
      appStore.setLog('stroll', day(), 'skip');
      expect(field(render(sheet(), 'ios', lang).html, label)).toContain('data-value=""');
      appStore.setLog('stroll', day(), 'min');
      const { html, text } = render(sheet({ record: 'minutes' }), 'android', lang);
      expect(field(html, label)).not.toBe('');
      expect(text).toContain(label);
    });
  }
  it('names the minimum on a minimum day, and only there (TR-140)', () => {
    const walk = sheet({ minimal: 'Walk 10 min' });
    appStore.setLog('stroll', day(), 'min');
    // Under the state chips, above the note.
    expect(render(walk, 'ios', 'en').text).toContain('Empty done minimum skipped min: Walk 10 min Note (optional)');
    expect(render(walk, 'android', 'es').text).toContain('omitida mín: Walk 10 min Nota (opcional)');
    appStore.setLog('stroll', day(), 'done');
    expect(render(walk, 'ios', 'en').text).not.toContain('min: Walk 10 min');
    appStore.setLog('stroll', day(), 'min');
    expect(render(sheet(), 'ios', 'en').text).not.toContain('min:'); // no minimum written down: nothing to name
  });
  it('plays the light tick of a tap on the cell when it saves (TR-51)', () => {
    appStore.setLog('stroll', day(), 'min');
    render(sheet(), 'android', 'en');
    press(t('today.confirm', undefined, 'en'));
    expect(stored()).toMatchObject({ state: 'min' });
    expect(haptics.played).toEqual([FEEL.tick.android]);
  });
  it('saves a skipped day with no value, though the sheet still holds the minutes (TR-44)', () => {
    // A static render cannot pick the Skipped chip, so the day starts skipped with 30 minutes, as the skip sheet used
    // to save it: the sheet then holds what it holds once Skipped is picked over a day done with 30.
    appStore.setLog('stroll', day(), 'skip', { value: 30 });
    const { html } = render(sheet({ record: 'minutes' }), 'ios', 'en');
    expect(field(html, t('month.value', undefined, 'en'))).toBe(''); // a skipped day shows no value field
    press(t('today.confirm', undefined, 'en'));
    expect(stored()).toMatchObject({ state: 'skip', value: null });
  });
});

describe("Month's cells (TR-51, TR-155)", () => {
  // The cells are 9.5 points, 1.5 apart. Each took taps 6 points past every side, so neighbours overlapped and the
  // next day won: a tap on the right half of a cell changed the day after it. A cell now takes taps over itself and
  // the gap after it. A tap steps the day through done → minimum → skipped → empty, with a light tick each time.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00')); // a Thursday; August 2026 starts on a Saturday
    appStore.refreshToday();
    appStore.upsertActivity({ ...newDraft('walk', '2026-08-01'), name: 'Walk', reminder: null, freq: { type: 'daily' } });
  });
  afterAll(() => {
    appStore.deleteActivity('walk');
    vi.useRealTimers();
    appStore.refreshToday();
  });
  /** Walk's day cells, day 1 first ("Walk, Aug 1: done"; the row's header has no colon). */
  const cells = () => pressables.filter((p) => p.label.startsWith('Walk, ') && p.label.includes(': '));

  it('takes taps over each day and the gap after it, never over the next day', () => {
    render(Month, 'ios', 'en');
    const sundays = [2, 9, 16, 23, 30];
    const slops = cells().map((p) => p.hitSlop);
    expect(slops).toHaveLength(31);
    slops.forEach((slop, i) => {
      const day = i + 1;
      // The row's ends keep 6 on their open side.
      expect(slop, `Aug ${day}`).toEqual({ top: 6, bottom: 6, left: day === 1 ? 6 : 0, right: day === 31 ? 6 : sundays.includes(day) ? 3.5 : 1.5 });
    });
  });
  for (const os of ['ios', 'android'] as const) {
    it(`steps a day through done, the minimum, skipped and empty, with a light tick each time (${os})`, () => {
      const states: (string | null)[] = [];
      for (let i = 0; i < 4; i++) {
        render(Month, os, 'en');
        press(cells()[25].label); // August 26
        states.push(logLookup(appStore.getState().logs)('walk', '2026-08-26'));
      }
      expect(states).toEqual(['done', 'min', 'skip', null]);
      expect(haptics.played).toEqual(Array(4).fill(FEEL.tick[os]));
    });
  }
});

describe("A day Month can't edit (TR-120, TR-52)", () => {
  // A day to come, or off the schedule, took no tap at all. It now says what it is in the toast, and stays as it is.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00')); // a Thursday
    appStore.refreshToday();
    // Push, Pull, Legs and a rest from yesterday, each waiting until it is done: Push was, Pull is today's.
    const steps = [{ label: 'Push' }, { label: 'Pull' }, { label: 'Legs' }, { label: 'Rest', rest: true }];
    appStore.upsertActivity({ ...newDraft('gym', '2026-08-26'), name: 'Gym', reminder: null, freq: { type: 'cycle', anchor: 'relative', steps } });
    appStore.setLog('gym', '2026-08-26', 'done');
  });
  afterAll(() => {
    appStore.deleteActivity('gym');
    vi.useRealTimers();
    appStore.refreshToday();
  });
  afterEach(() => hideToast());

  it('names the day and the step of a day to come, as the projection has it', () => {
    render(Month, 'ios', 'en');
    expect(pressables.map((p) => p.label)).toEqual(expect.arrayContaining(['Gym, Aug 26: done · Push', 'Gym, Aug 27: pending · Pull', 'Gym, Aug 28: due · Legs']));
    press('Gym, Aug 28: due · Legs');
    expect(currentToast()).toBe('Due Friday 28 · Legs');
    render(Month, 'android', 'es');
    press('Gym, 30 ago: toca · Push');
    expect(currentToast()).toBe('Toca el domingo 30 · Push');
  });
  it('says that a rest day, or a day before the activity started, is an off day', () => {
    render(Month, 'ios', 'en');
    press('Gym, Aug 29: off day');
    expect(currentToast()).toBe('Off day on Saturday 29');
    render(Month, 'android', 'es');
    press('Gym, 1 ago: no toca');
    expect(currentToast()).toBe('El sábado 1 no toca');
  });
  it('changes nothing: no log, no tick, and no day sheet on a long-press', () => {
    render(Month, 'android', 'en');
    press('Gym, Aug 28: due · Legs');
    expect(logLookup(appStore.getState().logs)('gym', '2026-08-28')).toBeNull();
    expect(haptics.played).toEqual([]);
    expect(() => longPress('Gym, Aug 28: due · Legs')).toThrow('Nothing to long-press');
  });
});

describe("Month's overall number (TR-118, TR-53)", () => {
  // The month's percentage, with its bar and its label, opens Stats on the month Month shows, "–" included.
  const toStats = { pathname: '/(tabs)/stats', params: { y: 2026, m: 8, at: expect.any(String) } };
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00'));
    appStore.refreshToday();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  afterEach(() => {
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });

  const says = { en: ['Overall consistency: No data yet', 'Opens Stats'], es: ['Constancia global: Sin datos todavía', 'Abre Estadísticas'] };
  for (const lang of LANGS) {
    it(`opens Stats on the month shown, also when nothing was due (${lang})`, () => {
      render(Month, 'ios', lang);
      const [label, hint] = says[lang];
      expect(pressables.find((p) => p.label === label)?.hint).toBe(hint);
      press(label);
      expect(route.navigated).toEqual([toStats]);
    });
  }
  it('tells a screen reader the number the screen shows', () => {
    appStore.upsertActivity({ ...newDraft('walk', '2026-08-01'), name: 'Walk', reminder: null, freq: { type: 'daily' } });
    for (let day = 1; day <= 13; day++) appStore.setLog('walk', `2026-08-${String(day).padStart(2, '0')}`, 'done');
    expect(render(Month, 'android', 'en').text).toContain('50%'); // 13 of the 26 days before today
    press('Overall consistency: 50%');
    expect(route.navigated).toEqual([toStats]);
  });
  it('draws the bar as long as the number says, by a width the SVG draws again: the rectangle inside it, never the frame of the SVG', () => {
    // On iOS an SVG keeps the picture it first drew when its own frame changes. The bar was an SVG inside a view as
    // wide as the percentage, so after Month's first draw the fill stayed where it was while the number moved on
    // (iOS 26.5 simulator, 2026-12-02). The SVG is now always the track's width, and its rectangle carries the number.
    const bar = (html: string) => html.match(/<svg data-width="([^"]+)"><defs><linearGradient>.*?<\/linearGradient><\/defs><rect width="([^"]+)"><\/rect><\/svg>/)?.slice(1);
    appStore.upsertActivity({ ...newDraft('walk', '2026-08-01'), name: 'Walk', reminder: null, freq: { type: 'daily' } });
    for (const os of ['ios', 'android'] as const) expect(bar(render(Month, os, 'en').html), os).toEqual(['100%', '0%']);
    for (let day = 1; day <= 13; day++) appStore.setLog('walk', `2026-08-${String(day).padStart(2, '0')}`, 'done');
    for (const os of ['ios', 'android'] as const) expect(bar(render(Month, os, 'en').html), os).toEqual(['100%', '50%']);
  });
});

describe("A Month row's header: its name and its frequency share the room the row has left", () => {
  // The frequency was a text as wide as its own words, and iOS cut it with "…" with room to spare: "Every 3 days
  // since last ti…" beside a two-digit percentage (iOS 26.5 simulator, 2026-12-02). The name had no width of its own
  // (`flex: 1`), so a long frequency took all of its room. Both now start from their words and grow into the room
  // left, the frequency flush right, so each is wider than its words whenever the row has room.
  const style = (name: string) => readFileSync('src/ui/month/MonthGrid.tsx', 'utf8').match(new RegExp(`^  ${name}: \\{([^}]*)\\},$`, 'm'))?.[1] ?? '';
  it('gives neither a width of exactly its words, nor the name none', () => {
    for (const name of ['rowName', 'rowFreq']) {
      expect(style(name), name).toContain('flexGrow: 1');
      expect(style(name), name).toContain('flexShrink: 1');
      expect(style(name), name).not.toMatch(/\bflex: /);
    }
    expect(style('rowFreq')).toContain("textAlign: 'right'");
  });
  it('still keeps each on one line, on both platforms', () => {
    appStore.upsertActivity({ ...newDraft('plants', '2026-08-01'), name: 'Water plants', reminder: null, freq: { type: 'everyN', n: 3, anchor: 'relative' } });
    for (const os of ['ios', 'android'] as const) {
      const { html } = render(Month, os, 'en');
      expect(html, os).toMatch(/<span data-number-of-lines="1"[^>]*>Water plants<\/span><span data-number-of-lines="1"[^>]*>Every 3 days since last time<\/span>/);
    }
  });
});

describe("A Month row's quick menu (TR-116, TR-54)", () => {
  // A tap on a row's header opens the editor, as before; a long-press opens a menu with Edit, Archive and View stats,
  // and a screen reader finds Archive and View stats among the header's actions.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00'));
    appStore.refreshToday();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  beforeEach(() => {
    for (const [id, name, days] of [['walk', 'Walk', 13], ['read', 'Read', 8]] as const) {
      appStore.upsertActivity({ ...newDraft(id, '2026-08-01'), name, reminder: null, freq: { type: 'daily' } });
      for (let day = 1; day <= days; day++) appStore.setLog(id, `2026-08-${String(day).padStart(2, '0')}`, 'done');
    }
  });
  afterEach(() => {
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  /** The menu of the activity `id`, open, counting how often it is closed. */
  const closed = { times: 0 };
  const menuOf = (id: string) =>
    function RowMenuHarness() {
      const activity = appStore.getState().activities.find((a) => a.id === id);
      return activity ? createElement(MonthRowMenu, { activity, y: 2026, m: 8, onClose: () => { closed.times += 1; } }) : null;
    };
  const isArchived = (id: string) => appStore.getState().activities.find((a) => a.id === id)?.archived;
  const toStats = (activity: string) => ({ pathname: '/(tabs)/stats', params: { y: 2026, m: 8, activity, at: expect.any(String) } });
  /** The header of the row of `name`, which a screen reader hears as "Walk, Every day, 50%" (TR-75). */
  const headerOf = (name: string) => pressables.find((p) => p.label.startsWith(`${name}, `) && !p.label.includes(': '));
  afterEach(() => {
    closed.times = 0;
  });

  it('opens the editor with a tap on the header, and holds the menu for a long-press', () => {
    render(Month, 'android', 'en');
    press(headerOf('Walk')?.label ?? '');
    expect(route.pushed).toEqual([{ pathname: '/editor', params: { id: 'walk' } }]);
    expect(headerOf('Walk')?.onLongPress).toBeTypeOf('function');
  });
  for (const lang of LANGS) {
    it(`offers Edit, Pause, Archive and View stats under the activity's name (${lang})`, () => {
      expect(render(menuOf('walk'), 'ios', lang).text).toBe({ en: 'Walk Edit Pause Archive View stats', es: 'Walk Editar Pausar Archivar Ver estadísticas' }[lang]);
    });
  }
  it('closes, then opens the editor', () => {
    render(menuOf('walk'), 'ios', 'en');
    press('Edit');
    expect(closed.times).toBe(1);
    expect(route.pushed).toEqual([{ pathname: '/editor', params: { id: 'walk' } }]);
  });
  it('closes, then archives: the row leaves the grid and the others stay', () => {
    render(menuOf('walk'), 'android', 'es');
    press(t('editor.archive', undefined, 'es'));
    expect(closed.times).toBe(1);
    expect(appStore.getState().activities.find((a) => a.id === 'walk')).toMatchObject({ archived: true, archivedOn: '2026-08-27' });
    render(Month, 'android', 'es');
    expect(headerOf('Read')).toBeDefined();
    expect(headerOf('Walk')).toBeUndefined();
  });
  it('closes, then opens Stats on this month and this activity alone', () => {
    render(menuOf('walk'), 'ios', 'en');
    press('View stats');
    expect(closed.times).toBe(1);
    expect(route.navigated).toEqual([toStats('walk')]);
    // Stats as the navigation leaves it: the params come as text.
    route.params = { y: '2026', m: '8', activity: 'walk', at: '1' };
    const { html, text } = render(Stats, 'ios', 'en');
    expect(text).toContain('August 2026');
    const picked = [...html.matchAll(/<button[^>]*aria-selected="true"[^>]*>(.*?)<\/button>/g)].map((m) => visibleText(m[1]));
    expect(picked).toEqual([expect.stringMatching(/^Walk /)]);
  });
  for (const lang of LANGS) {
    it(`tells a screen reader what the header shows: the name, the frequency and the month's number (TR-75, ${lang})`, () => {
      render(Month, 'ios', lang);
      // Walk was done on 13 of the 26 days due before today.
      expect(headerOf('Walk')?.label).toBe(`Walk, ${freqLabel({ type: 'daily' }, lang)}, 50%`);
    });
    it(`gives a screen reader Pause, Archive and View stats on the header (${lang})`, () => {
      render(Month, 'ios', lang);
      const [pause, archive, stats] = { en: ['Pause', 'Archive', 'View stats'], es: ['Pausar', 'Archivar', 'Ver estadísticas'] }[lang];
      expect(headerOf('Walk')?.actions).toEqual([{ name: 'pause', label: pause }, { name: 'archive', label: archive }, { name: 'stats', label: stats }]);
      accessibilityAction(headerOf('Read')?.label ?? '', 'stats');
      expect(route.navigated).toEqual([toStats('read')]);
      accessibilityAction(headerOf('Walk')?.label ?? '', 'archive');
      expect(isArchived('walk')).toBe(true);
      expect(isArchived('read')).toBe(false);
    });
  }
});

describe("The timer of an activity logged in minutes (TR-168)", () => {
  let TimerScreen: ComponentType;
  const NOW = new Date('2026-08-27T12:00:00').getTime();
  beforeAll(async () => {
    TimerScreen = (await import('../../app/timer')).default;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    appStore.refreshToday();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  beforeEach(() => {
    vi.setSystemTime(NOW);
    appStore.upsertActivity({ ...newDraft('read', '2026-08-01'), name: 'Read', reminder: null, record: 'minutes', freq: { type: 'daily' } });
    appStore.upsertActivity({ ...newDraft('tidy', '2026-08-01'), name: 'Tidy', reminder: null, record: 'minutes', freq: { type: 'daily' } });
    appStore.upsertActivity({ ...newDraft('walk', '2026-08-01'), name: 'Walk', reminder: null, freq: { type: 'daily' } });
    route.params = { activity: 'read' };
  });
  afterEach(() => {
    route.params = {};
    appStore.discardTimer();
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  const later = (minutes: number) => vi.setSystemTime(NOW + minutes * 60_000);
  const pressId = (testID: string) => pressables.find((p) => p.testID === testID)!.onPress!();
  const logOf = (id: string) => appStore.getState().logs[`${id}|2026-08-27`];

  for (const os of ['ios', 'android'] as const) {
    it(`is offered by Today where minutes are logged, and nowhere else (${os})`, () => {
      const opened: string[] = [];
      const sheet = (onTimer?: () => void) =>
        function ValueSheet() {
          return createElement(LogSheet, { activity: appStore.getState().activities.find((a) => a.id === 'read')!, date: '2026-08-27', mode: 'value', visible: true, onClose: () => { opened.push('closed'); }, onTimer });
        };
      expect(render(sheet(() => { opened.push('timer'); }), os, 'es').text).toContain('Temporizador');
      pressId('log-timer');
      expect(opened).toEqual(['closed', 'timer']);
      expect(render(sheet(), os, 'es').text).not.toContain('Temporizador');
    });
    it(`counts down, pauses and logs the minutes it ran (${os})`, () => {
      const { text } = render(TimerScreen, os, 'en');
      expect(text).toContain('Read 20:00');
      expect(text).toContain('Start timer');
      pressId('timer-start');
      expect(appStore.timer()).toEqual({ activityId: 'read', date: '2026-08-27', minutes: 20, timer: { ranMs: 0, since: NOW } });
      later(7);
      const counting = render(TimerScreen, os, 'en').text;
      expect(counting).toContain('Read 13:00 Pause');
      expect(counting).toContain('Log 7 min Discard');
      expect(render(Today, os, 'en').text).toContain('Read · 13:00 left');
      press('Read, 13:00 left');
      expect(route.navigated).toEqual([{ pathname: '/timer', params: { activity: 'read' } }]);
      render(TimerScreen, os, 'en');
      pressId('timer-toggle');
      later(30);
      expect(render(Today, os, 'es').text).toContain('Read · detenido, quedan 13:00');
      expect(render(TimerScreen, os, 'es').text).toContain('Read 13:00 Continuar');
      pressId('timer-log');
      expect(logOf('read')).toMatchObject({ state: 'done', value: 7 });
      expect(appStore.timer()).toBeNull();
      expect(currentToast()).toBe('Read: 7 min anotados');
      expect(haptics.played.at(-1)).toBe(FEEL.done[os]);
    });
  }
  it('starts at the last minutes logged, says what the day already has, and adds to it', () => {
    appStore.setLog('read', '2026-08-26', 'done', { value: 35 });
    appStore.setLog('read', '2026-08-27', 'min', { value: 10 });
    const { text } = render(TimerScreen, 'ios', 'es');
    expect(text).toContain('Read 35:00');
    expect(text).toContain('Hoy ya tienes 10 min. Estos se suman.');
    pressId('timer-minutes-5');
    pressId('timer-start'); // the choice is drawn on the next render, so this one starts at 35
    later(4);
    render(TimerScreen, 'ios', 'es');
    pressId('timer-log');
    expect(logOf('read')).toMatchObject({ state: 'done', value: 14 });
  });
  it('drops the timer with nothing logged', () => {
    appStore.startTimer('read', 20, NOW);
    later(5);
    render(TimerScreen, 'ios', 'en');
    pressId('timer-discard');
    expect(appStore.timer()).toBeNull();
    expect(logOf('read')).toBeUndefined();
  });
  it('asks before taking the place of another that has run, and logs it', () => {
    appStore.startTimer('tidy', 20, NOW);
    later(3);
    render(TimerScreen, 'ios', 'en');
    pressId('timer-start');
    expect(alerts[0]).toMatchObject({ title: 'There is already a timer', body: 'Tidy has run 3 min. They are logged, and this one starts.' });
    expect(appStore.timer()?.activityId).toBe('tidy');
    tapAlert('Log and start');
    expect(logOf('tidy')).toMatchObject({ state: 'done', value: 3 });
    expect(appStore.timer()?.activityId).toBe('read');
  });
  it('has nothing to time for an activity that is only checked, or that is not there', () => {
    for (const activity of ['walk', 'gone']) {
      route.params = { activity };
      render(TimerScreen, 'ios', 'en');
      expect(pressables.some((p) => p.testID === 'timer-start'), activity).toBe(false);
      expect(pressables.some((p) => p.label === t('notFound.goToday', undefined, 'en')), activity).toBe(true);
    }
  });
});

describe('Areas of life (TR-169)', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00'));
    appStore.refreshToday();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  const add = (id: string, name: string, area?: string, done = 26) => {
    appStore.upsertActivity({ ...newDraft(id, '2026-08-01'), name, reminder: null, freq: { type: 'daily' }, ...(area ? { area } : {}) });
    for (let day = 1; day <= done; day++) appStore.setLog(id, `2026-08-${String(day).padStart(2, '0')}`, 'done');
  };
  beforeEach(() => {
    add('gym', 'Gym', 'health');
    add('mail', 'Mail', 'work', 13);
    add('read', 'Read', undefined, 0);
  });
  afterEach(() => {
    appStore.setArea(null);
    pro.on = false;
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });

  it('shows everything again when a new activity would be hidden, and only then', () => {
    appStore.setArea('work');
    add('calls', 'Calls', 'work', 0);
    appStore.upsertActivity({ ...appStore.getState().activities[0], name: 'Weights' });
    expect(appStore.getState().area).toBe('work');
    add('walk', 'Walk', undefined, 0);
    expect(appStore.getState().area).toBeNull();
    appStore.setArea('work');
    for (const id of ['calls', 'walk', 'read']) appStore.deleteActivity(id);
    expect(appStore.createActivities([{ ...newDraft('stretch', '2026-08-01'), name: 'Stretch', area: 'health' }])).toBe(true);
    expect(appStore.getState().area).toBeNull();
  });

  for (const os of ['ios', 'android'] as const) {
    it(`shows one area on Today, Month and Stats, with its own count and number (${os})`, () => {
      expect(render(Today, os, 'en').text).toContain('0 of 3 done All Health Work');
      press('Work');
      const today = render(Today, os, 'en').text;
      expect(today).toContain('0 of 1 done');
      expect(today).not.toContain('Gym');
      const month = render(Month, os, 'en').text;
      expect(month).toContain('50%');
      expect(month).not.toContain('Gym');
      const stats = render(Stats, os, 'en').text;
      expect(stats).toContain('Mail');
      expect(stats).not.toContain('Gym');
      press('All areas');
      expect(render(Month, os, 'en').text).toContain('Gym');
    });
  }
  it('says nothing is due in that area, and keeps the free day for a day with nothing at all', () => {
    appStore.upsertActivity({ ...newDraft('clean', '2026-08-28'), name: 'Clean', reminder: null, area: 'home', freq: { type: 'daily' } });
    appStore.setArea('home');
    const { text } = render(Today, 'ios', 'es');
    expect(text).toContain('Nada de Hogar para hoy.');
    expect(text).not.toContain('0 de');
  });
  it('is not there until two areas are in use', () => {
    appStore.upsertActivity({ ...newDraft('mail', '2026-08-01'), name: 'Mail', reminder: null, freq: { type: 'daily' } });
    for (const screen of [Today, Month, Stats]) {
      render(screen, 'ios', 'en');
      expect(pressables.some((p) => p.testID?.startsWith('area-'))).toBe(false);
    }
  });
  it('is set in the editor with a tap and taken away with another', () => {
    route.params = { id: 'read' };
    const { text } = render(Editor, 'ios', 'es');
    expect(text).toContain('ÁREA Salud Mente Hogar Trabajo Gente Ocio Opcional. Cuando uses dos, Hoy, Mes y Estadísticas pueden mostrar una a la vez.');
    expect(pressables.filter((p) => p.testID?.startsWith('editor-area-'))).toHaveLength(6);
    route.params = {};
  });
  it('compares the areas in the advanced stats, once there are two', () => {
    pro.on = true;
    const { text, html } = render(Advanced, 'ios', 'es');
    expect(text).toContain('Por área Salud 1 actividad');
    expect(html).toMatch(/aria-label="Trabajo, 1 actividad · \d+ de \d+[^"]*, 50%"/);
    expect(text.indexOf('Salud')).toBeLessThan(text.indexOf('Trabajo'));
    expect(text.indexOf('Trabajo')).toBeLessThan(text.indexOf('Sin área'));
    for (const id of ['gym', 'mail']) appStore.deleteActivity(id);
    expect(render(Advanced, 'ios', 'es').text).not.toContain('Por área');
  });
});

describe('A reminder that learns the hour (TR-171)', () => {
  const at = (date: string, time: string) => {
    vi.setSystemTime(new Date(`${date}T${time}:00`));
    appStore.refreshToday();
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    appStore.upsertActivity({ ...newDraft('gym', '2026-08-01'), name: 'Gym', reminder: '08:00', freq: { type: 'daily' } });
    for (let day = 20; day <= 26; day++) {
      at(`2026-08-${day}`, '19:10');
      appStore.setLog('gym', `2026-08-${day}`, 'done');
    }
  });
  afterEach(() => {
    appStore.deleteActivity('gym');
    hideToast();
    vi.useRealTimers();
    appStore.refreshToday();
  });

  for (const os of ['ios', 'android'] as const) {
    it(`offers on Today to move it near when the activity is logged, and moves it (${os})`, () => {
      expect(render(Today, os, 'en').text).toContain('You usually log Gym around 19:10, and its reminder comes at 08:00. Move it to 19:00 Not now');
      expect(render(Today, os, 'es').text).toContain('Sueles marcar Gym hacia las 19:10, y su recordatorio llega a las 08:00. Moverlo a las 19:00 Ahora no');
      press('Moverlo a las 19:00');
      expect(appStore.getState().activities.find((a) => a.id === 'gym')?.reminder).toBe('19:00');
      expect(currentToast()).toBe('Recordatorio movido a las 19:00');
      expect(appStore.getState().hours.gym).toBeUndefined(); // learned again against the new time
      expect(render(Today, os, 'es').text).not.toContain('Sueles marcar');
    });
  }
  it('puts the offer away with "Not now", the reminder as it was', () => {
    render(Today, 'ios', 'en');
    press('Not now');
    expect(render(Today, 'ios', 'en').text).not.toContain('You usually log');
    expect(appStore.getState().activities.find((a) => a.id === 'gym')?.reminder).toBe('08:00');
  });
  it('learns from a day marked on the day itself alone, never from one edited later, skipped or emptied', () => {
    const known = () => Object.keys(appStore.getState().hours.gym?.at ?? {}).length;
    expect(known()).toBe(7);
    appStore.setLog('gym', '2026-08-10', 'done');
    expect(known()).toBe(7);
    appStore.setLog('gym', '2026-08-26', 'skip');
    expect(known()).toBe(6);
  });
  it('is on the phone alone: in no backup', () => {
    expect(JSON.stringify(appStore.snapshot())).not.toContain('19:10');
  });
});

describe('Pauses (TR-167)', () => {
  // Days with nothing to do, to be reminded of or to count: their screen, Today's card, Month's days and its row menu.
  let Pauses: ComponentType;
  beforeAll(async () => {
    Pauses = (await import('../../app/pauses')).default;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00'));
    appStore.refreshToday();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  beforeEach(() => {
    for (const [id, name] of [['walk', 'Walk'], ['read', 'Read']] as const) appStore.upsertActivity({ ...newDraft(id, '2026-08-01'), name, reminder: null, freq: { type: 'daily' } });
  });
  afterEach(() => {
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  const pausesOf = (id: string) => appStore.getState().activities.find((a) => a.id === id)?.pauses ?? [];
  /** The chips chosen on the screen as it was drawn. */
  const chosen = (html: string) => [...html.matchAll(/<button aria-label="([^"]+)"[^>]*aria-selected="true"|<button role="button" aria-selected="true" aria-label="([^"]+)"/g)].map((m) => m[1] ?? m[2]);
  const pressId = (testID: string) => pressables.find((p) => p.testID === testID)!.onPress!();

  for (const os of ['ios', 'android'] as const) {
    it(`opens from Settings and offers every activity for a week, from today (${os})`, () => {
      render(Settings, os, 'en');
      press('Pauses');
      expect(route.navigated).toEqual(['/pauses']);
      const { text, html } = render(Pauses, os, 'en');
      expect(text).toContain('Paused days are not due, send no reminder and do not count, for or against you.');
      expect(text).toContain('Paused Aug 27 to Sep 2');
      expect(chosen(html)).toEqual(['All', 'Walk', 'Read', '1 week']);
      pressId('pause-create');
      expect([pausesOf('walk'), pausesOf('read')]).toEqual([[{ from: '2026-08-27', to: '2026-09-02' }], [{ from: '2026-08-27', to: '2026-09-02' }]]);
      expect(currentToast()).toBe('Pause saved');
    });
  }
  it('lists the ones on now, to come and over, the past ones asking before they are taken away', () => {
    appStore.pauseActivities(['walk'], { from: '2026-08-25', to: null });
    appStore.pauseActivities(['walk', 'read'], { from: '2026-08-10', to: '2026-08-12' });
    appStore.pauseActivities(['read'], { from: '2026-09-10', to: '2026-09-10' });
    const { text } = render(Pauses, 'ios', 'es');
    expect(text).toContain('EN PAUSA Walk desde el 25 ago Reanudar PRÓXIMAS Read el 10 sep Quitar');
    expect(text).toContain('ANTERIORES Todas del 10 ago al 12 ago Quitar');
    pressId('pause-remove-2026-08-10');
    expect(alerts[0]).toMatchObject({ title: '¿Quitar esta pausa?', body: 'Sus días vuelven a tocar, también los que ya pasaron.' });
    expect(pausesOf('read')).toHaveLength(2); // nothing yet
    tapAlert('Quitar');
    expect([pausesOf('walk'), pausesOf('read')]).toEqual([[{ from: '2026-08-25', to: null }], [{ from: '2026-09-10', to: '2026-09-10' }]]);
    render(Pauses, 'ios', 'es');
    pressId('pause-remove-2026-09-10'); // to come: nothing of it has happened
    pressId('pause-resume-2026-08-25');
    expect([pausesOf('walk'), pausesOf('read')]).toEqual([[{ from: '2026-08-25', to: '2026-08-26' }], []]);
  });
  it('says what is paused on Today, with a way to resume, and speaks of no free day when everything is', () => {
    appStore.pauseActivities(['walk'], { from: '2026-08-26', to: '2026-08-30' });
    const some = render(Today, 'android', 'en').text;
    expect(some).toContain('0 of 1 done');
    expect(some).toContain('PAUSED NOW Walk · until Aug 30 Resume');
    expect(some).not.toContain('Everything is paused');
    appStore.pauseActivities(['read'], { from: '2026-08-27', to: null });
    const all = render(Today, 'android', 'en').text;
    expect(all).toContain('PAUSED NOW Everything is paused. Nothing to do until you are back. Read · until you resume Resume Walk · until Aug 30 Resume');
    expect(all).not.toContain(t('today.freeDay', undefined, 'en').toUpperCase());
    press('Resume Walk');
    expect(pausesOf('walk')).toEqual([{ from: '2026-08-26', to: '2026-08-26' }]);
    expect(currentToast()).toBe('Resumed');
    expect(render(Today, 'android', 'en').text).toContain('0 of 1 done');
  });
  it('names a paused day in Month, on its cell, in the legend and to a tap, and changes nothing', () => {
    expect(render(Month, 'ios', 'es').text).not.toContain('en pausa'); // the legend names it only in a month that has one
    appStore.pauseActivities(['walk'], { from: '2026-08-10', to: '2026-08-12' });
    const { text, html } = render(Month, 'ios', 'es');
    expect(text).toContain('no toca en pausa');
    expect(html).toContain('Walk, 11 ago: en pausa');
    press('Walk, 11 ago: en pausa');
    expect(currentToast()).toBe('En pausa el martes 11');
    expect(appStore.getState().logs['walk|2026-08-11']).toBeUndefined();
  });
  it("pauses from a Month row's menu, with that activity chosen, and resumes it at once", () => {
    const menu = () => createElement(MonthRowMenu, { activity: appStore.getState().activities.find((a) => a.id === 'walk')!, y: 2026, m: 8, onClose: () => {} });
    render(menu, 'ios', 'en');
    press('Pause');
    expect(route.navigated).toEqual([{ pathname: '/pauses', params: { activity: 'walk' } }]);
    route.params = { activity: 'walk' };
    expect(chosen(render(Pauses, 'ios', 'en').html)).toEqual(['Walk', '1 week']);
    pressId('pause-create');
    expect([pausesOf('walk').length, pausesOf('read').length]).toEqual([1, 0]);
    route.params = {};
    expect(render(menu, 'ios', 'en').text).toBe('Walk Edit Resume Archive View stats');
    press('Resume');
    expect(pausesOf('walk')).toEqual([]); // it began today
  });
  it('has nothing to offer before there is an activity', () => {
    for (const id of ['walk', 'read']) appStore.setArchived(id, true);
    const { text } = render(Pauses, 'ios', 'en');
    expect(text).toContain('Create an activity to be able to pause it.');
    expect(pressables.some((p) => p.testID === 'pause-create')).toBe(false);
  });
});

describe('The health link (TR-101)', () => {
  // "Complete it from Health" in the editor, and a day it logged on Today and Month. A Pro feature of a build made with
  // EXPO_PUBLIC_HEALTH=1: no store build is, so the store's screens say nothing of it.
  const OSES = ['ios', 'android'] as const;
  const STORE = { ios: { en: 'Health', es: 'Salud' }, android: { en: 'Health Connect', es: 'Health Connect' } } as const;
  const title = (os: 'ios' | 'android', lang: Lang) => t('health.title', { store: STORE[os][lang] }, lang);
  /** What a screen says, less the name of one area of life (TR-169), which is also "Health" / "Salud": its chip in the editor. */
  const butTheArea = (text: string) => text.replace(new RegExp(LANGS.map((lang) => `\\b${t('areas.health', undefined, lang)}\\b`).join('|')), '');
  const ANY_HEALTH = /Health|Salud\b/;
  const today = () => appStore.getState().today;
  const save = (over: Partial<Activity> = {}) => appStore.upsertActivity({ ...newDraft('walk', addDays(today(), -5)), name: 'Walk', freq: { type: 'daily' }, ...over });
  const logged = (over: Partial<Log> = {}) => appStore.logFromHealth([{ activityId: 'walk', date: today(), state: 'done', origin: 'health', ...over }]);
  /** The editor of "Walk", linked to a goal, with what the phone's health store says of it. */
  const editing = (os: 'ios' | 'android', lang: Lang, link: HealthLink | null, status?: HealthStatus, over: Partial<Activity> = {}) => {
    save({ health: link, ...over });
    if (link && status) setHealthStatus(link.metric, status);
    route.params = { id: 'walk' };
    return render(Editor, os, lang);
  };
  const pressId = (testID: string) => pressables.find((p) => p.testID === testID)!.onPress!();
  beforeEach(() => { health.build = true; pro.on = true; });
  afterEach(() => {
    health.build = false;
    health.asked = [];
    pro.on = false;
    hideToast();
    appStore.setLog('walk', today(), null);
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });

  for (const os of OSES) {
    for (const lang of LANGS) {
      it(`is nowhere in a store build, Pro or not, linked in a backup or not (${os}, ${lang})`, () => {
        health.build = false;
        for (const on of [true, false]) {
          pro.on = on;
          expect(butTheArea(editing(os, lang, { metric: 'steps', goal: 8000 }, 'ready').text)).not.toMatch(ANY_HEALTH);
          expect(pressables.filter((p) => p.testID?.startsWith('health'))).toEqual([]);
        }
      });
      it(`offers the three goals, none chosen, once the build carries it (${os}, ${lang})`, () => {
        const { text } = editing(os, lang, null);
        expect(text).toContain(title(os, lang));
        expect(text).toContain(t('health.help', { store: STORE[os][lang], n: 3 }, lang));
        const chips = pressables.filter((p) => p.testID?.startsWith('health-'));
        expect(chips.map((p) => [p.testID, p.label])).toEqual((['none', 'steps', 'workout', 'sleep'] as const).map((m) => [`health-${m}`, t(`health.${m}`, undefined, lang)]));
        // Nothing is asked of the system, or said about it, until one is picked.
        expect(text).not.toContain(t('health.private', undefined, lang));
        expect(health.asked).toEqual([]);
        expect(text.slice(text.indexOf(title(os, lang)))).not.toMatch(PURCHASE_WORDS);
      });
      it(`says the goal, and what to do when nothing arrives, in the platform's own words (${os}, ${lang})`, () => {
        const { text } = editing(os, lang, { metric: 'sleep', goal: 7.5 }, 'ready');
        expect(text).toContain(`${lang === 'es' ? '7,5' : '7.5'} + ${t('health.sleepGoal', undefined, lang)}`);
        expect(text).toContain(t('health.private', undefined, lang));
        // iOS never says whether reading was refused, so the app says where to look, and claims nothing.
        expect(text).toContain(t(os === 'ios' ? 'health.nothingIos' : 'health.nothingAndroid', undefined, lang));
        expect(text.includes('Health Connect')).toBe(os === 'android');
      });
    }
    it(`asks the system for a metric as it is picked, for that one alone (${os})`, async () => {
      editing(os, 'en', null);
      pressId('health-workout');
      await settle();
      expect(health.asked).toEqual(['workout']);
      pressId('health-none'); // already so
      await settle();
      expect(health.asked).toHaveLength(1);
    });
  }

  it('is not drawn at all on iOS without Pro, and locked on Android, where a tap leads to Settings', () => {
    pro.on = false;
    for (const lang of LANGS) {
      expect(butTheArea(editing('ios', lang, { metric: 'steps', goal: 8000 }, 'ready').text)).not.toMatch(ANY_HEALTH);
      const { text } = editing('android', lang, null);
      expect(text).toContain(`${title('android', lang)} ${t('health.lockedHelp', undefined, lang)} Pro`);
      expect(pressables.filter((p) => p.testID?.startsWith('health')).map((p) => p.testID)).toEqual(['health-locked']);
    }
    pressId('health-locked');
    expect({ alerts, backs: route.backs, pushed: route.pushed }).toEqual({ alerts: [], backs: 1, pushed: ['/(tabs)/settings'] });
  });
  it('is left out of the first activity, a guided step', () => {
    route.params = { first: '1', name: 'Walk' };
    expect(butTheArea(render(Editor, 'ios', 'en').text)).not.toMatch(ANY_HEALTH);
  });
  it('changes the goal by the steps of its metric, and says what a shorter workout and the number do', () => {
    const changes: unknown[] = [];
    const section = (over: Partial<Activity>) => function Harness() {
      return createElement(HealthSection, { activity: { ...newDraft('walk', today()), ...over }, onChange: (link) => changes.push(link), onLocked: () => {} });
    };
    render(section({ health: { metric: 'steps', goal: 8000 } }), 'ios', 'en');
    press('steps in the day +');
    const workout = render(section({ health: { metric: 'workout', goal: 20 }, record: 'minutes', minimal: 'Stretch' }), 'ios', 'en').text;
    press('min in one workout −');
    expect(changes).toEqual([{ metric: 'steps', goal: 8500 }, { metric: 'workout', goal: 15 }]);
    expect(workout).toContain('A shorter one counts as the minimum. The day also keeps the number Health gives.');
    const pages = render(section({ health: { metric: 'steps', goal: 8000 }, record: 'amount', unit: 'pages', minimal: '1 page' }), 'ios', 'en').text;
    expect(pages).not.toContain('keeps the number');
    expect(pages).not.toContain('counts as the minimum');
    pressId('health-none');
    expect(changes.at(-1)).toBeNull();
  });
  it('offers the step that is left: the question again, Health Connect itself, or Google Play', () => {
    const link = { metric: 'steps', goal: 8000 } as const;
    const buttons = () => pressables.filter((p) => ['health-allow', 'health-open', 'health-install'].includes(p.testID ?? '')).map((p) => p.label);
    expect(editing('android', 'en', link, 'install').text).toContain("Health Connect isn't on this phone or needs an update.");
    expect(buttons()).toEqual(['Open Google Play']);
    expect(editing('android', 'es', link, 'ask').text).toContain('Health Connect aún no le deja leer este dato a TraceRoutine.');
    expect(buttons()).toEqual(['Permitir', 'Abrir Health Connect']);
    editing('ios', 'en', link, 'ask');
    expect(buttons()).toEqual(['Allow']);
    expect(editing('ios', 'en', link, 'unavailable').text).toContain("Health isn't available on this device.");
    expect(buttons()).toEqual([]);
  });

  for (const os of OSES) {
    for (const lang of LANGS) {
      it(`says quietly that a day came from it, on Today, on Month and in its sheet, until the user taps it (${os}, ${lang})`, async () => {
        const from = `${lang === 'es' ? 'por' : 'from'} ${STORE[os][lang]}`;
        save({ health: { metric: 'steps', goal: 8000 } });
        await logged();
        const row = () => pressables.find((p) => p.testID === 'row-walk')!.label!;
        const cell = () => pressables.find((p) => p.testID === `cell-walk-${today()}`)!.label!;
        const sheet = () => render(() => createElement(LogSheet, { activity: appStore.getState().activities[0], date: today(), mode: 'full', visible: true, onClose: () => {} }), os, lang).text;
        const { text } = render(Today, os, lang);
        expect(text).toContain(from);
        expect(row()).toContain(from);
        render(Month, os, lang);
        expect(cell()).toMatch(new RegExp(`${t('states.done', undefined, lang)}.* · ${from}$`));
        expect(sheet()).toContain(t('health.logged', { from }, lang));
        // A tap on Today undoes it, as any done day; done again, it is the user's.
        render(Today, os, lang);
        pressId('check-walk');
        expect(appStore.getState().logs[`walk|${today()}`]).toBeUndefined();
        render(Today, os, lang);
        pressId('check-walk');
        expect(appStore.getState().logs[`walk|${today()}`]).toMatchObject({ state: 'done' });
        for (const screen of [Today, Month]) expect(render(screen, os, lang).text).not.toContain(from);
        expect(cell()).not.toContain(from);
        expect(sheet()).not.toContain(from);
      });
    }
  }
  it('draws the day as any other: the same cell, done or minimum', async () => {
    save({ minimal: 'Round the block', health: { metric: 'workout', goal: 20 } });
    for (const state of ['done', 'min'] as const) {
      await logged({ state });
      const theirs = render(Month, 'ios', 'en').html.replaceAll(' · from Health', '');
      appStore.setLog('walk', today(), state);
      expect(render(Month, 'ios', 'en').html).toBe(theirs);
    }
  });
});

describe('Month with no activity (TR-73)', () => {
  // The invitation to create the first activity, under the grid it will fill: three rows of the month's days, dimmed,
  // that take no tap and that a screen reader skips.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00'));
    appStore.refreshToday();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  afterEach(() => {
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  const ghost = /<div data-important-for-accessibility="no-hide-descendants" data-elements-hidden="true" data-opacity="0.35">/;
  /** How many cells of `hue` the screen draws. */
  const cellsOf = (html: string, hue: string) => html.split(`data-bg="${hue}"`).length - 1;

  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`draws August's 31 days in three dimmed rows a screen reader skips, with the invitation (${os}, ${lang})`, () => {
        const { html, text } = render(Month, os, lang);
        expect(text).toContain(t('today.emptyTitle', undefined, lang));
        expect(html).toMatch(ghost);
        for (const hue of [activityColors.sky, activityColors.amber, activityColors.teal]) expect(cellsOf(html, hue), hue).toBe(31);
        // Nothing in it takes a tap: the screen's controls are the month's arrows, its number and "New activity".
        expect(pressables.map((p) => p.label)).toEqual([
          t('month.prev', undefined, lang),
          t('month.next', undefined, lang),
          `${t('month.overall', undefined, lang)}: ${t('stats.noData', undefined, lang)}`,
          t('editor.newTitle', undefined, lang),
        ]);
      });
    }
  }
  it('shows it with only archived activities, and the grid itself once one is active', () => {
    appStore.upsertActivity({ ...newDraft('gone', '2026-08-01'), name: 'Gone', reminder: null, archived: true, archivedOn: '2026-08-10' });
    expect(render(Month, 'ios', 'en').html).toMatch(ghost);
    appStore.upsertActivity({ ...newDraft('walk', '2026-08-01'), name: 'Walk', reminder: null, freq: { type: 'daily' } });
    const { html, text } = render(Month, 'ios', 'en');
    expect(html).not.toMatch(ghost);
    expect(text).not.toContain(t('today.emptyTitle', undefined, 'en'));
    expect(pressables.some((p) => p.label.startsWith('Walk, '))).toBe(true);
  });
});

describe('Stats opened from Month (TR-118)', () => {
  for (const lang of LANGS) {
    it(`shows the month it is sent (${lang})`, () => {
      route.params = { y: '2025', m: '12', at: '1' };
      const { text } = render(Stats, 'android', lang);
      expect(text).toContain(formatMonthYear(2025, 12, lang));
      expect(text).toContain(t('stats.month', { month: monthNames(lang)[11] }, lang));
    });
  }
  it('shows the current month when the params are not a month', () => {
    const { y, m } = parseKey(appStore.getState().today);
    for (const params of [{ y: '2026', m: '13', at: '1' }, { y: 'soon', m: '5', at: '2' }, {}] as Record<string, string>[]) {
      route.params = params;
      expect(render(Stats, 'ios', 'en').text).toContain(formatMonthYear(y, m, 'en'));
    }
  });
});

describe('A number of times a week in Month and Stats (TR-157)', () => {
  // Read three times a week from Monday 28 September 2026, Monday to Wednesday, seen on Saturday 31 October. October
  // starts on a Thursday: its weeks run from Monday 28 September to Sunday 1 November and count whole, so both
  // screens read 100 % and Stats counts the 15 sessions of those weeks. Build 1.0.0 (1) read 80 % and 12 sessions.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-31T12:00:00'));
    appStore.refreshToday();
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    appStore.upsertActivity({ ...newDraft('read', '2026-09-28'), name: 'Read', reminder: null, freq: { type: 'perWeek', times: 3 } });
    for (let date = '2026-09-28'; date <= '2026-10-31'; date = addDays(date, 1)) if ([1, 2, 3].includes(weekday(date))) appStore.setLog('read', date, 'done');
  });
  afterAll(() => {
    appStore.deleteActivity('read');
    vi.useRealTimers();
    appStore.refreshToday();
  });

  for (const lang of LANGS) {
    it(`reads 100 % for October in Month and in Stats alike (${lang})`, () => {
      render(Month, 'ios', lang);
      const labels = pressables.map((p) => p.label);
      expect(labels).toContain(`${t('month.overall', undefined, lang)}: 100%`);
      expect(labels).toContain(`Read, ${freqLabel({ type: 'perWeek', times: 3 }, lang)}, 100%`);
      const { html, text } = render(Stats, 'android', lang);
      expect(text).toContain(formatMonthYear(2026, 10, lang));
      expect(html).toMatch(/aria-label="100%"[^>]*>100%<\/span>/);
      expect(text).toContain(`Read ${tCount('stats.sessions', 15, {}, lang)} 100%`);
    });
  }
});

describe('Touch targets, labels and text size (TR-75)', () => {
  const AnySheet = Sheet as ComponentType<{ visible: boolean; onClose: () => void; title?: string; children?: ReactNode }>;
  const find = (label: string) => pressables.find((p) => p.label === label);
  for (const lang of LANGS) {
    it(`names a sheet's backdrop as a button that closes it, in the app's language (${lang})`, () => {
      const { html } = render(() => createElement(AnySheet, { visible: true, onClose: () => {}, title: 'Title' }, 'Body'), 'android', lang);
      expect(html).toContain(`<button aria-label="${t('app.close', undefined, lang)}" role="button"`);
      expect(html).not.toContain('aria-label="close"');
    });
    it(`names each weekday of a weekly activity in full, not by its letter (${lang})`, () => {
      route.params = { preset: 'mwf' };
      const { html } = render(Editor, 'ios', lang);
      const [monday, tuesday] = { en: ['Monday', 'Tuesday'], es: ['Lunes', 'Martes'] }[lang];
      expect(html).toContain(`<button aria-label="${monday}" role="checkbox" aria-checked="true"`);
      expect(html).toContain(`<button aria-label="${tuesday}" role="checkbox" aria-checked="false"`);
    });
  }
  it("takes taps over 44 points around the editor's small controls, or halfway to a neighbour that is nearer", () => {
    route.params = { preset: 'mwf' };
    render(Editor, 'android', 'en');
    expect(find('Monday')?.hitSlop).toBe(2); // 40 across, 5.6 apart
    // 37 across, 5.6 apart: 4 past each ring, but only halfway toward the next one
    const colour = (k: string) => find(t('editor.chooseColor', { name: t(`colors.${k}`, undefined, 'en') }, 'en'))?.hitSlop;
    expect(colour('sky')).toEqual({ top: 4, bottom: 4, left: 4, right: 2.8 });
    expect(colour('amber')).toEqual({ top: 4, bottom: 4, left: 2.8, right: 2.8 });
    expect(colour('accent')).toEqual({ top: 4, bottom: 4, left: 2.8, right: 4 });
    // A 36-tall chip, 5.6 from the next line of chips: halfway to it. With 4, the lower line took 2.4 points of the upper.
    expect(find(t('presets.daily', undefined, 'en'))?.hitSlop).toEqual({ top: 2.8, bottom: 2.8 });
  });
  it("takes taps over 44 points on Settings' pill options and the tab bar's +", () => {
    const { html } = render(Settings, 'ios', 'en');
    expect(find('EN')?.hitSlop).toEqual({ top: 7, bottom: 7 }); // 30 tall, side by side
    // Each pill clips its options, and a view that clips drops a touch outside itself first: it takes their slop too.
    expect(html.match(/data-hit-slop="top:7 bottom:7"/g)).toHaveLength(5); // Language, Theme and Appearance's three (TR-98)
    render(TabBar, 'ios', 'en');
    expect(find(t('editor.newTitle', undefined, 'en'))?.hitSlop).toBe(2); // a 40 circle
  });
  it("takes taps over 44 points on onboarding's language pill, its top bar above the pages that start under it", () => {
    const { html } = render(Onboarding, 'ios', 'en');
    expect(find(t('onboarding.language', undefined, 'en'))?.hitSlop).toBe(9); // 26 tall
    // The pager comes later and would take the 9 points under the pill first; the bar's z-index puts it above.
    expect(html).toContain(`<div data-z-index="1"><button aria-label="${t('onboarding.language', undefined, 'en')}" role="button"`);
  });
  it("keeps the first activity's \"Not now\" slop off \"Something else\" when large text makes the page scroll", () => {
    // Large text runs the page past the screen, and the spacer between them shrinks to its least height. With none, the 4
    // points over "Not now", the later control, took the bottom of "Something else" and sent the tap to Today.
    const { html } = render(FirstActivity, 'ios', 'en');
    const [other, notNow] = [t('firstActivity.other', undefined, 'en'), t('firstActivity.skip', undefined, 'en')];
    const spacer = html.match(new RegExp(`${other}</span></button></div><div([^>]*)></div><button[^>]*><span[^>]*>${notNow}</span></button>`))?.[1];
    expect(spacer, 'only the spacer lies between "Something else" and "Not now"').toBeDefined();
    const { top } = find(notNow)?.hitSlop as { top: number };
    expect(top).toBe(4); // 38 tall
    expect(Number(spacer?.match(/data-min-height="([\d.]+)"/)?.[1])).toBeGreaterThanOrEqual(top);
  });
  it("closes Today's gesture hint from 16 points around its 13-point glyph", () => {
    const today = appStore.getState().today;
    appStore.upsertActivity({ ...newDraft('hint', today), name: 'Hint', freq: { type: 'daily' } });
    render(Today, 'ios', 'en');
    expect(find(t('today.hintClose', undefined, 'en'))?.hitSlop).toBe(16);
    appStore.deleteActivity('hint');
  });
});

describe('A bottom sheet, the navigation bar and the keyboard', () => {
  // Android draws modals edge to edge, so every sheet (Delete all data, Today's row menu, the log sheets) ran on
  // behind the navigation bar and its last button had no room on screen (TR-112, TR-114). For the same reason the
  // window no longer shrinks for the keyboard there, and it covered a day's note, the words for "Other" and the button
  // under them (TR-121, TR-42).
  /** Sheet with its children optional, so they can go as createElement's third argument. */
  const AnySheet = Sheet as ComponentType<{ visible: boolean; onClose: () => void; title?: string; children?: ReactNode }>;
  function OpenSheet() {
    return createElement(AnySheet, { visible: true, onClose: () => {}, title: 'Delete all data?' }, 'Delete anyway');
  }
  /** The bottom padding of the sheet, its only view that sets one. */
  const sheetPadding = (html: string) => {
    const found = [...html.matchAll(/data-padding-bottom="([^"]+)"/g)].map((m) => Number(m[1]));
    expect(found).toHaveLength(1);
    return found[0];
  };
  /** The opening tag of the view the sheet sits in, the one that makes room for the keyboard, or '' with none. */
  const keyboardFrame = (html: string) => html.match(/<dialog>(<div[^>]*>)/)?.[1] ?? '';

  it('ends above the bar on Android', () => {
    expect(sheetPadding(render(OpenSheet, 'android', 'en').html)).toBe(space[12] + 48);
  });
  it('keeps its padding on iOS', () => {
    expect(sheetPadding(render(OpenSheet, 'ios', 'en').html)).toBe(space[12]);
  });
  it('rides up on top of the keyboard on Android, taking off once the bar its padding clears (TR-121, TR-42)', () => {
    expect(keyboardFrame(render(OpenSheet, 'android', 'en').html)).toBe('<div data-behavior="padding" data-keyboard-vertical-offset="-48">');
  });
  it('rides up on top of the keyboard on iOS, as before', () => {
    expect(keyboardFrame(render(OpenSheet, 'ios', 'en').html)).toBe('<div data-behavior="padding" data-keyboard-vertical-offset="0">');
  });
  it('rides up with a day\'s note and with the words for "Other" on Android, and the button under each', () => {
    const today = appStore.getState().today;
    const fern = { ...newDraft('fern', today), name: 'Fern' };
    function DaySheet() {
      return createElement(LogSheet, { activity: fern, date: today, mode: 'full', visible: true, onClose: () => {} });
    }
    function SkipSheet() {
      return createElement(LogSheet, { activity: fern, date: today, mode: 'skip', visible: true, onClose: () => {} });
    }
    appStore.setLog('fern', today, 'skip', { reason: 'other' });
    try {
      for (const [screen, field, button] of [[DaySheet, 'month.note', 'today.confirm'], [SkipSheet, 'today.reasonOther', 'today.confirmSkip']] as const) {
        const { html } = render(screen, 'android', 'en');
        expect(keyboardFrame(html)).toContain('data-behavior="padding"');
        // The field, then its button, before that view and the dialog close.
        const label = t(field, undefined, 'en').replace(/[()]/g, '\\$&');
        expect(html).toMatch(new RegExp(`<input aria-label="${label}"[\\s\\S]*>${t(button, undefined, 'en')}</span></button>[\\s\\S]*</div></dialog>$`));
      }
    } finally {
      appStore.setLog('fern', today, null);
    }
  });
});

describe('Stats', () => {
  const today = () => appStore.getState().today;
  /** The big number in the ring, as a screen reader hears it, followed by what it shows. */
  const ring = (html: string, label: string, shown: string) => new RegExp(`aria-label="${label}"[^>]*>${shown}</span>`).test(html);
  /** A daily activity that started `days` days ago. */
  const daily = (id: string, days: number) => appStore.upsertActivity({ ...newDraft(id, addDays(today(), -days)), name: id, reminder: null, freq: { type: 'daily' } });
  // The days of logs count every activity's, so the cases above leave nothing behind for these.
  const clear = () => {
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    for (const l of Object.values(appStore.getState().logs)) appStore.setLog(l.activityId, l.date, null);
  };
  beforeAll(clear);
  afterEach(clear);

  for (const lang of LANGS) {
    it(`with no activity, invites to create the first one, as Month does (TR-55, ${lang})`, () => {
      const { html, text } = render(Stats, 'ios', lang);
      expect(text).toContain(t('today.emptyTitle', undefined, lang));
      expect(pressables.map((p) => p.label)).toContain(t('editor.newTitle', undefined, lang));
      expect(text).not.toContain(t('stats.tooEarly', undefined, lang));
      expect(ring(html, t('stats.noData', undefined, lang), '–')).toBe(true);
    });
  }
  it('invites to create one with only archived activities too, and says it is too early once one is active', () => {
    appStore.upsertActivity({ ...newDraft('Gone', addDays(today(), -30)), name: 'Gone', reminder: null, archived: true });
    expect(render(Stats, 'android', 'en').text).toContain(t('today.emptyTitle', undefined, 'en'));
    daily('Walk', 3);
    const { text } = render(Stats, 'android', 'en');
    expect(text).toContain(t('stats.tooEarly', undefined, 'en'));
    expect(text).not.toContain(t('today.emptyTitle', undefined, 'en'));
    expect(pressables.map((p) => p.label)).not.toContain(t('editor.newTitle', undefined, 'en'));
  });

  it('shows no number before a week of logs, in calendar days from the first log, and the numbers from the seventh (TR-117)', () => {
    daily('Walk', 10);
    appStore.setLog('Walk', addDays(today(), -5), 'done'); // one log, and today the 6th day counting its own
    const early = render(Stats, 'ios', 'en');
    expect(ring(early.html, t('stats.noData', undefined, 'en'), '–')).toBe(true);
    expect(early.text).toContain(t('stats.tooEarly', undefined, 'en'));
    expect(early.text).not.toMatch(/\d%/);
    expect(early.text).not.toContain(t('stats.bestMonthValue', { month: '' }, 'en').trim());
    // A skip the day before starts the week a day earlier: today is its 7th day, with two days logged.
    appStore.setLog('Walk', addDays(today(), -6), 'skip');
    const week = render(Stats, 'ios', 'en');
    expect(week.text).not.toContain(t('stats.tooEarly', undefined, 'en'));
    expect(week.html).toMatch(/aria-label="(\d+)%"[^>]*>\1%<\/span>/);
    expect(week.text).toContain('Walk');
  });
  it("starts the week from no log of an archived activity (TR-117, TR-115)", () => {
    appStore.upsertActivity({ ...newDraft('Gone', addDays(today(), -60)), name: 'Gone', reminder: null, freq: { type: 'daily' }, archived: true, archivedOn: addDays(today(), -10) });
    for (let i = 11; i <= 30; i++) appStore.setLog('Gone', addDays(today(), -i), 'done');
    daily('Walk', 3);
    appStore.setLog('Walk', today(), 'done');
    const { html, text } = render(Stats, 'ios', 'en');
    expect(ring(html, t('stats.noData', undefined, 'en'), '–')).toBe(true);
    expect(text).toContain(t('stats.tooEarly', undefined, 'en'));
  });
  it('leaves out an activity archived before this month: the days since it was archived are not misses (TR-115)', () => {
    appStore.upsertActivity({ ...newDraft('Gone', addDays(today(), -60)), name: 'Gone', reminder: null, freq: { type: 'daily' }, archived: true, archivedOn: addDays(today(), -40) });
    for (let i = 41; i <= 48; i++) appStore.setLog('Gone', addDays(today(), -i), 'done');
    daily('Walk', 10);
    appStore.setLog('Walk', addDays(today(), -6), 'done'); // Walk's week of logs, which Gone's do not start
    appStore.setLog('Walk', today(), 'done');
    const { text } = render(Stats, 'ios', 'en');
    expect(text).toContain('Walk');
    expect(text).not.toContain('Gone');
  });
  it("draws the trend over the soft area of the theme's meter colour, its line in the kicker colour of each theme (TR-57, TR-147)", () => {
    daily('Walk', 21);
    for (let i = 0; i <= 21; i++) appStore.setLog('Walk', addDays(today(), -i), 'done');
    for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
      const { html } = render(Stats, 'ios', 'en', mode);
      const lines = [...html.matchAll(/<polyline points="[^"]+" fill="([^"]+)" stroke="([^"]+)"/g)].map((m) => [m[1], m[2]]);
      expect(lines, mode).toEqual([[rgba(th.meter, 0.12), 'none'], ['none', th.kicker]]);
    }
    expect(dark.kicker).toBe(accentRamp[400]); // the canvas's line, unchanged in the dark theme
    expect(dark.meter).toBe(accentRamp[500]); // and its area
  });
});

describe('Stats and Month leave archived activities out of every total (TR-115, TR-53, TR-55)', () => {
  // QA's October 2026: Train 1 of 1, TrendQA 7 of 7, Weekend 0 of 4 and PastBest 0 of 0, and TwoWeek, archived on the
  // 10th with 5 of 5. Stats counted TwoWeek and read 76 %; Month leaves it out and read 67 %.
  const ring = (html: string, pct: string) => new RegExp(`aria-label="${pct}"[^>]*>${pct}</span>`).test(html);
  const clear = () => {
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    for (const l of Object.values(appStore.getState().logs)) appStore.setLog(l.activityId, l.date, null);
  };
  const add = (id: string, start: string, freq: Activity['freq'], extra: Partial<Activity> = {}) =>
    appStore.upsertActivity({ ...newDraft(id, start), name: id, reminder: null, freq, ...extra });
  const doneOn = (id: string, days: string[]) => days.forEach((date) => appStore.setLog(id, date, 'done'));
  const at = (today: string) => {
    vi.setSystemTime(new Date(`${today}T12:00:00`));
    appStore.refreshToday();
  };
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    clear();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  afterEach(clear);

  function qaOctober() {
    at('2026-10-21');
    add('Train', '2026-10-21', { type: 'daily' });
    add('TrendQA', '2026-10-14', { type: 'daily' });
    add('Weekend', '2026-10-10', { type: 'weekdays', days: [6, 0] });
    add('PastBest', '2026-09-01', { type: 'daily' }, { end: '2026-09-30' });
    add('TwoWeek', '2026-10-01', { type: 'everyN', n: 2, anchor: 'calendar' }, { archived: true, archivedOn: '2026-10-10' });
    doneOn('Train', ['2026-10-21']);
    doneOn('TrendQA', ['14', '15', '16', '17', '18', '19', '20'].map((d) => `2026-10-${d}`));
    doneOn('TwoWeek', ['01', '03', '05', '07', '09'].map((d) => `2026-10-${d}`));
  }

  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`reads 67 % for October on Month and on Stats, and still lists TwoWeek with its own number (${os}, ${lang})`, () => {
        qaOctober();
        render(Month, os, lang);
        expect(pressables.map((p) => p.label)).toContain(`${t('month.overall', undefined, lang)}: 67%`);
        const { html, text } = render(Stats, os, lang);
        expect(ring(html, '67%')).toBe(true);
        expect(text).toContain(`TwoWeek · ${t('stats.archived', undefined, lang)} ${tCount('stats.times', 5, {}, lang)} 100%`);
        // The best month agrees with the big number.
        expect(text).toContain(t('stats.bestMonthValue', { month: monthNames(lang)[9] }, lang));
      });
    }
  }
  it('leaves an archived history out of the weekday pattern and the trend, and shows it once that activity is picked', () => {
    // Sunday 25 October: Walk was done every day this week; Gone, archived on the 18th, every day since 1 September.
    at('2026-10-25');
    add('Walk', '2026-10-19', { type: 'daily' });
    add('Gone', '2026-09-01', { type: 'daily' }, { archived: true, archivedOn: '2026-10-18' });
    doneOn('Walk', ['19', '20', '21', '22', '23', '24', '25'].map((d) => `2026-10-${d}`));
    for (let date = '2026-09-01'; date <= '2026-10-17'; date = addDays(date, 1)) appStore.setLog('Gone', date, 'done');
    const [best, worst] = [t('stats.bestDay', undefined, 'en').toUpperCase(), t('stats.worstDay', undefined, 'en').toUpperCase()];
    const all = render(Stats, 'ios', 'en');
    expect(ring(all.html, '100%')).toBe(true); // Walk's 7 of 7
    expect(all.text).toContain(`${best} – ${worst} –`);
    expect(all.text).toContain(t('stats.tooEarlyTrend', undefined, 'en'));
    route.params = { y: '2026', m: '10', activity: 'Gone', at: '1' };
    const gone = render(Stats, 'ios', 'en');
    expect(gone.text).not.toContain(`${best} – ${worst} –`);
    expect(gone.text).not.toContain(t('stats.tooEarlyTrend', undefined, 'en'));
    expect(gone.html).toContain('<polyline');
  });
});

describe("Stats' rows of minutes or an amount: the month's average (TR-44)", () => {
  // October 2026: Read is logged in pages, Guitar in minutes, and Walk, a check, keeps its row as it was.
  const clear = () => {
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    for (const l of Object.values(appStore.getState().logs)) appStore.setLog(l.activityId, l.date, null);
  };
  const add = (id: string, start: string, extra: Partial<Activity> = {}) =>
    appStore.upsertActivity({ ...newDraft(id, start), name: id, reminder: null, freq: { type: 'daily' }, ...extra });
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-21T12:00:00'));
    appStore.refreshToday();
    clear();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  afterEach(clear);

  function october(lang: Lang) {
    add('Read', '2026-10-01', { record: 'amount', unit: lang === 'es' ? 'páginas' : 'pages' });
    add('Guitar', '2026-10-14', { record: 'minutes' });
    add('Walk', '2026-10-14');
    appStore.setLog('Read', '2026-10-14', 'done', { value: 10 });
    appStore.setLog('Read', '2026-10-15', 'min', { value: 15 });
    appStore.setLog('Read', '2026-10-16', 'done'); // done with "No value"
    appStore.setLog('Read', '2026-10-17', 'skip');
    for (const [day, value] of [[14, 25], [15, 30], [16, 20]]) appStore.setLog('Guitar', `2026-10-${day}`, 'done', { value });
    // A check with a value from a backup still shows none.
    for (let day = 14; day <= 20; day++) appStore.setLog('Walk', `2026-10-${day}`, 'done', day === 14 ? { value: 3 } : {});
  }
  const shown = {
    en: ['Read 3 times · avg 12.5 pages 15%', 'Guitar 3 times · avg 25 min 43%', 'Walk 7 times 100%'],
    es: ['Read 3 veces · promedio 12,5 páginas 15%', 'Guitar 3 veces · promedio 25 min 43%', 'Walk 7 veces 100%'],
  };
  const heard = {
    en: ['Read, 3 times, average 12.5 pages, 15%', 'Guitar, 3 times, average 25 min, 43%', 'Walk, 7 times, 100%'],
    es: ['Read, 3 veces, promedio 12,5 páginas, 15%', 'Guitar, 3 veces, promedio 25 min, 43%', 'Walk, 7 veces, 100%'],
  };
  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`writes the average after how many times, with one decimal at most, and a screen reader hears it (${os}, ${lang})`, () => {
        october(lang);
        const { text } = render(Stats, os, lang);
        for (const row of shown[lang]) expect(text).toContain(row);
        expect(pressables.map((p) => p.label).filter((label) => /^(Read|Guitar|Walk),/.test(label))).toEqual(heard[lang]);
      });
    }
  }
  it('writes no average in a month with no value logged', () => {
    october('en');
    route.params = { y: '2026', m: '11', at: '1' };
    const { text } = render(Stats, 'ios', 'en');
    expect(text).toContain('Read 0 times –');
    expect(text).not.toContain('avg');
    expect(pressables.map((p) => p.label)).toContain('Read, 0 times');
  });
});

describe("Month in the cell style Settings → Appearance chose (TR-98)", () => {
  // The canvas's three styles, drawn by the one Cell from the one cellLook (src/ui/tokens.ts): A filled, the default,
  // B outlined, C dots. The choice rides on the theme, so the rows, the legend and the dimmed grid all follow it, and
  // nothing but the drawing changes: the same days, the same words, the same controls.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00')); // a Thursday
    appStore.refreshToday();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  beforeEach(() => {
    // Every other day from the 17th, sky: done on the 17th, the minimum on the 19th, skipped on the 21st, nothing on
    // the 23rd (missed) nor the 25th, due today the 27th and again on the 29th; and twice a week, amber.
    appStore.upsertActivity({ ...newDraft('walk', '2026-08-17'), name: 'Walk', color: 'sky', reminder: null, freq: { type: 'everyN', n: 2, anchor: 'calendar' } });
    appStore.upsertActivity({ ...newDraft('swim', '2026-08-17'), name: 'Swim', color: 'amber', reminder: null, freq: { type: 'perWeek', times: 2 } });
    appStore.setLog('walk', '2026-08-17', 'done');
    appStore.setLog('walk', '2026-08-19', 'min');
    appStore.setLog('walk', '2026-08-21', 'skip');
    shapes.on = true;
  });
  afterEach(() => {
    shapes.on = false;
    appStore.setCellStyle('filled');
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });

  /** The days of Walk's row and of Swim's whose state the cases read, with the state each shows. */
  const DAYS: [string, string, CellState][] = [
    ['Walk', '2026-08-17', 'done'], ['Walk', '2026-08-19', 'min'], ['Walk', '2026-08-21', 'skip'], ['Walk', '2026-08-23', 'missed'], ['Walk', '2026-08-27', 'pending'],
    ['Walk', '2026-08-29', 'future'], ['Walk', '2026-08-28', 'none'], ['Swim', '2026-08-27', 'flex'], ['Swim', '2026-08-29', 'flex-future'],
  ];
  /** A view's attributes, as the stubs write them out. */
  const attrs = (tag: string) => Object.fromEntries([...tag.matchAll(/ ([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  /** The box of the day `label` names: the view the cell's button holds. */
  const box = (html: string, label: string) => attrs(html.match(new RegExp(`<button aria-label="${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*><div([^>]*)>`))?.[1] ?? ' data-missing="1"');
  const dayLabel = (name: string, date: string, state: CellState, lang: Lang) => t('month.cellLabel', { name, date: formatShortDate(date, lang), state: t(`states.${state}`, undefined, lang) }, lang);
  /** What a box has to show for the look `cellLook` gives: its colours, its line and its corners, at Month's 9.5 points. */
  const drawnAs = (look: ReturnType<typeof cellLook>, size = 9.5) => ({
    'data-bg': look.fill,
    'data-border-color': look.line,
    'data-border-width': String(look.lineWidth),
    'data-border-radius': String(look.round ? size / 2 : 3),
    ...(look.dashed ? { 'data-border-style': 'dashed' } : {}),
  });

  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`draws each day in the chosen style, and the same days, words and controls in all three (${os}, ${lang})`, () => {
        const seen: Record<string, { labels: string[]; text: string }> = {};
        for (const style of CELL_STYLES) {
          appStore.setCellStyle(style);
          const { html, text } = render(Month, os, lang);
          seen[style] = { labels: pressables.map((p) => p.label), text };
          for (const [name, date, state] of DAYS) {
            const hue = name === 'Walk' ? dark.hues.sky : dark.hues.amber;
            const drawn = box(html, dayLabel(name, date, state, lang));
            expect(drawn, `${style} ${name} ${date} ${state}`).toMatchObject(drawnAs(cellLook(state, hue, dark, style)));
            if (!cellLook(state, hue, dark, style).dashed) expect(drawn, `${style} ${state}`).not.toHaveProperty('data-border-style');
            // Today keeps its ring in every style.
            expect(drawn['data-outline-color'], `${style} ${date}`).toBe(date === '2026-08-27' ? dark.kicker : undefined);
          }
        }
        expect(seen.outlined).toEqual(seen.filled);
        expect(seen.dots).toEqual(seen.filled);
        expect(seen.filled.labels).toContain(dayLabel('Walk', '2026-08-19', 'min', lang));
      });
    }
  }
  it('draws the default as build 1.0.1 did: squares with a 1-point line, a solid hue, a tint, a grey with its dash', () => {
    const { html } = render(Month, 'ios', 'en');
    const day = (date: string, state: CellState) => box(html, dayLabel('Walk', date, state, 'en'));
    const square = { 'data-border-width': '1', 'data-border-radius': '3' };
    expect(day('2026-08-17', 'done')).toEqual({ 'data-bg': activityColors.sky, 'data-border-color': 'transparent', ...square });
    expect(day('2026-08-19', 'min')).toEqual({ 'data-bg': rgba(activityColors.sky, 0.14), 'data-border-color': 'transparent', ...square });
    expect(day('2026-08-21', 'skip')).toEqual({ 'data-bg': neutral[900], 'data-border-color': 'transparent', ...square });
    expect(day('2026-08-23', 'missed')).toEqual({ 'data-bg': 'transparent', 'data-border-color': neutral[600], ...square });
    expect(day('2026-08-29', 'future')).toEqual({ 'data-bg': rgba(activityColors.sky, 0.14), 'data-border-color': 'transparent', ...square });
    expect(day('2026-08-28', 'none')).toEqual({ 'data-bg': 'transparent', 'data-border-color': rgba(neutral[800], 0.55), ...square });
    expect(box(html, dayLabel('Swim', '2026-08-29', 'flex-future', 'en'))).toEqual({ 'data-bg': rgba(activityColors.amber, 0.08), 'data-border-color': 'transparent', ...square });
  });
  it("draws the outlined style as the canvas's card 1c, in both themes: a done day filled in at 38 %, the minimum dashed, a skipped day outlined with its dash", () => {
    appStore.setCellStyle('outlined');
    for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
      const { html } = render(Month, 'android', 'en', mode);
      const day = (date: string, state: CellState) => box(html, dayLabel('Walk', date, state, 'en'));
      const sky = th.hues.sky;
      expect(day('2026-08-17', 'done'), mode).toEqual({ 'data-bg': rgba(sky, 0.38), 'data-border-color': sky, 'data-border-width': '1.5', 'data-border-radius': '3' });
      expect(day('2026-08-19', 'min'), mode).toEqual({ 'data-bg': 'transparent', 'data-border-color': sky, 'data-border-width': '1.5', 'data-border-style': 'dashed', 'data-border-radius': '3' });
      expect(day('2026-08-21', 'skip'), mode).toEqual({ 'data-bg': 'transparent', 'data-border-color': th.line, 'data-border-width': '1.5', 'data-border-radius': '3' });
      expect(day('2026-08-29', 'future'), mode).toEqual({ 'data-bg': 'transparent', 'data-border-color': rgba(sky, mode === 'dark' ? 0.45 : 0.75), 'data-border-width': '1', 'data-border-radius': '3' });
      // The minimum is its dashes here: no half is drawn in it. A skipped day keeps the dash across it.
      expect(html, mode).not.toContain(`<div data-bg="${sky}"`);
      expect(html.split(`<div data-bg="${th.faint}" data-border-radius="0.5"></div>`).length - 1, mode).toBe(2); // Walk's 21st and the legend's swatch
    }
  });
  it('draws the dots style in circles, the legend and the minimum\'s half with them', () => {
    appStore.setCellStyle('dots');
    const { html } = render(Month, 'ios', 'es');
    const circles = html.split('data-border-radius="4.75"').length - 1;
    expect(circles).toBe(31 * 2); // every day of both rows, at Month's 9.5 points
    expect(html.split('data-border-radius="5"').length - 1).toBe(6); // the legend's six swatches, at 10
    expect(html).not.toContain('data-border-radius="3"');
    expect(box(html, dayLabel('Walk', '2026-08-19', 'min', 'es'))).toMatchObject({ 'data-bg': rgba(activityColors.sky, 0.14), 'data-border-radius': '4.75' });
  });
  for (const style of CELL_STYLES) {
    it(`draws the legend's six swatches in the ${style} style, in the meter's colour`, () => {
      appStore.setCellStyle(style);
      const { html } = render(Month, 'android', 'en');
      for (const state of ['done', 'min', 'skip', 'pending', 'missed', 'none'] as const) {
        const swatch = attrs(html.match(new RegExp(`<div([^>]*)>(?:<div[^>]*></div>)*</div><span[^>]*>${t(`states.${state}`, undefined, 'en')}</span>`))?.[1] ?? ' data-missing="1"');
        expect(swatch, state).toMatchObject(drawnAs(cellLook(state, dark.meter, dark, style), 10));
      }
    });
  }
  it('draws the dimmed grid of a Month with no activity in the chosen style too (TR-73)', () => {
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    appStore.setCellStyle('outlined');
    const outlined = render(Month, 'ios', 'en').html;
    expect(outlined.split(`data-bg="${rgba(activityColors.sky, 0.38)}" data-border-color="${activityColors.sky}" data-border-width="1.5"`).length - 1).toBe(31);
    appStore.setCellStyle('dots');
    expect(render(Month, 'ios', 'en').html.split(`data-bg="${activityColors.teal}" data-border-color="transparent" data-border-width="1" data-border-radius="4.75"`).length - 1).toBe(31);
  });
  it('rings a focused done day of the outlined style in the text colour, where the accent could not be seen', () => {
    appStore.setCellStyle('outlined');
    focus.all = true;
    try {
      for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
        const day = (state: CellState) => render(() => createElement(Cell, { state, color: th.hues.sky, size: 9.5, accessibilityLabel: state, onPress: () => {} }), 'android', 'en', mode).html;
        expect(day('done'), mode).toContain(`data-outline-color="${th.text}"`);
        for (const state of ['min', 'skip', 'pending', 'missed', 'none'] as const) expect(day(state), `${mode} ${state}`).toContain(`data-outline-color="${th.accent}"`);
      }
    } finally {
      focus.all = false;
    }
  });
  it("hands the store's choice to the theme in the root layout, so every screen follows it (app/_layout.tsx)", () => {
    const layout = readFileSync(fileURLToPath(new URL('../../app/_layout.tsx', import.meta.url)), 'utf8');
    expect(layout).toMatch(/const cellStyle = useAppStore\(\(s\) => s\.cellStyle\);/);
    expect(layout).toMatch(/<ThemeProvider mode=\{themeMode\}[^>]*\bcellStyle=\{cellStyle\}/);
  });
});

describe('Every activity in one colour, when Settings → Appearance says so (TR-98)', () => {
  // The canvas's "mono": every activity drawn in Nocturne's accent, whatever colour it keeps. The choice rides on the
  // theme, and every screen asks activityColor (src/ui/tokens.ts), so Today, Month, Stats and Settings follow it.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00'));
    appStore.refreshToday();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  beforeEach(() => {
    appStore.upsertActivity({ ...newDraft('tea', '2026-08-10'), name: 'Tea', color: 'amber', reminder: null, freq: { type: 'daily' } });
    appStore.upsertActivity({ ...newDraft('swim', '2026-08-10'), name: 'Swim', color: 'teal', reminder: null, freq: { type: 'daily' } });
    appStore.upsertActivity({ ...newDraft('old', '2026-08-10'), name: 'Old', color: 'sky', reminder: null, archived: true, archivedOn: '2026-08-20' });
    for (let day = 10; day <= 27; day++) appStore.setLog('tea', `2026-08-${day}`, 'done');
    appStore.setLog('swim', '2026-08-27', 'min');
  });
  afterEach(() => {
    appStore.setAccentMode('activity');
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });

  /** Whether the markup draws anything in `hue`: the colour itself, or a tint of it. */
  const draws = (html: string, hue: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hue.slice(i, i + 2), 16));
    return html.includes(`"${hue}"`) || html.includes(`rgba(${r}, ${g}, ${b},`);
  };
  const SCREENS = { Today: () => Today, Month: () => Month, Stats: () => Stats, Settings: () => Settings } as const;

  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`draws Today, Month, Stats and Settings in the accent alone, with the words and the controls they had (${os}, ${lang})`, () => {
        for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
          for (const [name, screen] of Object.entries(SCREENS)) {
            const own = render(screen(), os, lang, mode);
            const ownLabels = pressables.map((p) => p.label);
            // Each in its own colour, as before: Tea's amber on every screen that draws it.
            if (name !== 'Settings') expect(draws(own.html, th.hues.amber), `${name} ${mode}`).toBe(true);
            appStore.setAccentMode('mono');
            const mono = render(screen(), os, lang, mode);
            for (const hue of [th.hues.amber, th.hues.teal, th.hues.sky]) expect(draws(mono.html, hue), `${name} ${mode} ${hue}`).toBe(false);
            if (name !== 'Settings') expect(draws(mono.html, th.hues.accent), `${name} ${mode}`).toBe(true);
            expect(mono.text, `${name} ${mode}`).toBe(own.text);
            expect(pressables.map((p) => p.label), `${name} ${mode}`).toEqual(ownLabels);
            appStore.setAccentMode('activity');
          }
        }
      });
    }
  }
  it("fills Today's done check, colours its tag and fills Month's done days in the accent, in both themes", () => {
    appStore.setAccentMode('mono');
    for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
      const today = render(Today, 'ios', 'en', mode).html;
      expect(today).toContain(`data-color="${th.hues.accent}">${t('states.done', undefined, 'en')}</span>`);
      expect(today).toContain(`data-bg="${th.hues.accent}"`); // Tea's check, done
      expect(today).toContain(`data-bg="${mix(th.bg, th.hues.accent, 0.06)}"`); // its row, the hue at 6 %
      const month = render(Month, 'android', 'en', mode).html;
      // Tea's 18 done days and the legend's swatch on the dark ground, where the meter is the same accent-500.
      expect(month.split(`data-bg="${th.hues.accent}"`).length - 1).toBeGreaterThanOrEqual(18);
      expect(month).toContain(`data-color="${th.hues.accent}">100%</span>`);
    }
  });
  it('draws the dimmed grid of a Month with no activity in the accent too (TR-73)', () => {
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    const cellsOf = (html: string, hue: string) => html.split(`data-bg="${hue}"`).length - 1;
    const own = render(Month, 'ios', 'en').html;
    expect([activityColors.sky, activityColors.amber, activityColors.teal].map((hue) => cellsOf(own, hue))).toEqual([31, 31, 31]);
    appStore.setAccentMode('mono');
    const mono = render(Month, 'ios', 'en').html;
    expect([activityColors.sky, activityColors.amber, activityColors.teal, activityColors.accent].map((hue) => cellsOf(mono, hue))).toEqual([0, 0, 0, 93]);
  });
  for (const lang of LANGS) {
    it(`still offers the four colours in the editor, and says there where to bring them back (${lang})`, () => {
      const note = t('editor.colorMono', { choice: t('settings.accentActivity', undefined, lang), where: `${t('tabs.settings', undefined, lang)} → ${t('settings.appearance', undefined, lang)} → ${t('settings.accentMode', undefined, lang)}` }, lang);
      expect(note).not.toMatch(/\{\w+\}/);
      const own = render(Editor, 'ios', lang);
      expect(own.text).not.toContain(note);
      appStore.setAccentMode('mono');
      for (const os of ['ios', 'android'] as const) {
        const mono = render(Editor, os, lang);
        expect(mono.text, os).toContain(note);
        // The swatches keep their own hues: the colour is the activity's, and comes back with the setting.
        for (const hue of Object.values(dark.hues)) expect(mono.html, `${os} ${hue}`).toContain(`data-bg="${hue}"`);
        expect(pressables.filter((p) => p.label.startsWith(t('editor.chooseColor', { name: '' }, lang)))).toHaveLength(4);
      }
    });
  }
  it("says it in the product's words, in both languages, with the labels Settings shows", () => {
    expect(t('editor.colorMono', { choice: 'Per activity', where: 'Settings → Appearance → Colors' }, 'en')).toBe('Every activity is drawn in one color now. To see this one, choose “Per activity” in Settings → Appearance → Colors.');
    expect(t('editor.colorMono', { choice: 'Por actividad', where: 'Ajustes → Apariencia → Colores' }, 'es')).toBe('Ahora todas las actividades se dibujan en un solo color. Para ver este, elige «Por actividad» en Ajustes → Apariencia → Colores.');
  });
  it("leaves the onboarding's two circles in the canvas's sky, which is no activity's colour", () => {
    appStore.setAccentMode('mono');
    expect(render(Onboarding, 'ios', 'en').html).toContain(`data-bg="${activityColors.sky}"`);
  });
  it("hands the store's choice to the theme in the root layout (app/_layout.tsx)", () => {
    const layout = readFileSync(fileURLToPath(new URL('../../app/_layout.tsx', import.meta.url)), 'utf8');
    expect(layout).toMatch(/const accentMode = useAppStore\(\(s\) => s\.accentMode\);/);
    expect(layout).toMatch(/<ThemeProvider mode=\{themeMode\}[^>]*\baccentMode=\{accentMode\}/);
  });
});

describe('Today as blocks, when Settings → Appearance says so (TR-98)', () => {
  // The canvas's "Bloques" (1f): the day's ring over tiles two across, each with its name, its line, its check and the
  // words "Min" and "Skip". Everything a row does, a tile does, with the same handlers: the list stays the default.
  const DAY = '2026-08-27';
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${DAY}T12:00:00`)); // a Thursday
    appStore.refreshToday();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  beforeEach(() => {
    appStore.upsertActivity({ ...newDraft('tea', '2026-08-10'), name: 'Tea', color: 'amber', minimal: 'One sip', reminder: null, freq: { type: 'daily' } });
    appStore.upsertActivity({ ...newDraft('read', '2026-08-10'), name: 'Read', color: 'sky', record: 'amount', unit: 'pages', reminder: null, freq: { type: 'daily' } });
    appStore.upsertActivity({ ...newDraft('swim', '2026-08-10'), name: 'Swim', color: 'teal', reminder: null, freq: { type: 'perWeek', times: 2 } });
    // Every 2 days from yesterday: not due today, so it is "Coming up".
    appStore.upsertActivity({ ...newDraft('later', '2026-08-26'), name: 'Later', reminder: null, freq: { type: 'everyN', n: 2, anchor: 'calendar' } });
  });
  afterEach(() => {
    shapes.on = false;
    appStore.setTodayLayout('list');
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    vi.restoreAllMocks();
  });
  const stateOf = (id: string) => logLookup(appStore.getState().logs)(id, DAY);
  const blocks = (os: 'ios' | 'android', lang: Lang, mode: ThemeMode = 'dark') => {
    appStore.setTodayLayout('blocks');
    return render(Today, os, lang, mode);
  };
  const list = (os: 'ios' | 'android', lang: Lang) => {
    appStore.setTodayLayout('list');
    return render(Today, os, lang);
  };
  /** The tile actions' names for a screen reader, which a row does not have. */
  const tileActions = (lang: Lang) => ['Tea', 'Read', 'Swim'].flatMap((name) => [t('today.tileMinimum', { name }, lang), t('today.tileSkip', { name }, lang)]);
  const ring = /<div data-important-for-accessibility="no-hide-descendants" data-elements-hidden="true"><div><svg data-width="\d+">/;

  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`draws the day's ring and a tile per activity due, with the name, the line and the check a row has (${os}, ${lang})`, () => {
        const row = list(os, lang);
        const rowControls = pressables.map((p) => ({ label: p.label, hint: p.hint, testID: p.testID, actions: p.actions.map((a) => a.name) }));
        expect(row.html).not.toMatch(ring);
        const tile = blocks(os, lang);
        const tileControls = pressables.map((p) => ({ label: p.label, hint: p.hint, testID: p.testID, actions: p.actions.map((a) => a.name) }));
        // The ring: how many are done of how many, and the canvas's word under it. A screen reader skips it, since the
        // line above it says so in words.
        expect(tile.html).toMatch(ring);
        expect(tile.text).toContain(`${t('today.doneOf', { done: 0, total: 3 }, lang)} 0 /3 ${t('today.doneWord', undefined, lang)}`);
        // Every control of the list is there, named as it was, with its test id; a tile adds its two words.
        const added = tileActions(lang);
        expect(tileControls.filter((c) => !added.includes(c.label)).sort((a, b) => a.label.localeCompare(b.label))).toEqual([...rowControls].sort((a, b) => a.label.localeCompare(b.label)));
        expect(tileControls.filter((c) => added.includes(c.label)).map((c) => [c.label, c.testID])).toEqual([
          [added[0], 'tile-min-tea'], [added[1], 'tile-skip-tea'], [added[2], 'tile-min-read'], [added[3], 'tile-skip-read'], [added[4], 'tile-min-swim'], [added[5], 'tile-skip-swim'],
        ]);
        expect(tileControls.filter((c) => c.testID?.startsWith('check-') || c.testID?.startsWith('row-')).map((c) => c.testID)).toEqual(['row-tea', 'check-tea', 'row-read', 'check-read', 'row-swim', 'check-swim']);
        // The words under each check, as the canvas writes them, and the hint that names them where a row's names its swipe.
        const [min, skip] = [t('today.minShort', undefined, lang), t('today.skip', undefined, lang)];
        expect(tile.text.split(` ${min} ${skip}`).length - 1).toBe(3);
        expect(tile.text).toContain(t('today.hintBlocks', { min, skip }, lang));
        expect(tile.text).not.toContain(t('today.hint', undefined, lang));
        expect(row.text).toContain(t('today.hint', undefined, lang));
        // The line under each name is the row's: the frequency, the week's count, the minimum.
        expect(tile.text).toContain(`Tea ${freqLabel({ type: 'daily' }, lang)} · ${t('today.minPrefix', { text: 'One sip' }, lang)}`);
        expect(tile.text).toContain(`Swim ${t('today.thisWeek', { done: 0, times: 2 }, lang)}`);
        // "Coming up" stays under the tiles.
        expect(tile.text).toContain(`${t('today.comingUp', undefined, lang).toUpperCase()} Later ${t('dates.tomorrow', undefined, lang)}`);
      });
      it(`marks done with a tap on a tile's check, the minimum with a hold or with "Min", and asks how much where a row does (${os}, ${lang})`, () => {
        const pop = vi.spyOn(reactNativeStub.Animated, 'sequence');
        blocks(os, lang);
        press(t('today.markDone', { name: 'Tea' }, lang));
        expect(stateOf('tea')).toBe('done');
        blocks(os, lang);
        press(t('today.undo', { name: 'Tea' }, lang)); // a second tap undoes, quietly
        expect(stateOf('tea')).toBeNull();
        blocks(os, lang);
        longPress(t('today.markDone', { name: 'Tea' }, lang));
        expect(stateOf('tea')).toBe('min');
        blocks(os, lang);
        press(t('today.tileMinimum', { name: 'Swim' }, lang));
        expect(stateOf('swim')).toBe('min');
        // Done, the minimum and the minimum again: the canvas's pop and the light haptic each time, and none for the undo.
        expect(haptics.played).toEqual(Array(3).fill(FEEL.done[os]));
        expect(pop).toHaveBeenCalledTimes(3);
        // Read is logged as an amount: its check opens the value sheet, and logs nothing by itself.
        blocks(os, lang);
        press(t('today.markDone', { name: 'Read' }, lang));
        expect(stateOf('read')).toBeNull();
        // A screen reader finds the minimum and the skip among the check's actions, as on a row.
        accessibilityAction(t('today.markDone', { name: 'Read' }, lang), 'minimum');
        expect(stateOf('read')).toBe('min');
        expect(pressables.find((p) => p.testID === 'check-read')?.actions).toEqual([{ name: 'minimum', label: t('today.didMinimum', undefined, lang) }, { name: 'skip', label: t('today.skip', undefined, lang) }]);
      });
    }
  }
  it('counts in the ring and the bar what the tiles log', () => {
    appStore.setLog('tea', DAY, 'done');
    appStore.setLog('swim', DAY, 'min');
    appStore.setLog('read', DAY, 'skip');
    const { text } = blocks('ios', 'en');
    expect(text).toContain('2 of 3 done 2 /3 done');
  });
  it('sends the events a row sends: "complete" for the check and "minimum" for Min, with the frequency type alone', () => {
    const events: [string, unknown][] = [];
    setAnalyticsSink({ track: (event, props) => { events.push([event, props]); } });
    try {
      blocks('android', 'en');
      press('Tea: mark as done');
      press('Swim: log the minimum');
      expect(events).toEqual([['complete', { type: 'daily' }], ['minimum', { type: 'perWeek' }]]);
    } finally {
      setAnalyticsSink({ track: () => {} });
    }
  });
  for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
    it(`draws a tile logged, skipped or pointed out as the canvas does, in its colour (${mode})`, () => {
      shapes.on = true;
      appStore.setLog('tea', DAY, 'done');
      appStore.setLog('swim', DAY, 'min');
      appStore.setLog('read', DAY, 'skip');
      const { html, text } = blocks('ios', 'en', mode);
      /** The tile that holds the row control `label`: the view just round it. */
      const tile = (label: string) => html.match(new RegExp(`<div([^>]*)><button aria-label="${label}"`))?.[1] ?? '';
      const [amber, teal] = [th.hues.amber, th.hues.teal];
      // Done and the minimum: the colour at 45 % on the border and at 6 % on the ground.
      expect(tile('Tea, Every day')).toContain(`data-bg="${mix(th.bg, amber, 0.06)}"`);
      expect(tile('Tea, Every day')).toContain(`data-border-color="${rgba(amber, 0.45)}"`);
      expect(tile('Swim, 1 of 2 this week, you choose when')).toContain(`data-border-color="${rgba(teal, 0.45)}"`);
      expect(tile('Tea, Every day')).toContain('data-border-radius="12"');
      // The checks: filled, the bottom half, and a skipped one dashed in the faint grey, each 44 across.
      expect(html).toContain(`data-bg="${amber}" data-border-color="${amber}" data-border-width="1.5" data-border-radius="22"`);
      expect(html).toContain(`data-bg="transparent" data-border-color="${teal}" data-border-width="1.5" data-border-radius="22"><div data-bg="${teal}"></div>`);
      expect(html).toContain(`data-bg="transparent" data-border-color="${th.faint}" data-border-width="1.5" data-border-style="dashed" data-border-radius="22"`);
      // A skipped tile fades as a skipped row does, its line saying when the next one is and how to undo, never cut off.
      expect(tile('Read, the next one is tomorrow')).toContain(`data-bg="${th.bg}"`);
      expect(html).toMatch(/<button aria-label="Read, the next one is tomorrow" role="button"[^>]* data-opacity="0.55"/);
      expect(html).toMatch(/<div data-opacity="0.55"><button aria-label="Read: log the minimum"/); // its two words fade with it
      expect(html).toMatch(/<span data-color="[^"]+">the next one is tomorrow · tap the circle to undo<\/span>/);
      expect(text).not.toContain('SKIP'); // no swipe, so no label under the tile
      // Pointed out by a reminder (TR-152): the whole colour on the border, 12 % of it on the ground, and no other tile.
      route.params = { focus: 'swim' };
      const pointed = blocks('android', 'en', mode).html;
      const pointedTile = pointed.match(/<div([^>]*)><button aria-label="Swim, 1 of 2 this week, you choose when"/)?.[1] ?? '';
      expect(pointedTile).toContain(`data-bg="${mix(th.bg, teal, 0.12)}"`);
      expect(pointedTile).toContain(`data-border-color="${teal}"`);
      expect(pointed.split(`data-bg="${mix(th.bg, teal, 0.12)}"`)).toHaveLength(2);
    });
  }
  it("gives a tile's check the row's 48-point target round its 44-point circle, and each of its two words 44 points and half the tile", () => {
    blocks('android', 'en');
    expect(pressables.find((p) => p.testID === 'check-tea')?.style).toMatchObject({ width: 48, height: 48, margin: -2, alignSelf: 'center' });
    const [min, skip] = ['tile-min-tea', 'tile-skip-tea'].map((id) => pressables.find((p) => p.testID === id)?.style);
    expect(min).toMatchObject({ flex: 1, minHeight: 44, alignItems: 'flex-end' });
    expect(skip).toMatchObject({ flex: 1, minHeight: 44, alignItems: 'flex-start' });
    // The list's check stays as TR-130 left it.
    list('android', 'en');
    expect(pressables.find((p) => p.testID === 'check-tea')?.style).toMatchObject({ width: 48, height: 48, margin: -4 });
    expect(pressables.find((p) => p.testID === 'check-tea')?.style).not.toHaveProperty('alignSelf');
  });
  it('turns the two words the accent text pressed or hovered, rings them under keyboard focus, and tints the tile from its name', () => {
    pointer.pressed = true;
    focus.all = true;
    try {
      const { html } = blocks('ios', 'en');
      for (const word of ['Min', 'Skip']) expect(html, word).toContain(`data-color="${dark.accentText}">${word}</span>`);
      expect(pressables.find((p) => p.testID === 'tile-min-tea')?.style).toMatchObject({ outlineColor: dark.accent, outlineOffset: -2 });
      expect(html).toContain(`data-bg="${mix(dark.bg, dark.text, 0.14)}"`); // the tile's ground, a secondary control's pressed tint mixed in
    } finally {
      pointer.pressed = false;
      focus.all = false;
    }
    const rest = blocks('ios', 'en').html;
    expect(rest).toContain(`data-color="${dark.subtle}">Min</span>`);
    expect(rest).toContain(`data-color="${dark.faint}">Skip</span>`);
  });
  it('opens the skip sheet from "Skip" and the menu from the name, as a row does (app/(tabs)/index.tsx)', () => {
    // A static render cannot open a sheet: the screen's own code says which one each control asks for.
    const screen = readFileSync(fileURLToPath(new URL('../../app/(tabs)/index.tsx', import.meta.url)), 'utf8');
    expect(screen).toMatch(/<TileAction testID=\{`tile-skip-\$\{a\.id\}`\}[^>]*onPress=\{\(\) => setSheet\('skip'\)\} \/>/);
    expect(screen).toMatch(/<TileAction testID=\{`tile-min-\$\{a\.id\}`\}[^>]*onPress=\{minimum\} \/>/);
    // One check and one set of sheets, drawn in the row and in the tile alike.
    expect(screen.split('testID={`check-${a.id}`}')).toHaveLength(2);
    expect(screen.split('{checkButton}')).toHaveLength(3);
    expect(screen.split('{sheets}')).toHaveLength(3);
    expect(screen.split('testID="row-menu-minimum"')).toHaveLength(2);
    expect(screen.split("testID={`row-${a.id}`}\n          onPress={() => setSheet('menu')}")).toHaveLength(2); // the tile's name
  });
  for (const lang of LANGS) {
    it(`shows what the list shows when nothing is due: the free day, or the invitation with no activity (${lang})`, () => {
      for (const id of ['tea', 'read', 'swim']) appStore.deleteActivity(id);
      const free = list('ios', lang).text;
      expect(free).toContain(t('today.freeDayBody', undefined, lang));
      const freeBlocks = blocks('ios', lang);
      expect(freeBlocks.text).toBe(free);
      expect(freeBlocks.html).not.toMatch(ring);
      appStore.deleteActivity('later');
      const empty = list('android', lang).text;
      expect(empty).toContain(t('today.emptyTitle', undefined, lang));
      expect(blocks('android', lang).text).toBe(empty);
    });
  }
  it('lays three tiles out two across, the last one keeping its half of the row', () => {
    const { html } = blocks('ios', 'en');
    // A row of tiles is a view holding two of them, or one and an empty half.
    const names = [...html.matchAll(/<button aria-label="(Tea|Read|Swim), [^"]*"/g)].map((m) => m[1]);
    expect(names).toEqual(['Tea', 'Read', 'Swim']);
    expect(html).toContain(`${t('today.skip', undefined, 'en')}</span></button></div></div><div></div></div>`); // Swim's row ends with the empty half
  });
  it('gives the empty half the sides of a tile, so a last tile on its own is as wide as the ones above it', () => {
    // A view sharing a row starts from its line and its padding, and the room left is split evenly: an empty half
    // with neither left Regar plantas 11 points wider than Leer and Tratamiento above it (iOS 26.5 simulator,
    // 2026-12-02). No static render shows a width, so this reads the two styles: what each starts from is the same.
    const source = readFileSync('app/(tabs)/index.tsx', 'utf8');
    const constant = (name: string) => Number(source.match(new RegExp(`^const ${name} = (\\d+);$`, 'm'))?.[1]);
    const style = (name: string) => source.match(new RegExp(`^  ${name}: \\{([^}]*)\\},$`, 'm'))?.[1] ?? '';
    expect([constant('TILE_LINE'), constant('TILE_PAD')]).toEqual([1, 10]); // the canvas's tile
    expect(style('tile')).toContain('flex: 1, borderWidth: TILE_LINE,');
    expect(style('tile')).toContain('paddingHorizontal: TILE_PAD,');
    expect(style('tileSpace')).toBe(' flex: 1, paddingHorizontal: TILE_PAD + TILE_LINE ');
  });
  it('says the new words in the product voice, in both languages', () => {
    expect([t('today.doneWord', undefined, 'en'), t('today.minShort', undefined, 'en'), t('today.tileMinimum', { name: 'Tea' }, 'en'), t('today.tileSkip', { name: 'Tea' }, 'en')]).toEqual(['done', 'Min', 'Tea: log the minimum', 'Tea: skip today']);
    expect([t('today.doneWord', undefined, 'es'), t('today.minShort', undefined, 'es'), t('today.tileMinimum', { name: 'Té' }, 'es'), t('today.tileSkip', { name: 'Té' }, 'es')]).toEqual(['hechas', 'Mín', 'Té: registrar la mínima', 'Té: omitir hoy']);
    expect(t('today.hintBlocks', { min: 'Min', skip: 'Skip' }, 'en')).toBe('Tap the circle to complete · “Min” for the minimum · “Skip” to skip today');
    expect(t('today.hintBlocks', { min: 'Mín', skip: 'Omitir' }, 'es')).toBe('Toca el círculo para completar · «Mín» para la mínima · «Omitir» para omitir hoy');
  });
});

describe("Settings' Appearance group (TR-98)", () => {
  // The canvas's three variations as settings: the cell style, Today's layout and the colours. Each starts as the app
  // has always drawn and applies at once. The group sits under the rows Settings had, so none of them moves.
  afterEach(() => {
    shapes.on = false;
    appStore.setCellStyle('filled');
    appStore.setTodayLayout('list');
    appStore.setAccentMode('activity');
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  const CHOICES = [
    { row: 'settings.cellStyle', id: 'settings-cells', options: [['filled', 'settings.cellFilled'], ['outlined', 'settings.cellOutlined'], ['dots', 'settings.cellDots']], read: () => appStore.getState().cellStyle },
    { row: 'settings.todayLayout', id: 'settings-today', options: [['list', 'settings.todayList'], ['blocks', 'settings.todayBlocks']], read: () => appStore.getState().todayLayout },
    { row: 'settings.accentMode', id: 'settings-colors', options: [['activity', 'settings.accentActivity'], ['mono', 'settings.accentMono']], read: () => appStore.getState().accentMode },
  ] as const;
  /** Whether the option labelled `label` is drawn chosen. */
  const chosen = (html: string, label: string) => new RegExp(`<button role="radio" aria-selected="true"[^>]*><span[^>]*>${label}</span></button>`).test(html);

  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      const say = (key: string) => t(key, undefined, lang);
      it(`offers the three choices under the rows Settings had, each on what the app draws today (${os}, ${lang})`, () => {
        appStore.upsertActivity({ ...newDraft('old', appStore.getState().today), name: 'Old', archived: true, archivedOn: appStore.getState().today });
        const { html, text } = render(Settings, os, lang);
        for (const { row, id, options } of CHOICES) {
          const labels = options.map(([, key]) => say(key));
          expect(text).toContain(`${say(row)} ${labels.join(' ')}`);
          expect(chosen(html, labels[0]), labels[0]).toBe(true); // the first of each is the default
          for (const other of labels.slice(1)) expect(chosen(html, other), other).toBe(false);
          expect(pressables.filter((p) => p.testID?.startsWith(`${id}-`)).map((p) => [p.testID, p.label])).toEqual(options.map(([value, key]) => [`${id}-${value}`, say(key)]));
        }
        // Under "Delete all data", over Archived and the footer; every control the screen had comes before the group's.
        const at = (words: string) => text.indexOf(words);
        expect(at(say('settings.deleteAll'))).toBeLessThan(at(say('settings.appearance')));
        expect(at(say('settings.appearance'))).toBeLessThan(at(say('settings.cellStyle')));
        expect(at(say('settings.accentMono'))).toBeLessThan(at(say('settings.archivedTitle')));
        expect(at(say('settings.archivedTitle'))).toBeLessThan(at(say('settings.localData')));
        const ids = pressables.map((p) => p.testID);
        expect(ids.indexOf('settings-delete-all')).toBeLessThan(ids.indexOf('settings-cells-filled'));
        expect(ids.slice(ids.indexOf('settings-cells-filled')).filter(Boolean)).toHaveLength(7); // the group's seven options, the last test ids of the screen
        // It is no Pro feature: its words say nothing about paying (on Android the Pro card, further down, still does).
        for (const { row, options } of CHOICES) for (const key of [row, ...options.map(([, k]) => k), 'settings.appearance']) expect(say(key), key).not.toMatch(PURCHASE_WORDS);
        if (os === 'ios') expect(text).not.toMatch(PURCHASE_WORDS);
      });
      it(`applies each choice at once and keeps it, changing nothing else (${os}, ${lang})`, async () => {
        appStore.upsertActivity({ ...newDraft('walk', appStore.getState().today), name: 'Walk' });
        await appStore.setLog('walk', appStore.getState().today, 'done');
        const before = appStore.getState();
        for (const { options, read } of CHOICES) {
          for (const [value, key] of [...options.slice(1), options[0]]) {
            render(Settings, os, lang);
            press(say(key));
            expect(read()).toBe(value);
            expect(chosen(render(Settings, os, lang).html, say(key)), key).toBe(true);
          }
        }
        await settle();
        // Back on the defaults: the store is what it was, to the last field, and no screen was opened or closed.
        const { activities, logs, ...settings } = appStore.getState();
        expect(activities).toBe(before.activities);
        expect(logs).toBe(before.logs);
        expect(settings).toEqual({ ...before, activities: undefined, logs: undefined });
        expect([route.navigated, route.pushed, route.replaced, route.dismissedTo, route.backs]).toEqual([[], [], [], [], 0]);
      });
    }
  }
  it("draws the canvas's sample of days over the choices, in the cell style and the colours chosen, where a screen reader skips it", () => {
    shapes.on = true;
    /** The sample: the nine cells inside the view a screen reader skips. */
    const sample = (mode: ThemeMode = 'dark') => {
      const { html } = render(Settings, 'android', 'en', mode);
      const strip = html.match(/<div data-important-for-accessibility="no-hide-descendants" data-elements-hidden="true"[^>]*>(.*?)<\/div><div data-min-height/)?.[1] ?? '';
      return [...strip.matchAll(/<div((?: data-[\w-]+="[^"]*")+)>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/ ([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]))).filter((cell) => 'data-border-width' in cell && cell['data-border-radius'] !== '0.5');
    };
    const sky = activityColors.sky;
    const filled = sample();
    expect(filled).toHaveLength(9);
    // Done, done, the minimum, done, skipped, done, a day to do, an off day, and today with its ring: the canvas's card.
    expect(filled.map((c) => c['data-bg'])).toEqual([sky, sky, rgba(sky, 0.14), sky, neutral[900], sky, rgba(sky, 0.14), 'transparent', rgba(sky, 0.14)]);
    expect(filled.map((c) => c['data-border-radius'])).toEqual(Array(9).fill('5'));
    expect(filled.map((c) => c['data-outline-color'])).toEqual([...Array(8).fill(undefined), dark.kicker]);
    appStore.setCellStyle('dots');
    expect(sample().map((c) => c['data-border-radius'])).toEqual(Array(9).fill('8'));
    appStore.setCellStyle('outlined');
    expect(sample().map((c) => [c['data-bg'], c['data-border-width'], c['data-border-style']])).toEqual([
      [rgba(sky, 0.38), '1.5', undefined], [rgba(sky, 0.38), '1.5', undefined], ['transparent', '1.5', 'dashed'], [rgba(sky, 0.38), '1.5', undefined], ['transparent', '1.5', undefined],
      [rgba(sky, 0.38), '1.5', undefined], ['transparent', '1', undefined], ['transparent', '1', undefined], ['transparent', '1', undefined],
    ]);
    appStore.setCellStyle('filled');
    appStore.setAccentMode('mono');
    expect(sample().map((c) => c['data-bg']).slice(0, 2)).toEqual([activityColors.accent, activityColors.accent]);
    expect(sample('light')[0]['data-bg']).toBe(light.hues.accent);
    // It takes no tap.
    expect(pressables.filter((p) => !p.label)).toEqual([]);
  });
  it('names the rows and their options in the product voice, in both languages, with no jargon', () => {
    const words = (lang: Lang) => ['appearance', 'cellStyle', 'cellFilled', 'cellOutlined', 'cellDots', 'todayLayout', 'todayList', 'todayBlocks', 'accentMode', 'accentActivity', 'accentMono'].map((key) => t(`settings.${key}`, undefined, lang));
    expect(words('en')).toEqual(['Appearance', 'Cells', 'Filled', 'Outlined', 'Dots', 'Today', 'List', 'Blocks', 'Colors', 'Per activity', 'One color']);
    expect(words('es')).toEqual(['Apariencia', 'Celdas', 'Relleno', 'Delineado', 'Puntos', 'Hoy', 'Lista', 'Bloques', 'Colores', 'Por actividad', 'Uno solo']);
    for (const lang of LANGS) for (const word of words(lang)) expect(word, word).not.toMatch(/accent|mono|variant|layout|acento|variante|anchored|anclad/i);
  });
  it("changes what Month and Today draw from Settings' own controls", () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00'));
    appStore.refreshToday();
    try {
      appStore.upsertActivity({ ...newDraft('tea', '2026-08-20'), name: 'Tea', color: 'amber', reminder: null, freq: { type: 'daily' } });
      appStore.setLog('tea', '2026-08-26', 'done');
      shapes.on = true;
      const done = () => render(Month, 'ios', 'en').html.match(/<button aria-label="Tea, Aug 26: done"[^>]*><div([^>]*)>/)?.[1] ?? '';
      expect(done()).toBe(` data-bg="${activityColors.amber}" data-border-color="transparent" data-border-width="1" data-border-radius="3"`);
      render(Settings, 'ios', 'en');
      press('Dots');
      press('One color');
      press('Blocks');
      expect(done()).toBe(` data-bg="${activityColors.accent}" data-border-color="transparent" data-border-width="1" data-border-radius="4.75"`);
      expect(render(Today, 'ios', 'en').text).toContain('0 of 1 done 0 /1 done');
      expect(pressables.some((p) => p.testID === 'tile-min-tea')).toBe(true);
    } finally {
      vi.useRealTimers();
      appStore.refreshToday();
    }
  });
});

describe('The conversational editor, where its experiment is on (TR-98)', () => {
  // The canvas's 1h: the activity as a sentence, each blank a picker. It is behind one flag, off in every store build
  // (src/store/experiments.ts); here a case turns it on. It fills the editor's own draft, so Create validates and
  // saves what the form would, and a switch over it goes back to the form.
  const today = () => appStore.getState().today;
  const events: [string, unknown][] = [];
  beforeAll(() => setAnalyticsSink({ track: (event, props) => { events.push([event, props]); } }));
  afterAll(() => setAnalyticsSink({ track: () => {} }));
  beforeEach(() => { notifications.granted = true; });
  afterEach(() => {
    experiment.editor = 'form';
    events.length = 0;
    hideToast();
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  /** The editor as a new activity opens it with the experiment on. */
  const sentence = (os: 'ios' | 'android', lang: Lang, mode: ThemeMode = 'dark') => {
    experiment.editor = 'conversation';
    return render(Editor, os, lang, mode);
  };
  /** The text of a screen with its punctuation back on the word before it, as it reads. */
  const reads = (text: string) => text.replace(/ ([,.])/g, '$1');
  const BLANK_IDS = BLANKS.map((b) => `sentence-${b}`);

  it('is off in a store build: a new activity opens in the form, with no switch and no sentence', () => {
    for (const lang of LANGS) {
      const { html, text } = render(Editor, 'ios', lang);
      expect(text).toContain(t('editor.icon', undefined, lang).toUpperCase());
      // No switch: neither of its two options is a control of the screen ("Form" alone is in "Format YYYY-MM-DD").
      for (const key of ['conversation.asSentence', 'conversation.asForm']) expect(html, key).not.toMatch(new RegExp(`<button role="radio"[^>]*><span[^>]*>${t(key, undefined, lang)}</span>`));
      expect(text).not.toContain(t('conversation.asSentence', undefined, lang));
      expect(pressables.filter((p) => p.testID?.startsWith('sentence-'))).toEqual([]);
    }
  });
  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`writes a new activity as the canvas's sentence, a blank for the name, the frequency, a missed day and the minimum (${os}, ${lang})`, () => {
        route.params = { name: 'Meditate' };
        const { html, text } = sentence(os, lang);
        const draft = { ...newDraft('x', today()), name: 'Meditate' };
        expect(reads(text)).toContain(sentenceText(draft, lang));
        expect(sentenceText(draft, lang)).toBe({
          en: 'I want to Meditate every 2 days, following the calendar. On a bad day, something small is enough.',
          es: 'Quiero Meditate cada 2 días, siguiendo el calendario. En un día malo me vale con algo pequeño.',
        }[lang]);
        // Each blank is a button named as the form names its field, with what it holds.
        const say = (key: string) => t(key, undefined, lang);
        expect(pressables.filter((p) => p.testID && BLANK_IDS.includes(p.testID)).map((p) => [p.testID, p.label])).toEqual([
          ['sentence-name', `${say('editor.name')}: Meditate`],
          ['sentence-frequency', `${say('editor.frequency')}: ${say('conversation.freqEveryN').replace('{n}', '2')}`],
          ['sentence-anchor', `${say('anchor.title')}: ${say('conversation.anchorCalendar')}`],
          ['sentence-minimal', `${say('editor.minimal')}: ${say('conversation.minimalBlank')}`],
        ]);
        // The words between them are for the eye: a screen reader skips them, on both platforms.
        const first = { en: 'I', es: 'Quiero' }[lang];
        expect(html).toContain(`<span data-important-for-accessibility="no" data-elements-hidden="true" data-color="${dark.muted}">${first}</span>`);
        // The canvas's look: the frequency and the missed day on the accent tint, the name in the text colour, an
        // empty blank in the faint grey.
        expect(html).toContain(`<div data-bg="${dark.accentTint}"><span data-color="${dark.onAccentTint}">${say('conversation.anchorCalendar')}</span></div>`);
        expect(html).toContain(`<span data-color="${dark.text}">Meditate</span><div data-bg="${dark.meter}"></div>`);
        expect(html).toContain(`<span data-color="${dark.faint}">${say('conversation.minimalBlank')}</span><div data-border-color="${dark.subtle}"></div>`);
        // The switch over it, on the sentence; the canvas's three shortcuts under it, the draft's own lit.
        expect(html).toMatch(new RegExp(`<button role="radio" aria-selected="true"[^>]*><span[^>]*>${say('conversation.asSentence')}</span></button><button role="radio" aria-selected="false"[^>]*><span[^>]*>${say('conversation.asForm')}</span></button>`));
        expect(pressables.filter((p) => p.testID?.startsWith('sentence-preset-')).map((p) => [p.testID, p.label])).toEqual([
          ['sentence-preset-everyOtherDay', say('presets.everyOtherDay')], ['sentence-preset-threePerWeek', say('presets.threePerWeek')], ['sentence-preset-mwf', say('presets.mwf')],
        ]);
        expect(html).toMatch(new RegExp(`<button aria-label="${say('presets.everyOtherDay')}" role="button" aria-selected="true"`));
        // What the plan asks of any editor: the days it is due show before saving. And the one Create.
        expect(text).toContain(t('editor.preview', { month: monthNames(lang)[parseKey(today()).m - 1].toUpperCase() }, lang));
        expect(pressables.filter((p) => p.testID === 'editor-save').map((p) => p.label)).toEqual([say('editor.create')]);
        // The form's own fields are not drawn: they are a switch away.
        for (const key of ['editor.icon', 'editor.color', 'editor.record', 'editor.starts']) expect(text, key).not.toContain(say(key).toUpperCase());
        expect(pressables.filter((p) => p.testID?.startsWith('preset-'))).toEqual([]);
      });
      it(`saves what the form saves for the same draft, through the same Create, and says which editor it was (${os}, ${lang})`, async () => {
        for (const preset of PRESET_IDS) {
          const saved: Record<string, Activity> = {};
          for (const editor of ['form', 'conversation'] as const) {
            route.params = { name: 'Stretch', preset, icon: 'run', color: 'teal' };
            experiment.editor = editor;
            render(Editor, os, lang);
            press(t('editor.create', undefined, lang));
            await settle();
            const [activity, ...others] = appStore.getState().activities;
            expect(others, `${preset} ${editor}`).toEqual([]);
            saved[editor] = activity;
            expect(currentToast(), `${preset} ${editor}`).toBe(t('editor.created', undefined, lang));
            expect(route.dismissedTo.at(-1), `${preset} ${editor}`).toBe('/(tabs)/month'); // it lands on Month either way
            appStore.deleteActivity(activity.id);
            hideToast();
          }
          expect({ ...saved.conversation, id: '' }, preset).toEqual({ ...saved.form, id: '' });
          expect(saved.form).toMatchObject({ name: 'Stretch', icon: 'run', color: 'teal', freq: { type: applyPreset(newDraft('x', today()).freq, preset).type } });
        }
        const created = events.filter(([event]) => event === 'create_activity').map(([, props]) => (props as { editor_variant: string }).editor_variant);
        expect(created).toEqual(PRESET_IDS.flatMap(() => ['form', 'conversation']));
        expect(events.find(([event]) => event === 'create_activity')?.[1]).toEqual({ type: 'daily', anchor: 'calendar', first_activity: false, editor_variant: 'form' });
        expect(haptics.played).toEqual(Array(PRESET_IDS.length * 2).fill(FEEL.saved[os]));
      });
      it(`stops at a missing name as the form does: nothing saved, no toast, and a screen reader hears why (${os}, ${lang})`, async () => {
        sentence(os, lang);
        expect(pressables.find((p) => p.testID === 'sentence-name')?.label).toBe(`${t('editor.name', undefined, lang)}: ${t('conversation.nameBlank', undefined, lang)}`);
        press(t('editor.create', undefined, lang));
        expect(announced).toEqual([{ message: t('editor.errName', undefined, lang), ...(os === 'ios' ? { queue: true } : {}) }]);
        await settle();
        expect(appStore.getState().activities).toEqual([]);
        expect(currentToast()).toBeNull();
        expect(haptics.played).toEqual([]);
        expect(events).toEqual([]);
      });
    }
    it(`opens the first activity's editor in the sentence too, and counts its Create as the first activity (${os})`, async () => {
      route.params = { first: '1', name: 'Train', preset: 'everyOtherDay' };
      route.canGoBack = false;
      const { text } = sentence(os, 'en');
      expect(reads(text)).toContain('I want to Train every 2 days, following the calendar.');
      press(t('editor.create', undefined, 'en'));
      await settle();
      expect(events).toContainEqual(['create_activity', { type: 'everyN', anchor: 'calendar', first_activity: true, editor_variant: 'conversation' }]);
      expect(route.replaced).toEqual(['/(tabs)/month']);
    });
    it(`leaves an edit in the form, with no switch (${os})`, () => {
      appStore.upsertActivity({ ...newDraft('pen', today()), name: 'Pen' });
      route.params = { id: 'pen' };
      const { text } = sentence(os, 'en');
      expect(text).toContain(t('editor.icon', undefined, 'en').toUpperCase());
      expect(text).not.toContain(t('conversation.asSentence', undefined, 'en'));
      expect(pressables.filter((p) => p.testID?.startsWith('sentence-'))).toEqual([]);
    });
  }
  it('reads each frequency the form can set, and asks about a missed day only where the form does', () => {
    const shown: Record<string, string> = {};
    for (const preset of PRESET_IDS) {
      route.params = { name: 'Read', preset };
      const { text } = sentence('ios', 'en');
      shown[preset] = reads(text).match(/I want to Read (.*?)\. On a bad day/)?.[1] ?? '';
      const anchor = pressables.some((p) => p.testID === 'sentence-anchor');
      expect(anchor, preset).toBe(['everyOtherDay', 'everyN', 'pushPullLegs'].includes(preset));
    }
    expect(shown).toEqual({
      daily: 'every day',
      everyOtherDay: 'every 2 days, following the calendar',
      mwf: 'every Monday, Wednesday and Friday',
      threePerWeek: '3 times a week',
      everyN: 'every 3 days, following the calendar',
      weekends: 'every Saturday and Sunday',
      pushPullLegs: 'in a cycle of Push, Pull, Legs, Rest, which moves on anyway',
    });
  });
  it('takes the looks every control takes: a pressed tint on a pill, the accent text on an underlined blank, the ring under keyboard focus', () => {
    route.params = { name: 'Meditate' };
    pointer.pressed = true;
    focus.all = true;
    try {
      for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
        const { html } = sentence('android', 'en', mode);
        expect(html, mode).toContain(`<div data-bg="${mix(th.accentTint, th.text, 0.14)}"><span data-color="${th.onAccentTint}">every 2 days</span></div>`);
        expect(html, mode).toContain(`<span data-color="${th.accentText}">Meditate</span>`);
        for (const id of BLANK_IDS) expect(pressables.find((p) => p.testID === id)?.style, `${mode} ${id}`).toMatchObject({ outlineWidth: 2, outlineColor: th.accent, minHeight: 32 });
      }
    } finally {
      pointer.pressed = false;
      focus.all = false;
    }
    const { html } = sentence('ios', 'en', 'light');
    expect(html).toContain(`<div data-bg="${light.accentTint}"><span data-color="${light.onAccentTint}">every 2 days</span></div>`);
    expect(pressables.find((p) => p.testID === 'sentence-name')?.style).not.toHaveProperty('outlineColor');
  });
  it('opens the form on an error the sentence has no blank for, and sends the event from the one Create (app/editor.tsx)', () => {
    // A unit, a date or a reminder's time can only be wrong after a visit to the form, which a static render cannot
    // make: the screen's own code says where such an error goes.
    const screen = readFileSync(fileURLToPath(new URL('../../app/editor.tsx', import.meta.url)), 'utf8');
    // `sentence` is the sentence on screen: the experiment's editor, unless the form holds one of a template's activities (TR-93).
    expect(screen).toMatch(/const sentence = variant === 'conversation' && !part;/);
    expect(screen).toMatch(/if \(sentence && first && !SENTENCE_ERRORS\.includes\(first\)\) setVariant\('form'\);/);
    expect(screen).toMatch(/const \[experiment\] = useState\(\(\) => !existing && editorVariant\(\) === 'conversation'\);/);
    // The two editors' one Create sends the event with the editor it was tapped in. A template's own Create (TR-93)
    // is the only other place that sends it, with the template's id and no editor: it is tapped in the review.
    expect(screen.split("track('create_activity'")).toHaveLength(3);
    expect(screen.match(/track\('create_activity', \{[^}]*\beditor_variant: variant \}\)/g)).toHaveLength(1);
    expect(screen.match(/track\('create_activity', \{[^}]*\btemplate: review\.template\.id \}\)/g)).toHaveLength(1);
    expect(screen).not.toMatch(/track\('create_activity', \{[^}]*\beditor_variant:[^}]*\btemplate:/);
    expect(screen.split('appStore.upsertActivity(next)')).toHaveLength(2); // one way to save
    expect(screen).toMatch(/<SentenceEditor draft=\{draft\} lang=\{lang\} patch=\{patch\} patchFreq=\{patchFreq\} error=\{err\(\.\.\.SENTENCE_ERRORS\)\} \/>/);
  });

  describe('the picker a blank opens', () => {
    /** A blank's picker for `draft`, with what it asks the editor to change kept in `changes`. */
    const changes = { patch: [] as Partial<Activity>[], freq: [] as ((f: FrequencyRule) => FrequencyRule)[] };
    afterEach(() => {
      changes.patch = [];
      changes.freq = [];
    });
    const picker = (blank: Blank, draft: Activity, os: 'ios' | 'android', lang: Lang) =>
      render(() => createElement(BlankFields, { blank, draft, lang, patch: (p: Partial<Activity>) => { changes.patch.push(p); }, patchFreq: (fn: (f: FrequencyRule) => FrequencyRule) => { changes.freq.push(fn); } }), os, lang);
    const draft = (over: Partial<Activity> = {}, freq: Partial<FrequencyRule> = {}): Activity => {
      const d = newDraft('d', today());
      return { ...d, name: 'Run 5 km', ...over, freq: { ...d.freq, ...freq } };
    };
    /** What the last change asked of the frequency, applied to `rule`. */
    const applied = (rule: FrequencyRule) => changes.freq.at(-1)?.(rule);
    /** The weekdays as a screen reader hears them, Sunday first: "Monday", "Lunes". */
    const weekdayNamesOf = (lang: Lang) => weekdayNames(lang).map((d) => d.charAt(0).toUpperCase() + d.slice(1));

    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        const say = (key: string) => t(key, undefined, lang);
        it(`asks for the name and the minimum in fields of the form's lengths, and offers the minimum the name brings (${os}, ${lang})`, () => {
          const name = picker('name', draft(), os, lang).html;
          expect(name).toMatch(new RegExp(`<input aria-label="${say('editor.name')}" data-value="Run 5 km" data-placeholder="${say('editor.namePlaceholder')}" data-max-length="30"`));
          const minimal = picker('minimal', draft(), os, lang);
          expect(minimal.html).toMatch(new RegExp(`<input aria-label="${say('editor.minimal')}" data-value="" data-placeholder="${say('editor.minimalPlaceholder')}" data-max-length="40"`));
          expect(minimal.text).toContain(say('editor.minimalHelp'));
          press(t('editor.minimalSuggestion', { text: say('editor.minimalSuggestRun') }, lang));
          expect(changes.patch).toEqual([{ minimal: say('editor.minimalSuggestRun') }]);
          // Once it has one, nothing more is offered.
          picker('minimal', draft({ minimal: 'Stretch' }), os, lang);
          expect(pressables).toEqual([]);
          // The form's own fields, for the same draft: the same lengths.
          route.params = { name: 'Run 5 km' };
          const form = render(Editor, os, lang).html;
          expect(form).toMatch(new RegExp(`aria-label="${say('editor.name')}" data-value="Run 5 km"[^>]*data-max-length="30"`));
          expect(form).toMatch(new RegExp(`data-placeholder="${say('editor.minimalPlaceholder')}" data-max-length="40"`));
        });
        it(`offers the form's presets for the frequency, and the stepper or the weekdays of the one chosen (${os}, ${lang})`, () => {
          const everyOther = draft();
          const { html } = picker('frequency', everyOther, os, lang);
          expect(pressables.filter((p) => p.testID?.startsWith('sentence-freq-')).map((p) => [p.testID, p.label])).toEqual(PRESET_IDS.map((id) => [`sentence-freq-${id}`, say(`presets.${id}`)]));
          expect(html).toMatch(new RegExp(`<button aria-label="${say('presets.everyOtherDay')}" role="button" aria-selected="true"`));
          for (const id of PRESET_IDS) {
            press(say(`presets.${id}`));
            expect(applied(everyOther.freq), id).toEqual(applyPreset(everyOther.freq, id, { cycleSteps: localizedCycleSteps(lang) }));
          }
          // Every N days: the form's stepper, 1 to 30.
          press(`${say('editor.days')} +`);
          expect(applied(everyOther.freq)).toMatchObject({ type: 'everyN', n: 3 });
          picker('frequency', draft({}, { n: 30 }), os, lang);
          expect(pressables.find((p) => p.label === `${say('editor.days')} +`)?.disabled).toBe(true);
          picker('frequency', draft({}, { n: 1 }), os, lang);
          expect(pressables.find((p) => p.label === `${say('editor.days')} −`)?.disabled).toBe(true);
          // Fixed days: the form's weekdays, named in full for a screen reader.
          const mwf = draft({}, { type: 'weekdays', days: [1, 3, 5] });
          picker('frequency', mwf, os, lang);
          const days = weekdayNamesOf(lang);
          expect(pressables.filter((p) => days.includes(p.label)).map((p) => p.label)).toEqual([1, 2, 3, 4, 5, 6, 0].map((d) => days[d]));
          press(days[2]);
          expect(applied(mwf.freq)).toEqual(toggleWeekday(mwf.freq, 2));
          // Times a week: 1 to 7, and the days are the user's to pick.
          const weekly = draft({}, { type: 'perWeek', times: 7 });
          expect(picker('frequency', weekly, os, lang).text).toContain(say('editor.youChoose'));
          expect(pressables.find((p) => p.label === `${say('editor.timesPerWeek')} +`)?.disabled).toBe(true);
          press(`${say('editor.timesPerWeek')} −`);
          expect(applied(weekly.freq)).toMatchObject({ type: 'perWeek', times: 6 });
          // A cycle is the one its preset brings: its steps are written and moved in the form.
          const cycle = draft({}, { type: 'cycle', steps: localizedCycleSteps(lang) });
          expect(picker('frequency', cycle, os, lang).text).toContain(`${freqLabel(cycle.freq, lang)}. ${say('conversation.cycleSteps')}`);
        });
        it(`asks what happens on a missed day in the form's words, for every N days and for a cycle (${os}, ${lang})`, () => {
          const everyOther = draft();
          const sheet = picker('anchor', everyOther, os, lang);
          expect(sheet.text).toContain(`${say('anchor.calendarTitle')} ${say('anchor.relativeTitle')}`);
          expect(sheet.html).toMatch(new RegExp(`<button role="radio" aria-selected="true"[^>]*><span[^>]*>${say('anchor.calendarTitle')}</span>`));
          press(say('anchor.relativeTitle'));
          expect(applied(everyOther.freq)).toEqual({ ...everyOther.freq, anchor: 'relative' });
          // The help under them is the form's, for the same draft.
          route.params = { name: 'Run 5 km' };
          const form = render(Editor, os, lang).text;
          const help = `${t('anchor.calendarBody', { b: 3, c: 5 }, lang)} ${say('editor.anchorHelpNew')}`;
          expect(form).toContain(help);
          expect(sheet.text).toContain(help);
          const waits = picker('anchor', draft({}, { type: 'cycle', anchor: 'relative', steps: localizedCycleSteps(lang) }), os, lang);
          expect(waits.text).toContain(`${say('anchor.cycleCalendarTitle')} ${say('anchor.cycleRelativeTitle')} ${say('anchor.cycleRelativeBody')}`);
          expect(waits.html).toMatch(new RegExp(`<button role="radio" aria-selected="true"[^>]*><span[^>]*>${say('anchor.cycleRelativeTitle')}</span>`));
        });
      }
    }
    it('names its sheet after the blank, as the form names the field', () => {
      expect(BLANKS.map((b) => t(BLANK_LABEL[b], undefined, 'es'))).toEqual(['Nombre', 'Frecuencia', 'Si un día no lo haces', 'Versión mínima']);
    });
  });
});

describe('The sentence beside the templates, where both show (TR-98, TR-93)', () => {
  // Both live on the new-activity screen. The experiment's sentence is what the "New" tab holds, under the same tabs
  // as the form; one of a template's activities always opens in the form, as an edit does.
  const events: [string, unknown][] = [];
  beforeAll(() => setAnalyticsSink({ track: (event, props) => { events.push([event, props]); } }));
  afterAll(() => setAnalyticsSink({ track: () => {} }));
  beforeEach(() => {
    notifications.granted = true;
    experiment.editor = 'conversation';
  });
  afterEach(() => {
    experiment.editor = 'form';
    pro.on = false;
    templatesFlow.reset();
    events.length = 0;
    hideToast();
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });
  /** Whether the sentence is drawn, by its first blank; and the experiment's switch, by its two options. */
  const sentenceDrawn = () => pressables.some((p) => p.testID === 'sentence-name');
  const switchDrawn = (html: string, lang: Lang) => new RegExp(`<button role="radio"[^>]*><span[^>]*>${t('conversation.asSentence', undefined, lang)}</span>`).test(html);
  const tabsDrawn = (html: string) => html.match(/role="tab"/g)?.length ?? 0;
  const templatesTab = (os: 'ios' | 'android', lang: Lang) => {
    const name = t('templates.tabTemplates', undefined, lang);
    return os === 'ios' ? t('tabs.named', { name, n: 2, count: 2 }, lang) : name;
  };
  const card = (id: string, lang: Lang) => {
    const tpl = templateById(id)!;
    return `${t(tpl.name, undefined, lang)}. ${t(tpl.about, undefined, lang)} ${tCount('templates.count', tpl.activities.length, {}, lang)}`;
  };

  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`with Pro, draws the tabs over the sentence, and "Templates" opens the gallery (${os}, ${lang})`, () => {
        pro.on = true;
        const { html, text } = render(Editor, os, lang);
        expect(tabsDrawn(html)).toBe(2);
        expect(sentenceDrawn()).toBe(true);
        // The tabs first, then the experiment's switch, then the sentence.
        expect(text).toContain(`${t('templates.tabNew', undefined, lang)} ${t('templates.tabTemplates', undefined, lang)} ${t('conversation.asSentence', undefined, lang)} ${t('conversation.asForm', undefined, lang)}`);
        press(templatesTab(os, lang));
        const gallery = render(Editor, os, lang);
        expect(gallery.text).toContain(t('templates.intro', undefined, lang));
        expect(tabsDrawn(gallery.html)).toBe(2);
        expect(sentenceDrawn()).toBe(false);
        expect(switchDrawn(gallery.html, lang)).toBe(false);
      });
      it(`opens one of a template's activities in the form, with Done and no switch to the sentence (${os}, ${lang})`, async () => {
        pro.on = true;
        templatesFlow.show('templates');
        render(Editor, os, lang);
        press(card('morning', lang));
        templatesFlow.edit(2);
        const { html, text } = render(Editor, os, lang);
        expect(sentenceDrawn()).toBe(false);
        expect(switchDrawn(html, lang)).toBe(false);
        expect(tabsDrawn(html)).toBe(0);
        expect(text).toContain(t('editor.editTitle', undefined, lang));
        expect(html).toContain(`<input aria-label="${t('editor.name', undefined, lang)}" data-value="${t('templates.items.morning.read', undefined, lang)}"`);
        expect(text).toContain(t('editor.icon', undefined, lang).toUpperCase()); // a field only the form has
        // Done hands it back to the review; the "New" tab then holds the sentence again, with the screen's own activity.
        press(t('templates.done', undefined, lang));
        await settle();
        expect(templatesFlow.get().review).toMatchObject({ part: null });
        templatesFlow.show('new');
        const back = render(Editor, os, lang);
        expect(sentenceDrawn()).toBe(true);
        expect(switchDrawn(back.html, lang)).toBe(true);
        expect(pressables.find((p) => p.testID === 'sentence-name')?.label).toBe(`${t('editor.name', undefined, lang)}: ${t('conversation.nameBlank', undefined, lang)}`);
      });
    }
  }
  it('Android without Pro: the locked "Templates" tab over the sentence, a tap on it leading to Settings', () => {
    const { html, text } = render(Editor, 'android', 'en');
    expect(tabsDrawn(html)).toBe(2);
    expect(sentenceDrawn()).toBe(true);
    expect(text).toContain('New Templates Pro In a sentence Form');
    press(`${t('templates.tabTemplates', undefined, 'en')}, ${t('templates.pro', undefined, 'en')}`);
    expect(route.pushed).toEqual(['/(tabs)/settings']);
  });
  it('iOS without Pro: the sentence with no tabs and no word about templates or Pro', () => {
    for (const lang of LANGS) {
      const { html, text } = render(Editor, 'ios', lang);
      expect(tabsDrawn(html)).toBe(0);
      expect(sentenceDrawn()).toBe(true);
      expect(text).not.toContain(t('templates.tabTemplates', undefined, lang));
      expect(text).not.toMatch(PURCHASE_WORDS);
    }
  });
  it("sends a template's activities with its id and no editor, and the sentence's own with the editor and no template", async () => {
    pro.on = true;
    templatesFlow.show('templates');
    render(Editor, 'android', 'en');
    press(card('pushPullLegs', 'en'));
    render(Editor, 'android', 'en');
    press(t('editor.create', undefined, 'en'));
    await settle();
    expect(events.filter(([event]) => event === 'create_activity')).toEqual([['create_activity', { type: 'cycle', anchor: 'relative', first_activity: false, template: 'pushPullLegs' }]]);
    events.length = 0;
    templatesFlow.reset();
    route.params = { name: 'Meditate' };
    render(Editor, 'android', 'en');
    expect(sentenceDrawn()).toBe(true);
    press(t('editor.create', undefined, 'en'));
    await settle();
    expect(events.filter(([event]) => event === 'create_activity')).toEqual([['create_activity', { type: 'everyN', anchor: 'calendar', first_activity: false, editor_variant: 'conversation' }]]);
  });
});

describe('Share month (TR-92)', () => {
  // Month's round share button, the sheet it opens and what Share does: the PNG of the month shown goes to the system
  // share sheet, square or as a story, with the names or with icons only. Without Pro, once each calendar month.
  const events: [string, unknown][] = [];
  beforeAll(() => {
    setAnalyticsSink({ track: (event, props) => { events.push([event, props]); } });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00'));
    appStore.refreshToday();
  });
  afterAll(() => {
    setAnalyticsSink({ track: () => {} });
    vi.useRealTimers();
    appStore.refreshToday();
  });
  beforeEach(() => {
    for (const [id, name, days] of [['walk', 'Walk', 13], ['read', 'Read', 8]] as const) {
      appStore.upsertActivity({ ...newDraft(id, '2026-08-01'), name, reminder: null, freq: { type: 'daily' } });
      for (let day = 1; day <= days; day++) appStore.setLog(id, `2026-08-${String(day).padStart(2, '0')}`, 'done');
    }
  });
  afterEach(async () => {
    events.length = 0;
    shared.images.length = 0;
    shared.asked.length = 0;
    shared.png = 'UE5H';
    pro.on = false;
    vi.setSystemTime(new Date('2026-08-27T12:00:00'));
    await bootstrapStore(false); // a new launch of a phone that never shared: no activity, no month kept
    appStore.refreshToday();
  });
  const button = (lang: Lang) => pressables.find((p) => p.label === t('share.title', undefined, lang));
  /** The sheet for August 2026, as Month opens it now: with what `shareAccess` answers, and the choices it starts with. */
  const sheet = (start?: { format?: 'square' | 'story'; hideNames?: boolean }) =>
    function ShareHarness() {
      return createElement(ShareMonthSheet, { y: 2026, m: 8, access: shareAccess(appStore.getState().today, appStore.lastShareMonth()), start, onClose: () => {} });
    };
  /** Tap Share and let the export and the share sheet finish. */
  const share = async (lang: Lang = 'en') => {
    press(t('share.share', undefined, lang));
    await settle();
  };

  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`draws the canvas's round share button on Month, before the month's arrows (${os}, ${lang})`, () => {
        glyphs.drawn.length = 0;
        render(Month, os, lang);
        // The canvas's 34-point circle round its share glyph, in the icon grey, taking taps over 44 points.
        expect(button(lang)).toMatchObject({ hitSlop: 5, style: { width: 34, height: 34, borderColor: dark.line, marginRight: space[2] } });
        expect(glyphs.drawn.map((g) => g.name).slice(0, 3)).toEqual(['share', 'back', 'forward']);
        expect(glyphs.drawn[0].color).toBe(dark.icon);
        const labels = pressables.map((p) => p.label);
        expect(labels.indexOf(t('share.title', undefined, lang))).toBeLessThan(labels.indexOf(t('month.prev', undefined, lang)));
        // Its taps reach 5 past it and "Previous month"'s 5 before it: the 11.2 points between them keep them apart.
        expect(space[2] + (button(lang)?.style.marginRight as number)).toBeGreaterThanOrEqual(10);
      });
    }
    it(`offers nothing to share before the first activity (${os})`, () => {
      for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
      render(Month, os, 'en');
      expect(button('en')).toBeUndefined();
      appStore.upsertActivity({ ...newDraft('gone', '2026-08-01'), name: 'Gone', archived: true });
      render(Month, os, 'en');
      expect(button('en')).toBeUndefined();
    });
  }

  for (const lang of LANGS) {
    it(`opens a sheet with the image's preview, the format, the names' switch and Share (${lang})`, () => {
      const { html, text } = render(sheet(), 'ios', lang);
      expect(text).toContain(t('share.title', undefined, lang));
      expect(html).toContain(`aria-label="${t('share.preview', { what: formatMonthYear(2026, 8, lang) }, lang)}"`);
      // Square is chosen, Story beside it, as the options of one choice.
      expect(html).toContain(`<button role="radio" aria-selected="true" data-bg="${dark.accentTint}" data-min-height="44"><span data-color="${dark.onAccentTint}">${t('share.square', undefined, lang)}</span></button>`);
      expect(html).toMatch(new RegExp(`<button role="radio" aria-selected="false"[^>]*><span[^>]*>${t('share.story', undefined, lang)}</span></button>`));
      expect(text).toContain(t('share.hideNames', undefined, lang));
      expect(text).toContain(t('share.hideNamesHelp', undefined, lang));
      expect(html).toContain(`aria-label="${t('share.hideNames', undefined, lang)}"`);
      expect(pressables.find((p) => p.label === t('share.share', undefined, lang))).toMatchObject({ disabled: false });
    });
    it(`draws the month in the preview as Month shows it: its name, its number, each activity and its frequency (${lang})`, () => {
      const { html } = render(sheet(), 'android', lang);
      const drawn = [...html.matchAll(/<text fill="([^"]*)">([^<]*)<\/text>/g)].map((m) => m[2]);
      expect(drawn.slice(0, 3)).toEqual([formatMonthYear(2026, 8, lang), '40%', `${t('month.overall', undefined, lang)} · ${t('month.overallHelp', undefined, lang)}`]);
      for (const word of ['Walk', 'Read', t('freq.daily', undefined, lang), '50%', '31%', t('app.name', undefined, lang)]) expect(drawn, word).toContain(word);
      // Month's own number for the month, and the one share's more visible mark with the tagline.
      expect(render(Month, 'android', lang).text).toContain('40%');
      expect(drawn).toContain(t('app.tagline', undefined, lang));
    });
    it(`with the names hidden, draws no activity's name and no frequency (${lang})`, () => {
      for (const format of ['square', 'story'] as const) {
        const { html } = render(sheet({ format, hideNames: true }), 'ios', lang);
        const drawn = [...html.matchAll(/<text fill="[^"]*">([^<]*)<\/text>/g)].map((m) => m[1]);
        expect(drawn).toContain(formatMonthYear(2026, 8, lang));
        expect(drawn).toContain('50%');
        for (const word of ['Walk', 'Read', t('freq.daily', undefined, lang)]) expect(drawn, `${word}, ${format}`).not.toContain(word);
      }
    });
  }
  it("draws the image in the user's theme", () => {
    for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
      const { html } = render(sheet(), 'ios', 'en', mode);
      expect(html, mode).toContain(`<text fill="${th.text}">August 2026</text>`);
      expect(html, mode).toContain(`<text fill="${th.hues.sky}">50%</text>`); // a row's number in its activity's hue
    }
  });

  describe('in the cell style and the colours of Settings → Appearance (TR-98)', () => {
    // The sheet draws with the theme the app hands every screen, which carries the two choices (`th.cellStyle`,
    // `th.mono`), so the image is the grid on screen: filled, outlined or dots, a colour per activity or the accent.
    // The preview is the very view the PNG is exported from; its paths are read here.
    afterEach(() => {
      shapes.on = false;
      appStore.setCellStyle('filled');
      appStore.setAccentMode('activity');
    });
    type Drawn = Record<string, string | undefined>;
    /** The preview's paths with the store's choices as they are. Walk has 13 done days and one minimum, Read 8 done days, both sky. */
    const drawn = (os: 'ios' | 'android'): Drawn[] => {
      appStore.setLog('walk', '2026-08-14', 'min');
      shapes.on = true;
      const { html } = render(sheet(), os, 'en');
      shapes.on = false;
      return [...html.matchAll(/<path ([^>]*)>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/([a-z-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])));
    };
    /** How many closed outlines a path holds, and whether each is a circle: a round rectangle with no straight side. */
    const outlines = (path?: Drawn) => path?.d?.match(/M/g)?.length ?? 0;
    const circles = (path?: Drawn) => [...(path?.d ?? '').matchAll(/[hv](-?[\d.]+)/g)].every((m) => Number(m[1]) === 0);
    const DONE = 13 + 8;

    for (const os of ['ios', 'android'] as const) {
      it(`draws filled days by default, as Month does: rounded squares in the activity's hue, the minimum's half, no dashed line (${os})`, () => {
        const paths = drawn(os);
        const [done, half] = paths.filter((p) => p.fill === dark.hues.sky);
        expect([outlines(done), outlines(half)]).toEqual([DONE, 1]);
        expect(circles(done)).toBe(false);
        expect(paths.filter((p) => p.stroke === dark.hues.sky)).toEqual([]);
        expect(paths.filter((p) => p['stroke-dasharray'])).toEqual([]);
      });
      it(`draws every day as a circle once "Dots" is chosen (${os})`, () => {
        appStore.setCellStyle('dots');
        const paths = drawn(os);
        const [done, half] = paths.filter((p) => p.fill === dark.hues.sky);
        expect([outlines(done), outlines(half)]).toEqual([DONE, 1]);
        expect(circles(done)).toBe(true);
        // The days not done, their lines, and the ring round today: circles too.
        for (const p of paths.filter((q) => q.stroke === dark.missedLine || q.stroke === dark.kicker)) expect(circles(p), p.stroke).toBe(true);
        expect(paths.filter((p) => p['stroke-dasharray'])).toEqual([]);
      });
      it(`draws outlines once "Outlined" is chosen: a done day a firm line in its hue, the minimum the same line dashed (${os})`, () => {
        // A point of the grid in the image's pixels: the width of a missed day's line in the filled style.
        const unit = Number(drawn(os).find((p) => p.stroke === dark.missedLine)?.['stroke-width']);
        expect(unit).toBeGreaterThan(1);
        appStore.setCellStyle('outlined');
        const paths = drawn(os);
        expect(paths.filter((p) => p.fill === dark.hues.sky)).toEqual([]); // no solid day
        const [done, min] = paths.filter((p) => p.stroke === dark.hues.sky);
        expect([outlines(done), outlines(min)]).toEqual([DONE, 1]);
        expect(Number(done['stroke-width'])).toBeCloseTo(1.5 * unit, 6);
        expect(done['stroke-dasharray']).toBeUndefined();
        expect(Number(min['stroke-width'])).toBeCloseTo(1.5 * unit, 6);
        expect(min['stroke-dasharray']?.split(' ').map(Number)).toEqual([3 * Number(min['stroke-width']), 3 * Number(min['stroke-width'])]);
        // Under each done day's line, the wash of its hue Month's outlined cell has.
        expect(outlines(paths.find((p) => p.fill === cellLook('done', dark.hues.sky, dark, 'outlined').fill))).toBe(DONE);
      });
    }
    it('draws every activity in the accent once "One color" is chosen', () => {
      appStore.setAccentMode('mono');
      const paths = drawn('ios');
      expect(paths.filter((p) => p.fill === dark.hues.sky || p.stroke === dark.hues.sky)).toEqual([]);
      // The done days and the minimum's half come first; the brand mark's cells at the foot are the accent's in any mode.
      expect(paths.filter((p) => p.fill === dark.hues.accent).map(outlines).slice(0, 2)).toEqual([DONE, 1]);
    });
    it('writes no path out for any other case: the markup they read stays as it was', () => {
      expect(render(sheet(), 'ios', 'en').html).not.toContain('<path');
    });
  });

  it('hands the PNG of the month to the share sheet, named after the month and the format, and counts the share', async () => {
    render(sheet(), 'android', 'en');
    await share();
    // Android is asked for the image's own pixels.
    expect(shared.asked).toEqual([{ width: 1080, height: 1080 }]);
    expect(shared.images).toEqual([{ name: 'traceroutine-2026-08-square.png', base64: 'UE5H' }]);
    expect(events).toEqual([['share_month', { format: 'square', names_hidden: false }]]);
    expect(appStore.lastShareMonth()).toBe('2026-08');
  });
  it('shares a story with the names hidden the same way, and tells the event only the format and that they were hidden', async () => {
    render(sheet({ format: 'story', hideNames: true }), 'ios', 'es');
    await share('es');
    // iOS draws the view at its own size at the screen's scale: 360 by 640 points make 1080 by 1920 pixels at 3x.
    expect(shared.asked).toEqual([{ width: 360, height: 640 }]);
    expect(shared.images.map((i) => i.name)).toEqual(['traceroutine-2026-08-story.png']);
    expect(events).toEqual([['share_month', { format: 'story', names_hidden: true }]]);
    expect(JSON.stringify(events)).not.toMatch(/Walk|Read/);
  });
  it('says so under the button, and to a screen reader, when the image cannot be made, and counts nothing', async () => {
    shared.png = '';
    render(sheet(), 'ios', 'en');
    await share();
    expect(shared.images).toEqual([]);
    expect(events).toEqual([]);
    expect(appStore.lastShareMonth()).toBeNull();
    expect(announced.map((a) => a.message)).toEqual([t('share.failed', undefined, 'en')]);
  });

  for (const lang of LANGS) {
    it(`without Pro, states the one share a month under Share: with no upsell on iOS, as the free plan's on Android (${lang})`, () => {
      const ios = render(sheet(), 'ios', lang).text;
      expect(ios).toContain(t('share.onceNote', undefined, lang));
      expect(ios).not.toMatch(PURCHASE_WORDS);
      const android = render(sheet(), 'android', lang).text;
      expect(android).toContain(t('share.freeNote', undefined, lang));
      expect(android).not.toContain(t('share.onceNote', undefined, lang));
    });
    it(`a second share the same month meets the limit and the day the next one is, with no upsell, on iOS (${lang})`, async () => {
      render(sheet(), 'ios', lang);
      await share(lang);
      render(Month, 'ios', lang);
      press(t('share.title', undefined, lang));
      const alert = alerts.at(-1);
      expect(alert).toMatchObject({ title: t('share.limitTitle', undefined, lang), buttons: [t('app.close', undefined, lang)] });
      expect(alert?.body).toBe(t('share.limitBody', { date: formatDayMonth('2026-09-01', lang) }, lang));
      expect(`${alert?.title} ${alert?.body}`).not.toMatch(PURCHASE_WORDS);
      expect(route.navigated).toEqual([]);
    });
    it(`a second share the same month meets the Pro prompt on Android, whose "About Pro" opens Settings (${lang})`, async () => {
      render(sheet(), 'android', lang);
      await share(lang);
      render(Month, 'android', lang);
      press(t('share.title', undefined, lang));
      const alert = alerts.at(-1);
      expect(alert).toMatchObject({ title: t('share.limitProTitle', undefined, lang), buttons: [t('app.close', undefined, lang), t('settings.freeLimitPro', undefined, lang)] });
      expect(alert?.body).toBe(t('share.limitProBody', { date: formatDayMonth('2026-09-01', lang) }, lang));
      tapAlert(t('settings.freeLimitPro', undefined, lang));
      expect(route.navigated).toEqual(['/(tabs)/settings']);
    });
  }
  it('asks nothing on the first share of a month, nor on the first of the next one', async () => {
    render(Month, 'ios', 'en');
    press('Share month');
    expect(alerts).toEqual([]);
    render(sheet(), 'ios', 'en');
    await share();
    // While the sheet stays open the other format can go too: the month's share was used by this opening of it.
    await share();
    expect(shared.images).toHaveLength(2);
    vi.setSystemTime(new Date('2026-09-01T09:00:00'));
    appStore.refreshToday();
    render(Month, 'ios', 'en');
    press('Share month');
    expect(alerts).toEqual([]);
    expect(shareAccess(appStore.getState().today, appStore.lastShareMonth())).toMatchObject({ allowed: true, mark: 'visible' });
  });
  for (const os of ['ios', 'android'] as const) {
    it(`with Pro, shares any number of times with the discreet mark, and no line about a limit (${os})`, async () => {
      pro.on = true;
      const { html, text } = render(sheet(), os, 'en');
      expect(text).not.toContain(t('share.onceNote', undefined, 'en'));
      expect(text).not.toContain(t('share.freeNote', undefined, 'en'));
      // The discreet mark: the name in the subtle ink, and no tagline.
      expect(html).toContain(`<text fill="${dark.subtle}">TraceRoutine</text>`);
      expect(text).not.toContain(t('app.tagline', undefined, 'en'));
      await share();
      await share();
      expect(shared.images).toHaveLength(2);
      expect(appStore.lastShareMonth()).toBeNull();
      render(Month, os, 'en');
      press('Share month');
      expect(alerts).toEqual([]);
    });
  }
});

describe('The advanced stats (TR-97)', () => {
  // A Pro feature: an entry under Stats' trend, a screen of its own, and optional streaks with a switch in Settings.
  // With Pro it is all there on both platforms. Without it, Android draws the entry locked, with the "Pro" tag, and
  // iOS v1 draws nothing: no entry, no tag, no row in Settings.
  const events: [string, unknown][] = [];
  beforeAll(() => {
    setAnalyticsSink({ track: (event, props) => { events.push([event, props]); } });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-27T12:00:00'));
    appStore.refreshToday();
  });
  afterAll(() => {
    setAnalyticsSink({ track: () => {} });
    vi.useRealTimers();
    appStore.refreshToday();
  });
  beforeEach(() => {
    // Walk every day since 1 May, missed on the 5th, the 10th, the 15th… of each month and on 25 August; Read 3 times a
    // week since 1 June, 30 minutes each Monday, Wednesday and Friday; and one archived activity.
    appStore.upsertActivity({ ...newDraft('walk', '2026-05-01'), name: 'Walk', reminder: null, freq: { type: 'daily' } });
    appStore.upsertActivity({ ...newDraft('read', '2026-06-01'), name: 'Read', color: 'amber', record: 'minutes', reminder: null, freq: { type: 'perWeek', times: 3 } });
    appStore.upsertActivity({ ...newDraft('gone', '2026-05-01'), name: 'Gone', reminder: null, freq: { type: 'daily' }, archived: true, archivedOn: '2026-06-01' });
    for (let d = '2026-05-01'; d < '2026-08-27'; d = addDays(d, 1)) {
      if (Number(d.slice(8)) % 5 && d !== '2026-08-25') appStore.setLog('walk', d, 'done');
      if (d >= '2026-06-01' && [1, 3, 5].includes(weekday(d))) appStore.setLog('read', d, 'done', { value: 30 });
    }
  });
  afterEach(async () => {
    events.length = 0;
    shared.images.length = 0;
    shared.asked.length = 0;
    pro.on = false;
    await bootstrapStore(false); // a new launch of a new install: no activity, streaks off
    appStore.refreshToday();
  });
  const state = () => appStore.getState();
  const L = () => logLookup(state().logs);
  const entry = (lang: Lang, locked: boolean) => [t('advanced.title', undefined, lang), ...(locked ? [t('advanced.proTag', undefined, lang)] : []), t('advanced.entryHelp', undefined, lang)].join(', ');

  describe('its entry in Stats', () => {
    for (const lang of LANGS) {
      it(`is not drawn on iOS without Pro: no row, no tag, no word about Pro (${lang})`, () => {
        const { text } = render(Stats, 'ios', lang);
        expect(text).toContain(t('stats.trend', undefined, lang)); // Stats has its numbers
        expect(text).not.toContain(t('advanced.title', undefined, lang));
        expect(text).not.toMatch(PURCHASE_WORDS);
        expect(pressables.some((p) => p.label.startsWith(t('advanced.title', undefined, lang)))).toBe(false);
      });
      it(`is locked on Android without Pro: drawn with the "Pro" tag, and a tap leads to Settings' Pro card (${lang})`, () => {
        const { html, text } = render(Stats, 'android', lang);
        expect(text).toContain(`${t('advanced.title', undefined, lang)} ${t('advanced.entryHelp', undefined, lang)} ${t('advanced.proTag', undefined, lang)}`);
        expect(html).toContain(`<div data-bg="${dark.accentTint}" data-border-color="transparent"><span data-color="${dark.accentTagText}">Pro</span></div>`);
        press(entry(lang, true));
        expect(route.navigated).toEqual(['/(tabs)/settings']);
        expect(route.pushed).toEqual([]);
      });
    }
    for (const os of ['ios', 'android'] as const) {
      it(`in a build that sells Pro is locked on both platforms, and a tap leads to the Pro screen (${os}, TR-96)`, () => {
        setKeysForTests({ ios: 'appl_TestKeyForTheAppStore', android: 'goog_TestKeyForGooglePlay' });
        try {
          const { text } = render(Stats, os, 'en');
          expect(text).toContain(`${t('advanced.title', undefined, 'en')} ${t('advanced.entryHelp', undefined, 'en')} ${t('advanced.proTag', undefined, 'en')}`);
          press(entry('en', true));
          expect(route.navigated).toEqual(['/pro']);
          expect(route.pushed).toEqual([]);
        } finally {
          setKeysForTests(null);
        }
      });
    }
    for (const os of ['ios', 'android'] as const) {
      it(`opens the advanced stats with Pro, with no tag (${os})`, () => {
        pro.on = true;
        const { text } = render(Stats, os, 'en');
        expect(text).toContain(t('advanced.title', undefined, 'en'));
        expect(text).not.toMatch(/\bPro\b/);
        press(entry('en', false));
        expect(route.pushed).toEqual(['/advanced-stats']);
        expect(route.navigated).toEqual([]);
      });
      it(`waits for Stats' own numbers: no entry while it is too early to tell (${os})`, () => {
        pro.on = os === 'ios';
        for (const l of Object.values(state().logs)) appStore.setLog(l.activityId, l.date, null);
        const { text } = render(Stats, os, 'en');
        expect(text).toContain(t('stats.tooEarly', undefined, 'en'));
        expect(text).not.toContain(t('advanced.title', undefined, 'en'));
      });
    }
    it('takes a tint pressed and a ring for keyboard focus, as Stats\' rows do (TR-150)', () => {
      pro.on = true;
      pointer.pressed = true;
      focus.all = true;
      try {
        render(Stats, 'android', 'en');
        expect(pressables.find((p) => p.label === entry('en', false))?.style).toMatchObject({ backgroundColor: rgba(dark.text, 0.14), outlineColor: dark.accent });
      } finally {
        pointer.pressed = false;
        focus.all = false;
      }
    });
  });

  describe('the screen', () => {
    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`does not exist without Pro: a link to it shows the screen for a link the app has no screen for (${os}, ${lang})`, () => {
          const { text } = render(Advanced, os, lang);
          expect(text).toBe(`${t('notFound.body', undefined, lang)} ${t('notFound.goToday', undefined, lang)}`);
          expect(text).not.toMatch(PURCHASE_WORDS);
        });
        it(`with Pro, compares the activities over the 12 months, the highest first, with the engine's numbers (${os}, ${lang})`, () => {
          pro.on = true;
          const { html, text } = render(Advanced, os, lang);
          for (const key of ['advanced.title', 'advanced.period', 'advanced.compare', 'advanced.year', 'advanced.weekly', 'stats.bestMonth', 'advanced.lowestMonth']) expect(text, key).toContain(key === 'stats.bestMonth' || key === 'advanced.lowestMonth' ? t(key, undefined, lang).toUpperCase() : t(key, undefined, lang));
          const rows = compareActivities(state().activities, state().today, L());
          expect(rows.map((r) => [r.activity.id, r.consistency.pct])).toEqual([['read', 100], ['walk', 81]]);
          const said = rows.map((r) => `${r.activity.name}, ${t('advanced.hitsOf', { hits: r.consistency.hits, expected: r.consistency.expected }, lang)}, ${r.consistency.pct}%`);
          for (const label of said) expect(html, label).toContain(`aria-label="${label}"`);
          expect(html.indexOf(said[0])).toBeLessThan(html.indexOf(said[1]));
          // The archived activity is in none of it.
          expect(text).not.toContain('Gone');
        });
      }
      it(`draws the year as 12 months of miniature grids, each under its name and Month's number for it (${os})`, () => {
        pro.on = true;
        const { html } = render(Advanced, os, 'en');
        const drawn = [...html.matchAll(/<text fill="[^"]*">([^<]*)<\/text>/g)].map((m) => m[1]);
        const year = yearHeatmap(state().activities, state().today, L());
        expect(drawn.filter((_, i) => i % 2 === 0)).toEqual(['Sep 2025', 'Oct', 'Nov', 'Dec', 'Jan 2026', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug']);
        expect(drawn.filter((_, i) => i % 2 === 1)).toEqual(year.map((m) => (m.grid.overall.pct === null ? '–' : `${m.grid.overall.pct}%`)));
        // August's number is the one Month shows for August.
        expect(render(Month, os, 'en').text).toContain(`${year[11].grid.overall.pct}%`);
        // A screen reader hears each month and its number, not a drawing.
        expect(render(Advanced, os, 'en').html).toContain(`aria-label="The last 12 months, month by month. September No data yet, October No data yet, November No data yet, December No data yet, January No data yet, February No data yet, March No data yet, April No data yet, May ${year[8].grid.overall.pct}%, June ${year[9].grid.overall.pct}%, July ${year[10].grid.overall.pct}%, August ${year[11].grid.overall.pct}%"`);
        expect(pressables.map((p) => p.label)).toContain(t('advanced.shareYear', undefined, 'en'));
      });
      it(`gives the weekly average of the minutes logged, and the best and the lowest month (${os})`, () => {
        pro.on = true;
        const es = render(Advanced, os, 'es').text;
        const en = render(Advanced, os, 'en').text;
        // Read: 30 minutes three times a week over its 12 whole weeks.
        expect(weeklyValues(state().activities, Object.values(state().logs), state().today)).toMatchObject([{ perWeek: 90, weeks: 12 }]);
        expect(en).toContain(`Read 90 min a week ${t('advanced.weeklyHelp', undefined, 'en')}`);
        expect(es).toContain('Read 90 min por semana');
        const { best, lowest } = monthExtremes(state().activities.filter((a) => !a.archived), state().today, L());
        // May had Walk alone, missed one day in five; from June Read, done every week, lifts each month.
        expect([best, lowest]).toMatchObject([{ m: 7, pct: 87 }, { m: 5, pct: 81 }]);
        expect(en).toContain('BEST MONTH July · 87% LOWEST MONTH May · 81%');
        expect(es).toContain('MEJOR MES julio · 87% MES MÁS BAJO mayo · 81%');
      });
      it(`keeps every number back until Stats shows its own (${os})`, () => {
        pro.on = true;
        for (const l of Object.values(state().logs)) appStore.setLog(l.activityId, l.date, null);
        const { text } = render(Advanced, os, 'en');
        expect(text).toBe(`${t('advanced.title', undefined, 'en')} ${t('advanced.period', undefined, 'en')} ${t('stats.tooEarly', undefined, 'en')}`);
      });
    }
    it('goes back to Stats with its arrow, and into Stats when a link opened it with nothing under it', () => {
      pro.on = true;
      render(Advanced, 'ios', 'en');
      press(t('advanced.back', undefined, 'en'));
      expect(route.backs).toBe(1);
      route.canGoBack = false;
      render(Advanced, 'android', 'es');
      press(t('advanced.back', undefined, 'es'));
      expect(route.replaced).toEqual(['/(tabs)/stats']);
    });
  });

  describe('optional streaks', () => {
    const inARow = /in a row|seguidas?/;
    for (const lang of LANGS) {
      it(`are off by default: the advanced stats name none, and say where to turn them on (${lang})`, () => {
        pro.on = true;
        expect(state().streaks).toBe(false);
        const { text } = render(Advanced, 'ios', lang);
        expect(text).not.toMatch(inARow);
        expect(text).toContain(t('advanced.streaksOff', undefined, lang));
      });
      it(`once on, say each activity's in plain words, days or weeks, with the grace days chosen (${lang})`, () => {
        pro.on = true;
        appStore.setStreaks(true);
        const { text } = render(Advanced, 'android', lang);
        expect(text).not.toContain(t('advanced.streaksOff', undefined, lang));
        // Walk never missed two days running, so with one grace day its streak is every day it was done: 95.
        const walk = state().activities.find((a) => a.id === 'walk')!;
        const read = state().activities.find((a) => a.id === 'read')!;
        expect(streak(walk, state().today, L(), 1)).toEqual({ count: 95, unit: 'days' });
        expect(streak(read, state().today, L(), 1)).toEqual({ count: 12, unit: 'weeks' });
        expect(text).toContain({ en: '95 in a row', es: '95 seguidas' }[lang]);
        expect(text).toContain({ en: '12 weeks in a row', es: '12 semanas seguidas' }[lang]);
        // With none, the missed 25th ends it: only the 26th counts.
        appStore.setStreakGrace(0);
        expect(render(Advanced, 'android', lang).text).toContain({ en: '1 in a row', es: '1 seguida' }[lang]);
      });
    }
    it('say nothing of a streak of none, and never a word about losing one', () => {
      pro.on = true;
      appStore.setStreaks(true);
      appStore.setStreakGrace(0);
      appStore.setLog('walk', '2026-08-26', null); // the last two days missed
      const { text, html } = render(Advanced, 'ios', 'en');
      // Walk's row says its days and its number, and nothing where its streak would be.
      const [read, walk] = compareActivities(state().activities, state().today, L(), 0);
      expect(walk.streak).toEqual({ count: 0, unit: 'days' });
      expect(html).toContain(`aria-label="Walk, ${walk.consistency.hits} of ${walk.consistency.expected} due, 80%"`);
      expect(html).toContain(`aria-label="Read, ${read.consistency.hits} of ${read.consistency.expected} due · 12 weeks in a row, 100%"`);
      expect(text).not.toMatch(/\b0 in a row|lost|lose|broke|keep it/i);
    });
    it('never show on Today, Month or Stats, on or off', () => {
      pro.on = true;
      appStore.setStreaks(true);
      for (const screen of [Today, Month, Stats]) for (const lang of LANGS) expect(render(screen, 'android', lang).text).not.toMatch(/in a row|seguidas?|[Ss]treak|[Rr]acha/);
    });

    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`have no row in Settings without Pro (${os}, ${lang})`, () => {
          const { text } = render(Settings, os, lang);
          expect(text).not.toContain(t('settings.streaks', undefined, lang));
          expect(text).not.toContain(t('settings.streakGrace', undefined, lang));
        });
        it(`have a switch in Settings with Pro, off, and the grace days only once it is on (${os}, ${lang})`, () => {
          pro.on = true;
          const off = render(Settings, os, lang);
          expect(off.text).toContain(`${t('settings.streaks', undefined, lang)} ${t('settings.streaksHelp', undefined, lang)}`);
          expect(off.text).not.toContain(t('settings.streakGrace', undefined, lang));
          // The system switch on iOS, the canvas's toggle on Android, named in the app's language, and off.
          expect(off.html).toContain(os === 'ios' ? `<input aria-label="${t('settings.streaks', undefined, lang)}" data-value="false"/>` : `<button aria-label="${t('settings.streaks', undefined, lang)}" role="switch" aria-checked="false"`);
          appStore.setStreaks(true);
          const on = render(Settings, os, lang);
          expect(on.text).toContain(`${t('settings.streakGrace', undefined, lang)} ${t('settings.streakGraceHelp', undefined, lang)} 0 1 2`);
          // One grace day is chosen until another is.
          expect(on.html).toMatch(/<button role="radio" aria-selected="true"[^>]*><span[^>]*>1<\/span><\/button>/);
          press('2');
          expect(state().streakGrace).toBe(2);
          expect(render(Settings, os, lang).html).toMatch(/<button role="radio" aria-selected="true"[^>]*><span[^>]*>2<\/span><\/button>/);
        });
      }
    }
    it('turn on and off with the switch', () => {
      pro.on = true;
      render(Settings, 'android', 'en');
      press('Streaks');
      expect(state().streaks).toBe(true);
      render(Settings, 'android', 'en');
      press('Streaks');
      expect(state().streaks).toBe(false);
    });
  });

  describe('sharing the year', () => {
    const sheet = (start?: { format?: 'square' | 'story' }) =>
      function ShareYearHarness() {
        return createElement(ShareYearSheet, { months: yearHeatmap(state().activities, state().today, L()), today: state().today, start, onClose: () => {} });
      };
    for (const lang of LANGS) {
      it(`opens the month's sheet on the year: its preview and the format, with no names to hide (${lang})`, () => {
        const { html, text } = render(sheet(), 'ios', lang);
        expect(text).toContain(t('advanced.shareYear', undefined, lang));
        expect(html).toContain(`aria-label="${t('share.preview', { what: { en: 'Sep 2025 – Aug 2026', es: 'sep 2025 – ago 2026' }[lang] }, lang)}"`);
        expect(text).toContain(`${t('share.square', undefined, lang)} ${t('share.story', undefined, lang)}`);
        expect(text).not.toContain(t('share.hideNames', undefined, lang));
        // The image names no activity, and its mark is the discreet one.
        const drawn = [...html.matchAll(/<text fill="[^"]*">([^<]*)<\/text>/g)].map((m) => m[1]);
        expect(drawn[0]).toBe({ en: 'Sep 2025 – Aug 2026', es: 'sep 2025 – ago 2026' }[lang]);
        expect(drawn.join(' | ')).not.toMatch(/Walk|Read|Gone/);
        expect(drawn).not.toContain(t('app.tagline', undefined, lang));
        expect(html).toContain(`<text fill="${dark.subtle}">TraceRoutine</text>`);
        expect(text).not.toContain(t('share.onceNote', undefined, lang));
      });
    }
    it("hands the year's PNG to the share sheet through the month's export, and counts no month's share", async () => {
      render(sheet({ format: 'story' }), 'android', 'en');
      press(t('share.share', undefined, 'en'));
      await settle();
      expect(shared.asked).toEqual([{ width: 1080, height: 1920 }]);
      expect(shared.images).toEqual([{ name: 'traceroutine-year-2026-08-story.png', base64: 'UE5H' }]);
      expect(events).toEqual([]);
      expect(appStore.lastShareMonth()).toBeNull();
    });
  });
});

describe('Mood and sleep (TR-95)', () => {
  // Optional, behind a switch in Settings that starts off. With it on, Today ends with five faces and the hours of
  // sleep from 4 to 10, one tap each, and Month has one more row. Neither is an activity: no count and no number
  // changes with them, and nothing about them is sent to analytics.
  const TODAY = '2026-08-27'; // a Thursday
  const events: unknown[] = [];
  const notes = () => appStore.getState().dailyNotes;
  const title = (lang: Lang) => t('wellness.title', undefined, lang);
  const moodLabel = (mood: number, lang: Lang) => t('wellness.moodOption', { mood: t(`wellness.moods.${mood}`, undefined, lang) }, lang);
  const sleepLabel = (hours: number, lang: Lang) => t('wellness.sleepOption', { hours: formatNumber(hours, lang) }, lang);
  const dayLabel = (date: string, value: string, lang: Lang) => t('wellness.dayLabel', { date: formatShortDate(date, lang), value }, lang);
  const empty = (lang: Lang) => t('wellness.dayEmpty', undefined, lang);
  const find = (label: string) => pressables.find((p) => p.label === label);
  const clearNotes = async () => { for (const date of Object.keys(notes())) await appStore.setDailyNote(date, { mood: null, sleepHours: null }); };
  /** The opening tag of the control labelled `label`. */
  const tag = (html: string, label: string) => html.match(new RegExp(`<button aria-label="${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`))?.[0] ?? '';

  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
    appStore.refreshToday();
    // Walk is due every day; Plants was due yesterday and is next due on Saturday 29, so Today has a "Coming up".
    appStore.upsertActivity({ ...newDraft('walk', '2026-08-01'), name: 'Walk', color: 'sky', reminder: null, freq: { type: 'daily' } });
    appStore.upsertActivity({ ...newDraft('plants', '2026-08-26'), name: 'Plants', reminder: null, freq: { type: 'everyN', n: 3, anchor: 'calendar' } });
    setAnalyticsSink({ track: (event, props) => { events.push([event, props]); }, setUserProperties: (props) => { events.push(['properties', props]); } });
  });
  afterEach(async () => {
    appStore.setWellness(false);
    await clearNotes();
    hideToast();
    pointer.pressed = false;
    events.length = 0;
  });
  afterAll(() => {
    setAnalyticsSink({ track: () => {} });
    appStore.deleteActivity('walk');
    appStore.deleteActivity('plants');
    vi.useRealTimers();
    appStore.refreshToday();
  });

  describe('the switch in Settings', () => {
    for (const lang of LANGS) {
      it(`is a switch named in the app's language, off until it is turned on, with what it does under it (${lang})`, () => {
        const android = render(Settings, 'android', lang);
        expect(tag(android.html, title(lang))).toContain('role="switch" aria-checked="false"');
        expect(android.text).toContain(`${title(lang)} ${t('wellness.settingHelp', undefined, lang)}`);
        expect(render(Settings, 'ios', lang).html).toContain(`<input aria-label="${title(lang)}" data-value="false"`);
        render(Settings, 'android', lang);
        press(title(lang));
        expect(appStore.getState().wellness).toBe(true);
        expect(tag(render(Settings, 'android', lang).html, title(lang))).toContain('aria-checked="true"');
        expect(render(Settings, 'ios', lang).html).toContain(`<input aria-label="${title(lang)}" data-value="true"`);
        render(Settings, 'android', lang);
        press(title(lang));
        expect(appStore.getState().wellness).toBe(false);
      });
    }
    it('sits with the other switches, after the morning summary and before the exports, on both platforms', () => {
      for (const os of ['ios', 'android'] as const) {
        const { text } = render(Settings, os, 'en');
        const at = (label: string) => text.indexOf(label);
        expect(at(t('settings.morningSummary', undefined, 'en')), os).toBeGreaterThan(-1);
        expect(at(title('en')), os).toBeGreaterThan(at(t('settings.morningSummary', undefined, 'en')));
        expect(at(title('en')), os).toBeLessThan(at(t('settings.exportCsv', undefined, 'en')));
      }
    });
    it('promises no purchase and says nothing a store listing has to back, on iOS as on Android', () => {
      for (const lang of LANGS) expect(`${title(lang)} ${t('wellness.settingHelp', undefined, lang)}`).not.toMatch(PURCHASE_WORDS);
    });
  });

  describe('with the switch off', () => {
    /** A month of days logged while it was on: a mood and the hours of sleep on each, and Walk done on most. */
    const logAMonth = async () => {
      for (let i = 0; i < 30; i++) {
        const date = addDays(TODAY, -i);
        await appStore.setDailyNote(date, { mood: i % 2 ? 2 : 4, sleepHours: i % 2 ? 6 : 8 });
      }
    };
    beforeAll(() => { for (let i = 1; i < 27; i++) if (i % 3) appStore.setLog('walk', addDays(TODAY, -i), 'done'); });
    afterAll(() => { for (let i = 1; i < 27; i++) appStore.setLog('walk', addDays(TODAY, -i), null); });

    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`leaves Today, Month and Stats exactly as they were, whatever was logged while it was on (${os}, ${lang})`, async () => {
          const screens = { Today, Month, Stats };
          const names = Object.keys(screens) as (keyof typeof screens)[];
          const draw = () => Object.fromEntries(names.map((name) => [name, render(screens[name], os, lang).html]));
          const before = draw(); // no day logged, the switch off: the screens as they are without the feature
          for (const name of names) {
            for (const words of [title(lang), title(lang).toUpperCase(), t('wellness.mood', undefined, lang), t('wellness.sleep', undefined, lang)]) expect(before[name], `${name}: ${words}`).not.toContain(words);
          }
          appStore.setWellness(true);
          await logAMonth();
          const on = draw();
          expect(on.Today).not.toBe(before.Today);
          expect(on.Month).not.toBe(before.Month);
          expect(on.Stats).not.toBe(before.Stats);
          expect(on.Stats).toContain(title(lang)); // enough days for Stats' card
          appStore.setWellness(false);
          expect(Object.keys(notes())).toHaveLength(30); // what was logged stays stored
          expect(draw()).toEqual(before);
        });
      }
    }
  });

  describe('on Today', () => {
    beforeEach(() => appStore.setWellness(true));

    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`is the last thing on the screen, under "Coming up": five faces and the hours from 4 to 10 (${os}, ${lang})`, () => {
          const { html, text } = render(Today, os, lang);
          const comingUp = t('today.comingUp', undefined, lang).toUpperCase();
          expect(text.indexOf(comingUp)).toBeGreaterThan(-1);
          expect(text.indexOf(title(lang).toUpperCase())).toBeGreaterThan(text.indexOf(comingUp));
          const hours = SLEEP_OPTIONS.map((h) => formatNumber(h, lang)).join(' ');
          expect(hours).toBe(lang === 'es' ? '4 4,5 5 5,5 6 6,5 7 7,5 8 8,5 9 9,5 10' : '4 4.5 5 5.5 6 6.5 7 7.5 8 8.5 9 9.5 10');
          // The faces draw no words: the heading, "Mood", the faces, "Hours of sleep" and the thirteen options end the screen.
          expect(text.endsWith(`${title(lang).toUpperCase()} ${t('wellness.mood', undefined, lang)} ${t('wellness.sleep', undefined, lang)} ${hours}`)).toBe(true);
          const labels = pressables.map((p) => p.label);
          const wanted = [...MOODS.map((m) => moodLabel(m, lang)), ...SLEEP_OPTIONS.map((h) => sleepLabel(h, lang))];
          expect(labels.slice(-wanted.length)).toEqual(wanted);
          expect(html).not.toMatch(/\p{Extended_Pictographic}/u); // icons from the app's set, never emoji
        });
      }
    }
    it('draws each face as a glyph of the icon set, named for a screen reader in each language', () => {
      glyphs.drawn = [];
      render(Today, 'ios', 'en');
      expect(glyphs.drawn.map((g) => g.name).filter((name) => name.startsWith('mood'))).toEqual(['mood1', 'mood2', 'mood3', 'mood4', 'mood5']);
      expect(MOODS.map((m) => moodLabel(m, 'en'))).toEqual(['Mood: very low', 'Mood: low', 'Mood: okay', 'Mood: good', 'Mood: very good']);
      expect(MOODS.map((m) => moodLabel(m, 'es'))).toEqual(['Ánimo: muy bajo', 'Ánimo: bajo', 'Ánimo: normal', 'Ánimo: bueno', 'Ánimo: muy bueno']);
      expect([sleepLabel(4, 'en'), sleepLabel(7.5, 'en'), sleepLabel(7.5, 'es'), sleepLabel(10, 'es')]).toEqual(['Sleep: 4 hours', 'Sleep: 7.5 hours', 'Sueño: 7,5 horas', 'Sueño: 10 horas']);
    });
    for (const os of ['ios', 'android'] as const) {
      it(`logs the mood with one tap and clears it with a second on the chosen face, a light tick each time (${os})`, () => {
        render(Today, os, 'en');
        press('Mood: good');
        expect(notes()).toEqual({ [TODAY]: { date: TODAY, mood: 4, sleepHours: null } });
        const { html, text } = render(Today, os, 'en');
        expect(text).toContain('Mood · good Hours of sleep 4');
        expect(tag(html, 'Mood: good')).toContain('aria-selected="true"');
        expect(tag(html, 'Mood: okay')).toContain('aria-selected="false"');
        expect(find('Mood: good')?.hint).toBe('Tap again to clear');
        expect(find('Mood: okay')?.hint).toBeUndefined();
        press('Mood: very low'); // another face: one tap changes it
        expect(notes()[TODAY].mood).toBe(1);
        render(Today, os, 'en');
        press('Mood: very low');
        expect(notes()).toEqual({});
        expect(render(Today, os, 'en').html).not.toContain('aria-selected="true"');
        expect(haptics.played).toEqual(Array(3).fill(FEEL.tick[os]));
      });
      it(`logs the hours of sleep with one tap and clears them with a second on the chosen one, a light tick each time (${os})`, () => {
        render(Today, os, 'es');
        press('Sueño: 7,5 horas');
        expect(notes()).toEqual({ [TODAY]: { date: TODAY, mood: null, sleepHours: 7.5 } });
        const { html, text } = render(Today, os, 'es');
        expect(text).toContain('Ánimo Horas de sueño · 7,5 4 4,5');
        expect(tag(html, 'Sueño: 7,5 horas')).toContain('aria-selected="true"');
        expect(find('Sueño: 7,5 horas')?.hint).toBe('Toca otra vez para quitarlo');
        expect(find('Sueño: 8 horas')?.hint).toBeUndefined();
        press('Sueño: 7,5 horas');
        expect(notes()).toEqual({});
        expect(haptics.played).toEqual(Array(2).fill(FEEL.tick[os]));
      });
    }
    it('keeps the mood and the hours of the same day, each cleared on its own', () => {
      render(Today, 'ios', 'en');
      press('Mood: very good');
      press('Sleep: 9 hours');
      expect(notes()[TODAY]).toEqual({ date: TODAY, mood: 5, sleepHours: 9 });
      render(Today, 'ios', 'en');
      press('Mood: very good');
      expect(notes()[TODAY]).toEqual({ date: TODAY, mood: null, sleepHours: 9 });
    });
    it('never enters what is due, the count of what is done, nor the numbers of Month and Stats', () => {
      // Walk alone is due today and is not done; it was done on none of the days before.
      const count = t('today.doneOf', { done: 0, total: 1 }, 'en');
      /** Month's overall number and Stats' ring, as a screen reader hears them. */
      const numbers = () => {
        render(Month, 'ios', 'en');
        const month = pressables.map((p) => p.label).find((label) => label.startsWith(`${t('month.overall', undefined, 'en')}: `));
        const stats = render(Stats, 'ios', 'en').html.match(/<span aria-label="([^"]*)"[^>]*>[^<]*<\/span>/)?.[1];
        return { month, stats };
      };
      const before = numbers();
      expect(before.month).toBe(`${t('month.overall', undefined, 'en')}: 0%`);
      expect(before.stats).toBeDefined();
      expect(render(Today, 'ios', 'en').text).toContain(count);
      press('Mood: good');
      press('Sleep: 8 hours');
      expect(notes()[TODAY]).toEqual({ date: TODAY, mood: 4, sleepHours: 8 });
      expect(render(Today, 'ios', 'en').text).toContain(count);
      expect(numbers()).toEqual(before);
      expect(logLookup(appStore.getState().logs)('walk', TODAY)).toBeNull();
    });
    it('shows on a day with nothing due, and before any activity exists', () => {
      const [walk, plants] = ['walk', 'plants'].map((id) => appStore.getState().activities.find((a) => a.id === id)!);
      const others = appStore.getState().activities.filter((a) => a.id !== 'walk' && a.id !== 'plants');
      expect(others).toEqual([]); // the other tests leave no activity behind
      appStore.deleteActivity('walk');
      expect(render(Today, 'android', 'en').text).toContain(`${t('today.freeDay', undefined, 'en').toUpperCase()}`);
      expect(find('Mood: okay')).toBeDefined();
      appStore.deleteActivity('plants');
      expect(render(Today, 'android', 'en').text).toContain(t('today.emptyTitle', undefined, 'en'));
      press('Sleep: 6 hours');
      expect(notes()[TODAY]).toEqual({ date: TODAY, mood: null, sleepHours: 6 });
      appStore.upsertActivity(walk);
      appStore.upsertActivity(plants);
    });
    it('takes taps over 44 points on each face, and on each hour 44 across and halfway to the next line of hours', () => {
      render(Today, 'android', 'en');
      for (const m of MOODS) expect(find(moodLabel(m, 'en'))?.style, String(m)).toMatchObject({ width: 44, height: 44 });
      for (const h of SLEEP_OPTIONS) {
        expect(find(sleepLabel(h, 'en'))?.hitSlop, String(h)).toEqual({ top: 2.8, bottom: 2.8 });
        expect(find(sleepLabel(h, 'en'))?.style, String(h)).toMatchObject({ minWidth: 44, minHeight: 36 }); // "4" is not a narrower target than "9.5"
      }
    });
    for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
      it(`draws the chosen face as the editor draws a chosen icon, and a pressed one tinted, in the ${mode} theme`, async () => {
        await appStore.setDailyNote(TODAY, { mood: 4 });
        const chosen = mix(th.bg, th.accent, 0.12);
        const rest = render(Today, 'ios', 'en', mode).html;
        expect(tag(rest, 'Mood: good')).toContain(`data-bg="${chosen}"`);
        expect(tag(rest, 'Mood: good')).toContain(`data-border-color="${th.accent}"`);
        expect(tag(rest, 'Mood: okay')).toContain('data-bg="transparent"');
        expect(tag(rest, 'Mood: okay')).toContain(`data-border-color="${th.line}"`);
        pointer.pressed = true;
        const pressed = render(Today, 'ios', 'en', mode).html;
        expect(tag(pressed, 'Mood: good')).toContain(`data-bg="${mix(chosen, th.text, 0.14)}"`);
        expect(tag(pressed, 'Mood: okay')).toContain(`data-bg="${rgba(th.text, 0.14)}"`);
      });
    }
  });

  describe('in Month', () => {
    beforeEach(() => appStore.setWellness(true));
    /** The row's days, day 1 first. */
    const cells = (lang: Lang) => pressables.filter((p) => p.label.startsWith(`${title(lang)}, `));
    /** The box a day draws: its fill, its line and, on today, its ring. */
    const box = (html: string, label: string) => html.match(new RegExp(`<button aria-label="${label}"[^>]*><div([^>]*)>`))?.[1] ?? '';
    const sheet = (date: string, onClose = () => {}) =>
      function DaySheet() {
        return createElement(WellnessSheet, { date, onClose });
      };

    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`adds one row under the activities, a day per column, the days with a mood or sleep filled (${os}, ${lang})`, async () => {
          await appStore.setDailyNote('2026-08-03', { mood: 4 });
          await appStore.setDailyNote('2026-08-26', { sleepHours: 6.5 });
          await appStore.setDailyNote(TODAY, { mood: 5, sleepHours: 8 });
          const { html, text } = render(Month, os, lang);
          // Under the last activity's row, over the legend: its name, with no frequency and no number.
          expect(text).toMatch(new RegExp(`Plants .*% ${title(lang)} ${t('states.done', undefined, lang)} `));
          expect(pressables.some((p) => p.label === title(lang))).toBe(false); // its header takes no tap
          const days = cells(lang);
          expect(days).toHaveLength(31);
          const good = moodLabel(4, lang);
          expect(days[2].label).toBe(dayLabel('2026-08-03', good, lang));
          expect(days[25].label).toBe(dayLabel('2026-08-26', sleepLabel(6.5, lang), lang));
          expect(days[26].label).toBe(dayLabel(TODAY, `${moodLabel(5, lang)}, ${sleepLabel(8, lang)}`, lang));
          expect(days[0].label).toBe(dayLabel('2026-08-01', empty(lang), lang));
          expect(days[30].label).toBe(dayLabel('2026-08-31', empty(lang), lang));
          // A day with either is filled in the sub-line grey; any other is the faint hairline of an off day.
          expect(box(html, days[2].label)).toContain(`data-bg="${dark.subtle}" data-border-color="transparent"`);
          expect(box(html, days[25].label)).toContain(`data-bg="${dark.subtle}"`);
          expect(box(html, days[0].label)).toContain(`data-bg="transparent" data-border-color="${rgba(dark.line, 0.55)}"`);
          expect(box(html, days[26].label)).toContain(`data-outline-color="${dark.kicker}"`); // today's ring
          expect(box(html, days[25].label)).not.toContain('data-outline-color');
        });
      }
    }
    it('takes taps as the days above it do: over each day and the gap after it, never over the next day', () => {
      render(Month, 'ios', 'en');
      const sundays = [2, 9, 16, 23, 30];
      expect(cells('en')).toHaveLength(31);
      cells('en').forEach((p, i) => {
        const day = i + 1;
        expect(p.hitSlop, `Aug ${day}`).toEqual({ top: 6, bottom: 6, left: day === 1 ? 6 : 0, right: day === 31 ? 6 : sundays.includes(day) ? 3.5 : 1.5 });
      });
    });
    for (const lang of LANGS) {
      it(`says a day to come is still to come, in the toast, and leaves it as it is (${lang})`, () => {
        render(Month, 'android', lang);
        const before = appStore.getState();
        press(dayLabel('2026-08-28', empty(lang), lang));
        expect(currentToast()).toBe(lang === 'es' ? 'El viernes 28 aún no ha llegado' : 'Friday 28 is still to come');
        expect(appStore.getState()).toBe(before);
        hideToast();
        press(dayLabel(TODAY, empty(lang), lang)); // today opens its sheet: no toast
        press(dayLabel('2026-08-01', empty(lang), lang));
        expect(currentToast()).toBeNull();
        expect(appStore.getState()).toBe(before);
      });
    }
    it('draws its filled days in each theme\'s own sub-line grey', async () => {
      await appStore.setDailyNote('2026-08-03', { mood: 2 });
      const { html } = render(Month, 'ios', 'en', 'light');
      expect(box(html, dayLabel('2026-08-03', moodLabel(2, 'en'), 'en'))).toContain(`data-bg="${light.subtle}"`);
    });
    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`a day's sheet names the day and sets or clears its mood and its sleep, each tap saved with a tick (${os}, ${lang})`, async () => {
          const day = '2026-08-12';
          await appStore.setDailyNote(day, { mood: 2 });
          const { html, text } = render(sheet(day), os, lang);
          expect(text).toContain(t('wellness.dayTitle', { date: formatShortDate(day, lang) }, lang));
          expect(text).toContain(`${t('wellness.mood', undefined, lang)} · ${t('wellness.moods.2', undefined, lang)}`);
          expect(tag(html, moodLabel(2, lang))).toContain('aria-selected="true"');
          expect(pressables.filter((p) => p.label.startsWith(t('wellness.mood', undefined, lang)) || p.label.startsWith(sleepLabel(4, lang).split(':')[0]))).toHaveLength(18);
          press(sleepLabel(6.5, lang));
          expect(notes()).toEqual({ [day]: { date: day, mood: 2, sleepHours: 6.5 } }); // that day, not today
          press(moodLabel(2, lang)); // the chosen face: cleared
          expect(notes()[day]).toEqual({ date: day, mood: null, sleepHours: 6.5 });
          render(sheet(day), os, lang);
          press(sleepLabel(6.5, lang));
          expect(notes()).toEqual({});
          expect(haptics.played).toEqual(Array(3).fill(FEEL.tick[os]));
        });
      }
    }
    it("the sheet's Done only closes it, and its faces sit on the sheet's surface", async () => {
      const day = '2026-08-12';
      await appStore.setDailyNote(day, { mood: 4, sleepHours: 7 });
      const closed = vi.fn();
      const { html } = render(sheet(day, closed), 'android', 'en');
      expect(tag(html, 'Mood: good')).toContain(`data-bg="${mix(dark.surface, dark.accent, 0.12)}"`);
      const before = appStore.getState();
      press(t('today.confirm', undefined, 'en'));
      expect(closed).toHaveBeenCalledTimes(1);
      expect(appStore.getState()).toBe(before);
      expect(haptics.played).toEqual([]);
    });
    it('comes with the grid: with no activity, Month keeps its invitation alone', () => {
      const kept = ['walk', 'plants'].map((id) => appStore.getState().activities.find((a) => a.id === id)!);
      for (const a of kept) appStore.deleteActivity(a.id);
      const { text } = render(Month, 'ios', 'en');
      expect(text).toContain(t('today.emptyTitle', undefined, 'en'));
      expect(text).not.toContain(title('en'));
      for (const a of kept) appStore.upsertActivity(a);
    });
  });

  describe('in Stats', () => {
    // 8 hours and a good mood on the even days ago, 6 hours and a low mood on the odd ones. Walk, due every day since
    // 1 August, was done on each of the 13 even days ago, and on 4 of the 13 odd ones; Plants was due yesterday, an
    // odd day ago, and was not done. So 13 of 13 on the days of more sleep, and 4 of 14 on the days of less.
    const walkDone = [...Array.from({ length: 13 }, (_, i) => 2 * (i + 1)), 1, 3, 5, 7];
    const logDays = async (count: number, what: (daysAgo: number) => { mood?: 1 | 2 | 3 | 4 | 5 | null; sleepHours?: number | null }) => {
      for (let n = 1; n <= count; n++) await appStore.setDailyNote(addDays(TODAY, -n), what(n));
    };
    const both = (n: number) => ({ mood: n % 2 ? (2 as const) : (4 as const), sleepHours: n % 2 ? 6 : 8 });
    const sleepLine = (lang: Lang, high: number, low: number) => t('wellness.statsSleep', { hours: 7, high, low }, lang);
    const moodLine = (lang: Lang, high: number, low: number) => t('wellness.statsMood', { high, low }, lang);
    const foot = (lang: Lang) => t('wellness.statsFoot', { days: 90 }, lang);
    beforeAll(() => { for (const n of walkDone) appStore.setLog('walk', addDays(TODAY, -n), 'done'); });
    afterAll(() => { for (const n of walkDone) appStore.setLog('walk', addDays(TODAY, -n), null); });
    beforeEach(() => appStore.setWellness(true));

    it('words the two lines as what happened, with the hours in full for a screen reader', () => {
      expect(sleepLine('en', 84, 61)).toBe('On days you sleep 7 h or more you complete 84%; with less, 61%.');
      expect(sleepLine('es', 84, 61)).toBe('Los días que duermes 7 h o más cumples el 84%; con menos, el 61%.');
      expect(t('wellness.statsSleepLabel', { hours: 7, high: 84, low: 61 }, 'en')).toBe('On days you sleep 7 hours or more you complete 84%; with less, 61%.');
      expect(t('wellness.statsSleepLabel', { hours: 7, high: 84, low: 61 }, 'es')).toBe('Los días que duermes 7 horas o más cumples el 84%; con menos, el 61%.');
      expect(moodLine('en', 84, 61)).toBe('On days you log a good or very good mood you complete 84%; on low or very low ones, 61%.');
      expect(moodLine('es', 84, 61)).toBe('Los días que registras un ánimo bueno o muy bueno cumples el 84%; con uno bajo o muy bajo, el 61%.');
      // No advice and no cause, in either language: what happened, and that it is not a why.
      for (const lang of LANGS) {
        expect(`${sleepLine(lang, 84, 61)} ${moodLine(lang, 84, 61)}`).not.toMatch(/should|try|better|because|causes?|helps?|deber|intenta|mejor|porque|causa|ayuda/i);
        expect(foot(lang)).toBe(lang === 'es' ? 'De los últimos 90 días, sobre lo que tocaba en cada uno. Dice lo que pasó, no por qué.' : 'From the last 90 days, over what was due on each. It says what happened, not why.');
      }
    });
    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`says what was completed on the days of 7 hours or more and with less, and by mood, last on the screen (${os}, ${lang})`, async () => {
          await logDays(30, both);
          const { html, text } = render(Stats, os, lang);
          // Under the trend, the way into the advanced stats where it shows (TR-97): locked on Android without Pro, not
          // drawn on iOS. The card is last either way.
          const entry = os === 'android' ? `${t('advanced.title', undefined, lang)} ${t('advanced.entryHelp', undefined, lang)} ${t('advanced.proTag', undefined, lang)} ` : '';
          expect(text.endsWith(`${t('stats.trendNow', undefined, lang)} ${entry}${title(lang)} ${sleepLine(lang, 100, 29)} ${moodLine(lang, 100, 29)} ${foot(lang)}`)).toBe(true);
          expect(html).toContain(`aria-label="${t('wellness.statsSleepLabel', { hours: 7, high: 100, low: 29 }, lang)}"`);
        });
        it(`stays last with Pro, under the entry that opens the advanced stats (${os}, ${lang})`, async () => {
          await logDays(30, both);
          pro.on = true;
          try {
            const { text } = render(Stats, os, lang);
            expect(text.endsWith(`${t('stats.trendNow', undefined, lang)} ${t('advanced.title', undefined, lang)} ${t('advanced.entryHelp', undefined, lang)} ${title(lang)} ${sleepLine(lang, 100, 29)} ${moodLine(lang, 100, 29)} ${foot(lang)}`)).toBe(true);
          } finally {
            pro.on = false;
          }
        });
      }
    }
    it('says nothing until 21 days have their hours of sleep', async () => {
      await logDays(20, both);
      expect(render(Stats, 'ios', 'en').text).not.toContain(title('en'));
      await appStore.setDailyNote(addDays(TODAY, -21), both(21));
      // 10 of 10 after 8 hours; after 6, Walk on 4 of 11 days and Plants not on its one: 4 of 12.
      expect(render(Stats, 'ios', 'en').text).toContain(sleepLine('en', 100, 33));
    });
    it('says nothing while every night is long, or every one short: there is no other group to set it against', async () => {
      await logDays(30, () => ({ sleepHours: 8 }));
      expect(render(Stats, 'android', 'en').text).not.toContain(title('en'));
      await logDays(30, () => ({ sleepHours: 5 }));
      expect(render(Stats, 'android', 'en').text).not.toContain(title('en'));
      await logDays(6, () => ({ sleepHours: 9 })); // six long nights are not a week of them yet
      expect(render(Stats, 'android', 'en').text).not.toContain(title('en'));
      await appStore.setDailyNote(addDays(TODAY, -7), { sleepHours: 9 });
      expect(render(Stats, 'android', 'en').text).toContain(title('en'));
    });
    it('shows the line that has its days and not the other', async () => {
      await logDays(30, (n) => ({ sleepHours: n % 2 ? 6 : 8 }));
      await logDays(12, (n) => ({ mood: n % 2 ? 1 : 5 }));
      const sleepOnly = render(Stats, 'ios', 'en').text;
      expect(sleepOnly).toContain(sleepLine('en', 100, 29));
      expect(sleepOnly).not.toContain('good or very good mood');
      await clearNotes();
      await logDays(30, (n) => ({ mood: n % 2 ? 1 : 5 }));
      await logDays(12, (n) => ({ sleepHours: n % 2 ? 6 : 8 }));
      const moodOnly = render(Stats, 'ios', 'en').text;
      expect(moodOnly).toContain(moodLine('en', 100, 29));
      expect(moodOnly).not.toContain('you sleep');
      // The middle face is in neither group: with it on every day there is nothing to say about the mood.
      await clearNotes();
      await logDays(30, () => ({ mood: 3 }));
      expect(render(Stats, 'ios', 'en').text).not.toContain(title('en'));
    });
    it('leaves archived activities out of its numbers, and reads every other one whichever row is picked', async () => {
      await logDays(30, both);
      // Done every day, then archived: counted, it would lift "with less" from 29% to 63%.
      appStore.upsertActivity({ ...newDraft('old', '2026-08-01'), name: 'Old', reminder: null, freq: { type: 'daily' }, archived: true, archivedOn: TODAY });
      for (let n = 1; n <= 26; n++) appStore.setLog('old', addDays(TODAY, -n), 'done');
      expect(render(Stats, 'ios', 'en').text).toContain(sleepLine('en', 100, 29));
      route.params = { y: '2026', m: '8', activity: 'plants', at: '1' }; // Stats opened on Plants alone
      const picked = render(Stats, 'ios', 'en');
      expect(picked.html).toContain('aria-selected="true"');
      expect(picked.text).toContain(sleepLine('en', 100, 29));
      appStore.deleteActivity('old');
    });
    it('waits, as the rest of Stats does, for a week of logs', async () => {
      await logDays(30, both);
      for (const n of walkDone) appStore.setLog('walk', addDays(TODAY, -n), null);
      const { text } = render(Stats, 'android', 'es');
      expect(text).toContain(t('stats.tooEarly', undefined, 'es'));
      expect(text).not.toContain(title('es'));
      for (const n of walkDone) appStore.setLog('walk', addDays(TODAY, -n), 'done');
    });
  });

  it('sends nothing to analytics: not the switch, not a mood, not the hours of sleep, from Today or from Month', async () => {
    render(Settings, 'android', 'en');
    press(title('en'));
    render(Today, 'android', 'en');
    press('Mood: low');
    press('Sleep: 5.5 hours');
    render(() => createElement(WellnessSheet, { date: '2026-08-20', onClose: () => {} }), 'android', 'en');
    press('Mood: very good');
    press('Sleep: 10 hours');
    render(Settings, 'android', 'en');
    press(title('en'));
    await settle();
    expect(Object.keys(notes())).toEqual([TODAY, '2026-08-20']);
    expect(events).toEqual([]);
  });
});

describe('Routines (TR-94)', () => {
  // A Wednesday. Water is a check, Stretch is logged in minutes, Read in pages; Gym is due Monday, Wednesday and Friday,
  // Piano on Tuesdays and Thursdays, so not today. Morning runs Water, Stretch (5 min) and Read (20 min).
  const DAY = '2026-12-02';
  let Routines: ComponentType;
  let RoutineScreen: ComponentType;
  let RunScreen: ComponentType;
  const add = (id: string, name: string, extra: Partial<Activity> = {}) =>
    appStore.upsertActivity({ ...newDraft(id, '2026-11-01'), name, reminder: null, freq: { type: 'daily' }, ...extra });
  const morning: Routine = { id: 'morning', name: 'Morning', activityIds: ['water', 'stretch', 'read'], stepMinutes: { stretch: 5, read: 20 } };
  const routines = () => appStore.getState().routines;
  const logOf = (id: string) => Object.values(appStore.getState().logs).find((l) => l.activityId === id && l.date === DAY);
  /** Nothing logged, no routine, the five activities as they start. */
  const reset = () => {
    for (const r of routines()) appStore.deleteRoutine(r.id);
    for (const l of Object.values(appStore.getState().logs)) appStore.setLog(l.activityId, l.date, null);
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    add('water', 'Water');
    add('stretch', 'Stretch', { record: 'minutes' });
    add('read', 'Read', { record: 'amount', unit: 'pages' });
    add('gym', 'Gym', { freq: { type: 'weekdays', days: [1, 3, 5] } });
    add('piano', 'Piano', { freq: { type: 'weekdays', days: [2, 4] } });
  };
  /** The style of the last control drawn labelled `label`. */
  const styleOf = (label: string) => [...pressables].reverse().find((p) => p.label === label)?.style;
  const labels = () => pressables.map((p) => p.label);
  /** Words of praise, of guilt or of a streak, which no screen of a routine says. */
  const DRAMA = /!|great|well done|congrat|awesome|streak|fail|missed|shame|bien hecho|felicidades|genial|racha|fallaste|culpa/i;
  const events: { event: string; props?: Record<string, unknown> }[] = [];

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${DAY}T07:00:00`));
    appStore.refreshToday();
    setAnalyticsSink({ track: (event, props) => { events.push({ event, props }); } });
    Routines = (await import('../../app/routines')).default;
    RoutineScreen = (await import('../../app/routine')).default;
    RunScreen = (await import('../../app/run')).default;
  });
  afterAll(() => {
    for (const r of routines()) appStore.deleteRoutine(r.id);
    for (const l of Object.values(appStore.getState().logs)) appStore.setLog(l.activityId, l.date, null);
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    setAnalyticsSink({ track: () => {} });
    vi.useRealTimers();
    appStore.refreshToday();
  });
  beforeEach(reset);
  afterEach(() => {
    hideToast();
    // A test that lets time pass (a double tap's 300 ms) leaves the clock where every test starts.
    vi.setSystemTime(new Date(`${DAY}T07:00:00`));
    events.length = 0;
    pointer.pressed = false;
    pointer.hovered = false;
    focus.all = false;
  });

  describe("Today's entry", () => {
    const START = { en: 'Start Morning · 3 steps · 25 min', es: 'Empezar Morning · 3 pasos · 25 min' };
    const HEARD = { en: 'Start Morning, 3 steps, 25 min', es: 'Empezar Morning, 3 pasos, 25 min' };

    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`offers a routine with steps due today above the list, and a tap opens its run (${os}, ${lang})`, () => {
          appStore.upsertRoutine(morning);
          const { text } = render(Today, os, lang);
          expect(text).toContain(START[lang]);
          // Above the list: after the count of the day, before the first row.
          expect(text.indexOf(START[lang])).toBeGreaterThan(text.indexOf(t('today.doneOf', { done: 0, total: 4 }, lang)));
          expect(text.indexOf(START[lang])).toBeLessThan(text.indexOf('Water'));
          expect(labels()).toContain(HEARD[lang]);
          // Opened with navigate, which finds a run already open: the second tap of a double tap opens no second one.
          press(HEARD[lang]);
          press(HEARD[lang]);
          expect(route.navigated).toEqual([{ pathname: '/run', params: { id: 'morning' } }, { pathname: '/run', params: { id: 'morning' } }]);
          expect(route.pushed).toEqual([]);
        });
      }
    }
    it('is not there with no routine: Today is drawn as it was, to the letter', () => {
      for (const id of ['water', 'stretch', 'read']) appStore.setLog(id, DAY, 'done');
      for (const os of ['ios', 'android'] as const) {
        for (const lang of LANGS) {
          const before = render(Today, os, lang);
          expect(before.text).not.toContain(t('routines.start', { name: 'Morning' }, lang));
          // A routine with nothing left today, and one with nothing due today, draw nothing either.
          appStore.upsertRoutine(morning);
          appStore.upsertRoutine({ id: 'tuesdays', name: 'Tuesdays', activityIds: ['piano'] });
          expect(render(Today, os, lang).html, `${os}, ${lang}`).toBe(before.html);
          for (const r of routines()) appStore.deleteRoutine(r.id);
        }
      }
    });
    it('counts what is left of it: a step logged already, however, is not counted again', () => {
      appStore.upsertRoutine(morning);
      appStore.setLog('stretch', DAY, 'min');
      expect(render(Today, 'ios', 'en').text).toContain('Start Morning · 2 steps · 20 min');
      appStore.setLog('read', DAY, 'skip');
      // One step, and no timer among what is left: no minutes.
      expect(render(Today, 'ios', 'en').text).toContain('Start Morning · 1 step ');
      expect(render(Today, 'android', 'es').text).toContain('Empezar Morning · 1 paso ');
      expect(labels()).toContain('Empezar Morning, 1 paso');
      appStore.setLog('water', DAY, 'done');
      expect(render(Today, 'ios', 'en').text).not.toContain('Start Morning');
    });
    it('passes over an archived activity while it is archived, and an activity that is not due today', () => {
      appStore.upsertRoutine({ ...morning, activityIds: ['water', 'stretch', 'read', 'piano', 'gym'] });
      expect(render(Today, 'ios', 'en').text).toContain('Start Morning · 4 steps · 25 min'); // Gym is due, Piano is not
      appStore.setArchived('read', true);
      expect(render(Today, 'ios', 'en').text).toContain('Start Morning · 3 steps · 5 min');
      appStore.setArchived('read', false);
      expect(render(Today, 'ios', 'en').text).toContain('Start Morning · 4 steps · 25 min');
    });
    it('offers each routine, in the order of the list', () => {
      appStore.upsertRoutine(morning);
      appStore.upsertRoutine({ id: 'lift', name: 'Lift', activityIds: ['gym', 'water'] });
      render(Today, 'ios', 'en');
      expect(labels().filter((l) => l.startsWith('Start '))).toEqual(['Start Morning, 3 steps, 25 min', 'Start Lift, 2 steps']);
      appStore.moveRoutine(1, 0);
      render(Today, 'ios', 'en');
      expect(labels().filter((l) => l.startsWith('Start '))).toEqual(['Start Lift, 2 steps', 'Start Morning, 3 steps, 25 min']);
    });
    for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
      it(`is an action in the accent's line, with a primary button's tints pressed and hovered and the ring for keyboard focus (${mode})`, () => {
        appStore.upsertRoutine(morning);
        render(Today, 'ios', 'en', mode);
        expect(styleOf(HEARD.en)).toMatchObject({ borderColor: th.accentLine, borderWidth: 1, backgroundColor: undefined, minHeight: 44 });
        expect(styleOf(HEARD.en)).not.toHaveProperty('outlineColor');
        pointer.pressed = true;
        render(Today, 'ios', 'en', mode);
        expect(styleOf(HEARD.en)?.backgroundColor).toBe(rgba(th.accent, 0.22));
        pointer.pressed = false;
        pointer.hovered = true;
        render(Today, 'ios', 'en', mode);
        expect(styleOf(HEARD.en)?.backgroundColor).toBe(rgba(th.accent, 0.12));
        focus.all = true;
        render(Today, 'ios', 'en', mode);
        expect(styleOf(HEARD.en)).toMatchObject({ outlineWidth: 2, outlineColor: th.accent, outlineOffset: 2 });
      });
    }
  });

  describe('in Settings', () => {
    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`has a row that opens the list (${os}, ${lang})`, () => {
          const { text } = render(Settings, os, lang);
          const row = t('routines.title', undefined, lang);
          // With the other rows that open something, before the exports.
          expect(text.indexOf(row)).toBeGreaterThan(text.indexOf(t('settings.morningSummary', undefined, lang)));
          expect(text.indexOf(row)).toBeLessThan(text.indexOf(t('settings.exportCsv', undefined, lang)));
          press(row);
          expect(route.navigated).toEqual(['/routines']);
          expect(route.pushed).toEqual([]);
          if (os === 'ios') expect(text).not.toMatch(PURCHASE_WORDS);
        });
      }
    }
  });

  describe('the list', () => {
    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`says what a routine is, lists each one with its steps and minutes, and offers a new one (${os}, ${lang})`, () => {
          appStore.upsertRoutine(morning);
          appStore.upsertRoutine({ id: 'lift', name: 'Lift', activityIds: ['gym'] });
          const { text } = render(Routines, os, lang);
          expect(text).toContain(t('routines.title', undefined, lang));
          expect(text).toContain(t('routines.intro', undefined, lang));
          expect(text).toContain(`Morning ${tCount('routines.steps', 3, {}, lang)} · 25 min`);
          expect(text).toContain(`Lift ${t('routines.stepsOne', undefined, lang)}`);
          expect(text).toContain(t('routines.orderHelp', undefined, lang));
          expect(text).not.toMatch(PURCHASE_WORDS);
          // A screen reader hears the row and what a tap does, and can move it.
          const row = pressables.find((p) => p.label === `Morning, ${tCount('routines.steps', 3, {}, lang)}, 25 min`);
          expect(row?.hint).toBe(t('routines.editHint', undefined, lang));
          expect(row?.actions.map((a) => a.label)).toEqual([t('editor.moveStepLater', undefined, lang)]);
          // Both with navigate: a double tap opens one form, never a second one under it with the routine as it was.
          press(row!.label);
          expect(route.navigated).toEqual([{ pathname: '/routine', params: { id: 'morning' } }]);
          press(t('routines.new', undefined, lang));
          expect(route.navigated.at(-1)).toBe('/routine');
          expect(route.pushed).toEqual([]);
        });
      }
    }
    it('moves a routine earlier or later for a screen reader, and a hold lifts it without opening it', () => {
      appStore.upsertRoutine(morning);
      appStore.upsertRoutine({ id: 'lift', name: 'Lift', activityIds: ['gym'] });
      render(Routines, 'ios', 'en');
      accessibilityAction('Lift, 1 step', 'moveEarlier');
      expect(routines().map((r) => r.name)).toEqual(['Lift', 'Morning']);
      render(Routines, 'android', 'en');
      accessibilityAction('Lift, 1 step', 'moveLater');
      expect(routines().map((r) => r.name)).toEqual(['Morning', 'Lift']);
      longPress('Lift, 1 step');
      expect(route.navigated).toEqual([]);
      expect(routines().map((r) => r.name)).toEqual(['Morning', 'Lift']);
    });
    it("says when a routine's reminder comes, in its row (TR-170)", () => {
      appStore.upsertRoutine({ ...morning, reminder: '07:30' });
      expect(render(Routines, 'ios', 'en').text).toContain('Morning 3 steps · 25 min · reminder at 07:30');
      expect(labels()).toContain('Morning, 3 steps, 25 min, reminder at 07:30');
      expect(render(Routines, 'android', 'es').text).toContain('recordatorio a las 07:30');
    });
    it('says how to change the order only when there is more than one, and counts no archived activity among the steps', () => {
      appStore.upsertRoutine(morning);
      appStore.setArchived('read', true);
      const { text } = render(Routines, 'ios', 'en');
      expect(text).toContain('Morning 2 steps · 5 min');
      expect(text).not.toContain(t('routines.orderHelp', undefined, 'en'));
    });
    it('with no activity to make one of, says to create an activity first, and offers no new routine', () => {
      for (const a of appStore.getState().activities) appStore.setArchived(a.id, true);
      for (const lang of LANGS) {
        const { text } = render(Routines, 'android', lang);
        expect(text).toContain(t('routines.needActivity', undefined, lang));
        expect(labels()).not.toContain(t('routines.new', undefined, lang));
      }
    });
    it('goes back to Settings: the screen under it, or Settings in its place after a link', () => {
      render(Routines, 'ios', 'en');
      press(t('routines.back', undefined, 'en'));
      expect(route.backs).toBe(1);
      route.canGoBack = false;
      render(Routines, 'android', 'es');
      press(t('routines.back', undefined, 'es'));
      expect(route.replaced).toEqual(['/(tabs)/settings']);
    });
    it("draws the app's toast, which a save or a delete shows as the form over it closes", () => {
      showToast('Routine created');
      expect(render(Routines, 'ios', 'en').text).toContain('Routine created');
    });
    for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
      it(`shows a row pressed, hovered and focused as a row the canvas gives no state (${mode})`, () => {
        appStore.upsertRoutine(morning);
        const row = () => {
          render(Routines, 'ios', 'en', mode);
          return styleOf('Morning, 3 steps, 25 min');
        };
        expect(row()).toMatchObject({ backgroundColor: undefined, borderBottomColor: th.surface2, minHeight: 44 });
        pointer.pressed = true;
        expect(row()?.backgroundColor).toBe(rgba(th.text, 0.14));
        pointer.pressed = false;
        pointer.hovered = true;
        expect(row()?.backgroundColor).toBe(rgba(th.text, 0.07));
        focus.all = true;
        expect(row()).toMatchObject({ outlineWidth: 2, outlineColor: th.accent, outlineOffset: -2 });
      });
    }
  });

  describe('a routine being made', () => {
    it('offers one reminder for the whole routine, off at first, and says its steps then send none of their own (TR-170)', () => {
      for (const os of ['ios', 'android'] as const) {
        for (const lang of LANGS) {
          const { text, html } = render(RoutineScreen, os, lang);
          expect(text).toContain(t('routines.reminderHelp', undefined, lang));
          expect(html).toContain(`aria-label="${t('editor.reminder', undefined, lang)}"`);
          expect(html).not.toMatch(/aria-checked="true"/);
        }
      }
    });
    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`opens empty, with the activities it can take, archived ones left out (${os}, ${lang})`, () => {
          appStore.setArchived('gym', true);
          const { text, html } = render(RoutineScreen, os, lang);
          expect(text).toContain(t('routines.new', undefined, lang));
          expect(text).toContain(t('routines.stepsEmpty', undefined, lang));
          expect(html).toContain(`data-placeholder="${t('routines.namePlaceholder', undefined, lang)}"`);
          expect(html).toContain('data-max-length="30"');
          const adds = labels().filter((l) => l.startsWith(t('routines.addStep', { name: '' }, lang)));
          expect(adds).toEqual(['Water', 'Stretch', 'Read', 'Piano'].map((name) => t('routines.addStep', { name }, lang)));
          expect(labels()).toContain(t('routines.create', undefined, lang));
          expect(labels()).not.toContain(t('routines.delete', undefined, lang));
          expect(text).not.toMatch(PURCHASE_WORDS);
        });
        it(`stops Create at what is missing, tells a screen reader, and saves nothing (${os}, ${lang})`, () => {
          render(RoutineScreen, os, lang);
          press(t('routines.create', undefined, lang));
          expect(announced).toEqual([os === 'ios' ? { message: t('routines.errName', undefined, lang), queue: true } : { message: t('routines.errName', undefined, lang) }]);
          expect(routines()).toEqual([]);
          expect(currentToast()).toBeNull();
          expect(haptics.played).toEqual([]);
          expect(route.backs).toBe(0);
        });
      }
    }
    it('goes back with nothing changed, asking nothing', () => {
      render(RoutineScreen, 'ios', 'en');
      press(t('editor.cancel', undefined, 'en'));
      expect(alerts).toEqual([]);
      expect(route.backs).toBe(1);
    });
    it('ends where the keyboard starts on Android, as the activity editor does; on iOS the form insets itself', () => {
      expect(render(RoutineScreen, 'android', 'en').html).toContain('data-behavior="height"');
      expect(render(RoutineScreen, 'ios', 'en').html).not.toContain('data-behavior');
    });
  });

  describe('a routine being changed', () => {
    beforeEach(() => {
      appStore.upsertRoutine(morning);
      route.params = { id: 'morning' };
    });
    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`opens with its name, its steps in order with their timers, and what it can still take (${os}, ${lang})`, () => {
          appStore.setArchived('read', true);
          const { text, html } = render(RoutineScreen, os, lang);
          expect(text).toContain(t('routines.edit', undefined, lang));
          expect(html).toContain('data-value="Morning"');
          const timer = [t('routines.noTimer', undefined, lang), '5 min', t('stats.archived', undefined, lang)];
          expect(labels().filter((l) => l.startsWith(t('routines.stepLabel', { n: '', name: '', timer: '' }, lang).split(' ')[0]))).toEqual(
            ['Water', 'Stretch', 'Read'].map((name, i) => t('routines.stepLabel', { n: i + 1, name, timer: timer[i] }, lang)),
          );
          expect(text).toContain(`1 Water ${timer[0]}`);
          expect(text).toContain(`2 Stretch 5 min`);
          expect(text).toContain(`3 Read ${timer[2]}`); // archived: still a step, and its row says so
          expect(text).toContain(t('routines.stepsHelp', undefined, lang));
          expect(labels()).toContain(t('routines.addStep', { name: 'Gym' }, lang));
          expect(labels()).not.toContain(t('routines.addStep', { name: 'Water' }, lang));
        });
        it(`saves, says so in the verb of its button with the feel of a save, and goes back to the list (${os}, ${lang})`, () => {
          render(RoutineScreen, os, lang);
          press(t('editor.save', undefined, lang));
          expect(routines()).toEqual([morning]);
          expect(currentToast()).toBe(t('editor.saved', undefined, lang));
          expect(haptics.played).toEqual([FEEL.saved[os]]);
          expect(route.backs).toBe(1);
          expect(alerts).toEqual([]);
        });
        it(`deletes after asking, keeps its activities, and says so (${os}, ${lang})`, () => {
          render(RoutineScreen, os, lang);
          press(t('routines.delete', undefined, lang));
          expect(alerts.at(-1)).toMatchObject({ title: t('routines.deleteConfirm', { name: 'Morning' }, lang), buttons: [t('editor.cancel', undefined, lang), t('routines.delete', undefined, lang)] });
          expect(routines()).toEqual([morning]); // not before the answer
          tapAlert(t('routines.delete', undefined, lang));
          expect(routines()).toEqual([]);
          expect(appStore.getState().activities).toHaveLength(5);
          expect(currentToast()).toBe(t('routines.deleted', undefined, lang));
          expect(route.backs).toBe(1);
        });
      }
    }
    it('with nothing under it (a link), leaves for the list', () => {
      route.canGoBack = false;
      render(RoutineScreen, 'android', 'en');
      press(t('editor.save', undefined, 'en'));
      expect(route.replaced).toEqual(['/routines']);
    });
    it('drops a step whose activity was deleted since, and with its last step the routine itself', () => {
      appStore.deleteActivity('stretch');
      const { text } = render(RoutineScreen, 'ios', 'en');
      expect(text).toContain('1 Water No timer');
      expect(text).toContain('2 Read 20 min');
      appStore.deleteActivity('water');
      appStore.deleteActivity('read');
      expect(routines()).toEqual([]);
      expect(render(RoutineScreen, 'ios', 'en').text).toContain(t('routines.new', undefined, 'en'));
    });
  });

  describe("a routine's form", () => {
    const calls = { changed: [] as Routine[], opened: [] as (string | null)[], dragging: [] as boolean[], saved: 0, deleted: 0 };
    const form = { draft: morning, existing: true, shown: [] as ('name' | 'steps')[], openStep: null as string | null };
    function FormHarness() {
      return createElement(RoutineForm, {
        ...form,
        activities: appStore.getState().activities,
        scrollEnabled: true,
        onChange: (next) => calls.changed.push(next),
        onOpenStep: (id) => calls.opened.push(id),
        onDragChange: (on) => calls.dragging.push(on),
        onSave: () => { calls.saved += 1; },
        onDelete: () => { calls.deleted += 1; },
      });
    }
    afterEach(() => {
      Object.assign(calls, { changed: [], opened: [], dragging: [], saved: 0, deleted: 0 });
      Object.assign(form, { draft: morning, existing: true, shown: [], openStep: null });
    });
    const step = (n: number, name: string, timer: string, lang: Lang) => t('routines.stepLabel', { n, name, timer }, lang);

    for (const lang of LANGS) {
      it(`takes an activity as its last step with a tap (${lang})`, () => {
        render(FormHarness, 'ios', lang);
        press(t('routines.addStep', { name: 'Gym' }, lang));
        expect(calls.changed).toEqual([withStep(morning, 'gym')]);
        expect(calls.changed[0].activityIds).toEqual(['water', 'stretch', 'read', 'gym']);
      });
      it(`opens a step with a tap, lifts it with a hold, and moves it earlier or later for a screen reader (${lang})`, () => {
        render(FormHarness, 'android', lang);
        const none = t('routines.noTimer', undefined, lang);
        const earlier = t('editor.moveStepEarlier', undefined, lang);
        const later = t('editor.moveStepLater', undefined, lang);
        const actions = (label: string) => pressables.find((p) => p.label === label)?.actions.map((a) => a.label);
        expect(actions(step(1, 'Water', none, lang))).toEqual([later]);
        expect(actions(step(2, 'Stretch', '5 min', lang))).toEqual([earlier, later]);
        expect(actions(step(3, 'Read', '20 min', lang))).toEqual([earlier]);
        expect(pressables.find((p) => p.label === step(2, 'Stretch', '5 min', lang))?.hint).toBe(t('routines.stepHint', undefined, lang));
        press(step(2, 'Stretch', '5 min', lang));
        expect(calls.opened).toEqual(['stretch']);
        longPress(step(3, 'Read', '20 min', lang));
        expect(calls.dragging).toEqual([true]);
        expect(calls.changed).toEqual([]); // a hold changes nothing by itself
        accessibilityAction(step(3, 'Read', '20 min', lang), 'moveEarlier');
        accessibilityAction(step(1, 'Water', none, lang), 'moveLater');
        expect(calls.changed).toEqual([withStepMoved(morning, 2, 1), withStepMoved(morning, 0, 1)]);
        expect(calls.changed[0].activityIds).toEqual(['water', 'read', 'stretch']);
      });
      it(`says each error under its field once Save was tapped, and none before (${lang})`, () => {
        form.draft = { id: 'new', name: '', activityIds: [] };
        form.existing = false;
        const before = render(FormHarness, 'ios', lang).text;
        expect(before).not.toContain(t('routines.errName', undefined, lang));
        expect(before).not.toContain(t('routines.errSteps', undefined, lang));
        form.shown = ['name', 'steps'];
        const { text, html } = render(FormHarness, 'ios', lang);
        expect(text).toContain(t('routines.errName', undefined, lang));
        expect(text).toContain(t('routines.errSteps', undefined, lang));
        expect(html).toContain(`<span data-color="${dark.danger}">${t('routines.errName', undefined, lang)}</span>`);
        press(t('routines.create', undefined, lang));
        expect(calls.saved).toBe(1);
      });
      it(`sets a step's timer in its sheet: none, one of the usual ones, or any other minute by minute (${lang})`, () => {
        form.openStep = 'stretch';
        const { html, text } = render(FormHarness, 'ios', lang);
        const none = t('routines.noTimer', undefined, lang);
        expect(text).toContain(t('routines.timerHelp', undefined, lang));
        const selected = (label: string) => html.match(/<button [^>]*>/g)?.find((tag) => tag.includes(`aria-label="${label}"`))?.match(/aria-selected="(\w+)"/)?.[1];
        expect([selected(none), selected('5 min'), selected('10 min')]).toEqual(['false', 'true', 'false']);
        press('10 min');
        press(none);
        press(`${t('routines.timer', undefined, lang)} +`);
        expect(calls.changed).toEqual([withStepMinutes(morning, 'stretch', 10), withStepMinutes(morning, 'stretch', null), withStepMinutes(morning, 'stretch', 6)]);
        expect(calls.changed.map((r) => r.stepMinutes)).toEqual([{ stretch: 10, read: 20 }, { read: 20 }, { stretch: 6, read: 20 }]);
        press(t('app.close', undefined, lang));
        expect(calls.opened).toEqual([null]);
      });
      it(`takes a step out of the routine from its sheet (${lang})`, () => {
        form.openStep = 'stretch';
        render(FormHarness, 'android', lang);
        press(t('routines.removeStep', undefined, lang));
        expect(calls.changed).toEqual([withoutStep(morning, 'stretch')]);
        expect(calls.changed[0]).toEqual({ ...morning, activityIds: ['water', 'read'], stepMinutes: { read: 20 } });
        expect(calls.opened).toEqual([null]);
      });
    }
    it('shows no minute stepper for a step with no timer, and no sheet while none is open', () => {
      expect(render(FormHarness, 'ios', 'en').html).not.toContain('<dialog');
      form.openStep = 'water';
      const { html } = render(FormHarness, 'ios', 'en');
      expect(html).toContain('<dialog');
      expect(labels()).not.toContain('Timer +');
      expect(html.match(/<button [^>]*>/g)?.find((tag) => tag.includes('aria-label="No timer"'))).toContain('aria-selected="true"');
    });
    it('says so when every activity is a step already, and offers Delete only for a routine that exists', () => {
      form.draft = { ...morning, activityIds: ['water', 'stretch', 'read', 'gym', 'piano'] };
      expect(render(FormHarness, 'ios', 'en').text).toContain(t('routines.allAdded', undefined, 'en'));
      press(t('routines.delete', undefined, 'en'));
      expect(calls.deleted).toBe(1);
      form.existing = false;
      render(FormHarness, 'ios', 'en');
      expect(labels()).not.toContain(t('routines.delete', undefined, 'en'));
    });
  });

  describe('rows put in order', () => {
    const calls = { pressed: [] as number[], moved: [] as [number, number][], dragging: [] as boolean[] };
    function RowsHarness() {
      return createElement(ReorderRows, {
        rows: ['One', 'Two', 'Three'].map((label) => ({ key: label, label, content: label })),
        onPress: (i) => calls.pressed.push(i),
        onMove: (from, to) => calls.moved.push([from, to]),
        onDragChange: (on) => calls.dragging.push(on),
      });
    }
    afterEach(() => Object.assign(calls, { pressed: [], moved: [], dragging: [] }));

    it('open with a tap, lift with a hold that opens nothing, and move one place for a screen reader', () => {
      render(RowsHarness, 'ios', 'en');
      press('Two');
      expect(calls.pressed).toEqual([1]);
      longPress('Three');
      expect(calls).toEqual({ pressed: [1], moved: [], dragging: [true] });
      accessibilityAction('Three', 'moveEarlier');
      accessibilityAction('One', 'moveLater');
      expect(calls.moved).toEqual([[2, 1], [0, 1]]);
      expect(() => accessibilityAction('One', 'moveEarlier')).toThrow(); // the first has nowhere earlier to go
      expect(() => accessibilityAction('Three', 'moveLater')).toThrow();
    });
  });

  describe('a run, as it is drawn', () => {
    const T0 = Date.UTC(2026, 11, 2, 7, 0, 0);
    const MIN = 60_000;
    const calls = { done: 0, skipped: 0, previous: 0, toggled: 0, left: 0 };
    const view = { routine: morning, run: null as Run | null, now: T0, started: null as RunStep[] | null };
    /** The steps Morning offers today, as the store has them now. */
    const steps = (routine: Routine = view.routine) => {
      const s = appStore.getState();
      return runSteps(routine, s.activities, DAY, logLookup(s.logs));
    };
    function RunHarness() {
      // The steps a run hands its view are the ones it started with (`view.started`): here, unless a test starts one
      // earlier, a run that starts as it is drawn.
      const offered = view.started ?? steps();
      return createElement(RunView, {
        routine: view.routine,
        steps: offered,
        run: view.run ?? startRun(offered),
        now: view.now,
        day: DAY,
        onDone: () => { calls.done += 1; },
        onSkip: () => { calls.skipped += 1; },
        onPrevious: () => { calls.previous += 1; },
        onToggleTimer: () => { calls.toggled += 1; },
        onLeave: () => { calls.left += 1; },
      });
    }
    /** A run of Morning at its step `at`, the timers as given. */
    const at = (index: number, timers: Run['timers'] = {}): Run => ({ ...startRun(steps()), at: index, timers });
    afterEach(() => {
      Object.assign(calls, { done: 0, skipped: 0, previous: 0, toggled: 0, left: 0 });
      Object.assign(view, { routine: morning, run: null, now: T0, started: null });
    });

    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`shows the step, where the run is, Done and "Skip this step", and no Previous on the first (${os}, ${lang})`, () => {
          const { text } = render(RunHarness, os, lang);
          expect(text).toContain(`Morning ${t('routines.stepOf', { n: 1, total: 3 }, lang)}`);
          expect(text).toContain('Water');
          expect(labels()).toEqual([t('routines.leave', undefined, lang), t('routines.done', undefined, lang), t('routines.skipStep', undefined, lang)]);
          press(t('routines.done', undefined, lang));
          press(t('routines.skipStep', undefined, lang));
          press(t('routines.leave', undefined, lang));
          expect(calls).toEqual({ done: 1, skipped: 1, previous: 0, toggled: 0, left: 1 });
          expect(text).not.toMatch(DRAMA);
          expect(text).not.toMatch(PURCHASE_WORDS);
        });
        it(`gives a step with minutes its timer: to start, counting, paused, and at its end (${os}, ${lang})`, () => {
          view.run = at(1);
          let { text, html } = render(RunHarness, os, lang);
          expect(text).toContain(`Stretch 5:00 ${t('routines.startTimer', undefined, lang)}`);
          expect(html).toContain(`aria-label="${t('routines.timeLeft', { time: '5:00' }, lang)}"`);
          expect(labels()).toContain(t('routines.previous', undefined, lang));
          press(t('routines.startTimer', undefined, lang));
          press(t('routines.previous', undefined, lang));
          expect(calls).toMatchObject({ toggled: 1, previous: 1 });
          // Started 65 seconds ago.
          view.run = at(1, { stretch: startTimer(NO_TIMER, T0 - 65_000, 5) });
          ({ text } = render(RunHarness, os, lang));
          expect(text).toContain(`Stretch 3:55 ${t('routines.pauseTimer', undefined, lang)}`);
          // Paused after 90 seconds, some time ago: the pause does not count.
          view.run = at(1, { stretch: pauseTimer(startTimer(NO_TIMER, T0 - 60 * MIN, 5), T0 - 60 * MIN + 90_000, 5) });
          ({ text } = render(RunHarness, os, lang));
          expect(text).toContain(`Stretch 3:30 ${t('routines.resumeTimer', undefined, lang)}`);
          // Started six minutes ago: it stopped at its five.
          view.run = at(1, { stretch: startTimer(NO_TIMER, T0 - 6 * MIN, 5) });
          ({ text, html } = render(RunHarness, os, lang));
          expect(text).toContain(`Stretch 0:00 ${t('routines.timeUp', undefined, lang)}`);
          expect(html.replace(/&#x27;/g, "'")).toContain(`aria-label="${t('routines.timeUp', undefined, lang)}"`);
          expect(labels()).not.toContain(t('routines.pauseTimer', undefined, lang));
          expect(labels()).toContain(t('routines.done', undefined, lang)); // Done is still there
        });
        it(`shows a step already logged today as what it was logged as, with nothing to do but go on (${os}, ${lang})`, () => {
          appStore.setLog('water', DAY, 'done');
          appStore.setLog('stretch', DAY, 'min', { value: 12 });
          appStore.setLog('read', DAY, 'skip', { reason: 'noTime' });
          const logged = [t('states.done', undefined, lang), `${t('states.min', undefined, lang)} · 12 min`, t('states.skip', undefined, lang)];
          for (const [i, name] of ['Water', 'Stretch', 'Read'].entries()) {
            view.run = at(i);
            const { text } = render(RunHarness, os, lang);
            expect(text, name).toContain(`${name} ${t('routines.already', { state: logged[i] }, lang)}`);
            expect(labels()).toContain(t('routines.next', undefined, lang));
            expect(labels()).not.toContain(t('routines.done', undefined, lang));
            expect(labels()).not.toContain(t('routines.skipStep', undefined, lang));
            expect(labels()).not.toContain(t('routines.startTimer', undefined, lang));
          }
          press(t('routines.next', undefined, lang));
          expect(calls).toMatchObject({ done: 0, skipped: 1 });
        });
        it(`lists at its end what was done, in the words of the states, with no praise and no guilt (${os}, ${lang})`, () => {
          appStore.setLog('water', DAY, 'done');
          appStore.setLog('stretch', DAY, 'done', { value: 5 });
          view.run = at(3);
          const { text } = render(RunHarness, os, lang);
          expect(text).toContain(t('routines.end', undefined, lang).toUpperCase());
          expect(text).toContain(t('today.doneOf', { done: 2, total: 3 }, lang));
          expect(text).toContain(`Water ${t('states.done', undefined, lang)}`);
          expect(text).toContain(`Stretch ${t('states.done', undefined, lang)} · 5 min`);
          expect(text).toContain(`Read ${t('states.pending', undefined, lang)}`);
          expect(text).toContain(t('routines.pendingStays', undefined, lang));
          expect(text).not.toMatch(DRAMA);
          expect(labels()).toEqual([t('routines.leave', undefined, lang), t('routines.backToToday', undefined, lang), t('routines.previous', undefined, lang)]);
          press(t('routines.backToToday', undefined, lang));
          press(t('routines.previous', undefined, lang));
          expect(calls).toMatchObject({ left: 1, previous: 1 });
          // With every step logged, nothing is said to be pending.
          appStore.setLog('read', DAY, 'done', { value: 2.5 });
          const all = render(RunHarness, os, lang).text;
          expect(all).toContain(t('today.doneOf', { done: 3, total: 3 }, lang));
          expect(all).toContain(`Read ${t('states.done', undefined, lang)} · ${lang === 'es' ? '2,5' : '2.5'} pages`);
          expect(all).not.toContain(t('routines.pendingStays', undefined, lang));
        });
      }
    }
    it('counts its timer from clock times: an hour away from the app is an hour off the timer', () => {
      view.routine = { ...morning, stepMinutes: { stretch: 90 } };
      view.run = at(1, { stretch: startTimer(NO_TIMER, T0, 90) });
      expect(render(RunHarness, 'ios', 'en').text).toContain('Stretch 1:30:00 Pause');
      view.now = T0 + 61 * MIN; // nothing ticked in between
      expect(render(RunHarness, 'ios', 'en').text).toContain('Stretch 29:00 Pause');
      view.now = T0 + 5 * 60 * MIN;
      expect(render(RunHarness, 'ios', 'en').text).toContain("Stretch 0:00 Time's up");
    });
    it('keeps the time a step ran when the run comes back to it', () => {
      let run = toggleTimer(at(1), T0, 5);
      run = goOn(run, T0 + 2 * MIN, 5); // left for Read after two minutes: the timer is paused there
      view.run = { ...run, at: 1 };
      view.now = T0 + 30 * MIN;
      expect(render(RunHarness, 'android', 'es').text).toContain('Stretch 3:00 Continuar');
    });
    it("names the step of a cycle in Today's words", () => {
      add('lift', 'Lift', { start: DAY, freq: { type: 'cycle', steps: [{ label: 'Push' }, { label: 'Pull' }, { label: 'Rest', rest: true }] } });
      view.routine = { id: 'c', name: 'Gym day', activityIds: ['lift'] };
      expect(render(RunHarness, 'ios', 'en').text).toContain('Lift Today: Push · cycle of 3');
      expect(render(RunHarness, 'ios', 'es').text).toContain('Lift Hoy: Push · ciclo de 3');
    });
    it('keeps the steps a run started with, each shown as the day has it now', () => {
      // Plants counts from the last time: due today while its last time is long past.
      add('plants', 'Plants', { freq: { type: 'everyN', n: 3, anchor: 'relative' } });
      view.routine = { id: 'm', name: 'Morning', activityIds: ['water', 'plants', 'read'] };
      view.started = steps();
      expect(view.started.map((s) => s.activity.id)).toEqual(['water', 'plants', 'read']);
      // While the run is open, Water is logged (the run's own Done, or a reminder's button), and a reminder from the
      // day before logs Plants then, which leaves it not due today.
      appStore.setLog('water', DAY, 'done');
      appStore.setLog('plants', '2026-12-01', 'done');
      expect(steps().map((s) => s.activity.id)).toEqual(['water', 'read']);
      view.run = { ...startRun(view.started), at: 0 };
      let { text } = render(RunHarness, 'ios', 'en');
      expect(text).toContain('Water Logged today: done');
      expect(labels()).toEqual(['Leave the routine', 'Next']);
      // Plants is still its second step of three, to do or to skip, and the steps after it can be reached.
      view.run = { ...view.run, at: 1 };
      ({ text } = render(RunHarness, 'ios', 'en'));
      expect(text).toContain('Morning Step 2 of 3');
      expect(text).toContain('Plants');
      expect(labels()).toEqual(['Leave the routine', 'Done', 'Previous', 'Skip this step']);
      view.run = { ...view.run, at: 2 };
      expect(render(RunHarness, 'android', 'en').text).toContain('Read');
      view.run = { ...view.run, at: 3 };
      ({ text } = render(RunHarness, 'android', 'en'));
      expect(text).toContain('1 of 3 done');
      expect(text).toContain('Water done Plants pending Read pending');
    });
    it('says so when nothing of the routine is due today', () => {
      view.routine = { id: 't', name: 'Tuesdays', activityIds: ['piano'] };
      for (const lang of LANGS) {
        const { text } = render(RunHarness, 'ios', lang);
        expect(text).toContain(t('routines.nothingDue', undefined, lang));
        expect(labels()).toEqual([t('routines.leave', undefined, lang), t('routines.backToToday', undefined, lang)]);
      }
    });
    it('draws its bar as far as the run has gone, and the timer in the ink of the theme, the accent at its end', () => {
      for (const [mode, th] of [['dark', dark], ['light', light]] as const) {
        view.run = at(1);
        expect(render(RunHarness, 'ios', 'en', mode).html).toContain(`data-color="${th.text}">5:00</span>`);
        view.run = at(1, { stretch: startTimer(NO_TIMER, T0 - 6 * MIN, 5) });
        expect(render(RunHarness, 'ios', 'en', mode).html).toContain(`data-color="${th.accentText}">0:00</span>`);
      }
    });
  });

  describe('a run', () => {
    beforeEach(() => {
      appStore.upsertRoutine({ ...morning, activityIds: ['piano', 'water', 'stretch', 'read'] });
      route.params = { id: 'morning' };
    });
    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`offers only the steps due today, and Done logs the step through the store and goes on (${os}, ${lang})`, async () => {
          const { text } = render(RunScreen, os, lang);
          expect(text).toContain(`Morning ${t('routines.stepOf', { n: 1, total: 3 }, lang)}`); // Piano is not due on a Wednesday
          expect(text).toContain('Water');
          press(t('routines.done', undefined, lang));
          await settle();
          expect(logOf('water')).toMatchObject({ state: 'done', value: null });
          expect(haptics.played).toEqual([FEEL.done[os]]);
          expect(events).toEqual([{ event: 'complete', props: { type: 'daily', source: 'routine' } }]);
          const said = `${t('routines.stepOf', { n: 2, total: 3 }, lang)}: Stretch`;
          expect(announced).toEqual([os === 'ios' ? { message: said, queue: true } : { message: said }]);
          // Opened again, it starts at the first step still to do.
          expect(render(RunScreen, os, lang).text).toContain(`Morning ${t('routines.stepOf', { n: 2, total: 3 }, lang)}`);
        });
        it(`"Skip this step" logs nothing and goes on, and Previous goes back (${os}, ${lang})`, async () => {
          appStore.setLog('water', DAY, 'done');
          render(RunScreen, os, lang); // at Stretch
          const before = appStore.getState().logs;
          press(t('routines.skipStep', undefined, lang));
          vi.advanceTimersByTime(STEP_SETTLE_MS);
          press(t('routines.previous', undefined, lang));
          await settle();
          expect(appStore.getState().logs).toBe(before);
          expect(events).toEqual([]);
          expect(haptics.played).toEqual([]);
          expect(announced.map((a) => a.message)).toEqual([`${t('routines.stepOf', { n: 3, total: 3 }, lang)}: Read`, `${t('routines.stepOf', { n: 1, total: 3 }, lang)}: Water`]);
        });
      }
    }
    it('takes the second tap of a double tap as no tap: the step drawn in its place is not logged, skipped or left', async () => {
      // The next step's buttons are drawn where this one's were. Here the screen is drawn once, so both taps reach
      // the same step: one "Done" is logged, told and felt, and the second changes nothing.
      for (const os of ['ios', 'android'] as const) {
        reset();
        appStore.upsertRoutine({ ...morning, activityIds: ['piano', 'water', 'stretch', 'read'] });
        events.length = 0;
        render(RunScreen, os, 'en');
        press('Done');
        press('Done');
        vi.advanceTimersByTime(STEP_SETTLE_MS - 1);
        press('Done');
        press('Skip this step');
        await settle();
        expect(events, os).toEqual([{ event: 'complete', props: { type: 'daily', source: 'routine' } }]);
        expect(haptics.played, os).toEqual([FEEL.done[os]]);
        expect(announced.map((a) => a.message), os).toEqual(['Step 2 of 3: Stretch']);
        // Once the step has been on screen for the time of a double tap, a tap is a tap again.
        vi.advanceTimersByTime(1);
        press('Skip this step');
        expect(announced.map((a) => a.message), os).toEqual(['Step 2 of 3: Stretch', 'Step 2 of 3: Stretch']);
        // "Skip this step" and "Previous" too: a double tap passes one step, not two.
        appStore.setLog('water', DAY, 'done');
        render(RunScreen, os, 'en'); // at Stretch
        press('Skip this step');
        press('Skip this step');
        press('Previous');
        expect(announced.map((a) => a.message), os).toEqual(['Step 3 of 3: Read']);
        vi.advanceTimersByTime(STEP_SETTLE_MS);
        press('Previous');
        press('Previous');
        press('Skip this step');
        expect(announced.map((a) => a.message), os).toEqual(['Step 3 of 3: Read', 'Step 1 of 3: Water']);
        haptics.played.length = 0;
      }
    });
    it('logs no value for minutes with no timer run, for an amount or for a check', async () => {
      for (const [id, name] of [['water', 'Water'], ['stretch', 'Stretch'], ['read', 'Read']]) {
        expect(render(RunScreen, 'ios', 'en').text).toContain(name);
        press('Done');
        await settle();
        expect(logOf(id), id).toMatchObject({ state: 'done', value: null });
      }
      expect(events.map((e) => e.props)).toEqual([{ type: 'daily', source: 'routine' }, { type: 'daily', source: 'routine' }, { type: 'daily', source: 'routine' }]);
      // After the last step a screen reader is told the run is at its end, which says what was done.
      expect(announced.at(-1)?.message).toBe(t('routines.end', undefined, 'en'));
      const { text } = render(RunScreen, 'ios', 'en');
      expect(text).toContain('3 of 3 done');
      expect(text).toContain('Water done Stretch done Read done');
    });
    it('keeps what was logged when it is left halfway', async () => {
      render(RunScreen, 'android', 'en');
      press('Done');
      await settle();
      render(RunScreen, 'android', 'en');
      press(t('routines.leave', undefined, 'en'));
      expect(route.backs).toBe(1);
      expect(logOf('water')).toMatchObject({ state: 'done' });
      expect(logOf('stretch')).toBeUndefined();
      // Today still offers what is left of it.
      expect(render(Today, 'android', 'en').text).toContain('Start Morning · 2 steps · 25 min');
    });
    it('leaves for Today when nothing is under it (a link)', () => {
      route.canGoBack = false;
      render(RunScreen, 'ios', 'en');
      press(t('routines.leave', undefined, 'en'));
      expect(route.replaced).toEqual(['/(tabs)']);
    });
    it('leaves a step already logged as it is: its state, its value and its note', async () => {
      appStore.setLog('stretch', DAY, 'min', { value: 3, note: 'stiff' });
      appStore.setLog('read', DAY, 'skip', { reason: 'noTime' });
      render(RunScreen, 'ios', 'en'); // Water is the only step still to do
      press('Done');
      await settle();
      expect(logOf('water')).toMatchObject({ state: 'done' });
      expect(logOf('stretch')).toMatchObject({ state: 'min', value: 3, note: 'stiff' });
      expect(logOf('read')).toMatchObject({ state: 'skip', reason: 'noTime' });
      // The run goes on to Stretch, which shows what it was logged as and offers only to go on.
      expect(announced.at(-1)?.message).toBe('Step 2 of 3: Stretch');
    });
    it('says the screen does not exist for a routine that is not there, with the way to Today', () => {
      route.params = { id: 'deleted' };
      for (const lang of LANGS) {
        const { text } = render(RunScreen, 'ios', lang);
        expect(text).toContain(t('notFound.body', undefined, lang));
        press(t('notFound.goToday', undefined, lang));
      }
      expect(route.backs).toBe(2);
    });
  });
});

describe('A routine beside the rest of 1.1 (TR-94 with TR-98, TR-95 and TR-97)', () => {
  // Routines were built on a Today with one layout, a Settings with neither streaks nor "Mood and sleep" and a backup
  // with no days of mood and sleep. Morning runs Water and Stretch (5 min), both due every day; Piano is due on
  // Tuesdays and Thursdays, so on this Wednesday it is "Coming up".
  const DAY = '2026-12-02';
  const morning: Routine = { id: 'morning', name: 'Morning', activityIds: ['water', 'stretch'], stepMinutes: { stretch: 5 } };
  const START = { en: 'Start Morning · 2 steps · 5 min', es: 'Empezar Morning · 2 pasos · 5 min' };
  const HEARD = { en: 'Start Morning, 2 steps, 5 min', es: 'Empezar Morning, 2 pasos, 5 min' };
  const ring = /<div data-important-for-accessibility="no-hide-descendants" data-elements-hidden="true"><div><svg data-width="\d+">/;
  const add = (id: string, name: string, extra: Partial<Activity> = {}) =>
    appStore.upsertActivity({ ...newDraft(id, '2026-11-01'), name, reminder: null, freq: { type: 'daily' }, ...extra });
  const entry = () => pressables.find((p) => p.testID === 'routine-morning');

  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${DAY}T07:00:00`));
    appStore.refreshToday();
  });
  afterAll(() => {
    vi.useRealTimers();
    appStore.refreshToday();
  });
  beforeEach(() => {
    add('water', 'Water');
    add('stretch', 'Stretch', { record: 'minutes' });
    add('piano', 'Piano', { freq: { type: 'weekdays', days: [2, 4] } });
    appStore.upsertRoutine(morning);
  });
  afterEach(async () => {
    appStore.setTodayLayout('list');
    appStore.setWellness(false);
    appStore.setStreaks(false);
    pro.on = false;
    for (const date of Object.keys(appStore.getState().dailyNotes)) await appStore.setDailyNote(date, { mood: null, sleepHours: null });
    for (const r of appStore.getState().routines) appStore.deleteRoutine(r.id);
    for (const l of Object.values(appStore.getState().logs)) appStore.setLog(l.activityId, l.date, null);
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
    backupFile.shared = [];
  });

  describe('on Today as blocks (TR-98)', () => {
    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`is offered under the day's ring and over the tiles, as the list draws it, and a tap opens its run (${os}, ${lang})`, () => {
          render(Today, os, lang);
          const inList = entry();
          appStore.setTodayLayout('blocks');
          const { html, text } = render(Today, os, lang);
          expect(html).toMatch(ring);
          // The ring keeps its place under the bar; the routine is the next thing, and then the first tile.
          const ringWords = `${t('today.doneOf', { done: 0, total: 2 }, lang)} 0 /2 ${t('today.doneWord', undefined, lang)}`;
          expect(text).toContain(`${ringWords} ${START[lang]}`);
          expect(text.indexOf(START[lang])).toBeLessThan(text.indexOf('Water'));
          const ids = pressables.map((p) => p.testID);
          expect(ids.indexOf('routine-morning')).toBeGreaterThan(-1);
          expect(ids.indexOf('routine-morning')).toBeLessThan(ids.indexOf('row-water'));
          // The same control as over the list: its name for a screen reader, and its look.
          expect(entry()?.label).toBe(HEARD[lang]);
          expect([entry()?.label, entry()?.hint, entry()?.style]).toEqual([inList?.label, inList?.hint, inList?.style]);
          press(HEARD[lang]);
          expect(route.navigated).toEqual([{ pathname: '/run', params: { id: 'morning' } }]);
        });
      }
    }
    it('counts what is left as the tiles are done, and is gone with nothing left, the screen as with no routine', () => {
      appStore.setTodayLayout('blocks');
      appStore.setLog('stretch', DAY, 'done');
      expect(render(Today, 'ios', 'en').text).toContain('1 /2 done Start Morning · 1 step ');
      appStore.setLog('water', DAY, 'min');
      const done = render(Today, 'android', 'es');
      expect(done.text).not.toContain('Empezar Morning');
      appStore.deleteRoutine('morning');
      expect(render(Today, 'android', 'es').html).toBe(done.html);
    });
  });

  describe('on Today with mood and sleep on (TR-95)', () => {
    for (const layout of ['list', 'blocks'] as const) {
      it(`stays over the ${layout === 'list' ? 'rows' : 'tiles'}, with mood and sleep still the last thing on the screen`, () => {
        appStore.setWellness(true);
        appStore.setTodayLayout(layout);
        for (const os of ['ios', 'android'] as const) {
          for (const lang of LANGS) {
            const { text } = render(Today, os, lang);
            const heading = t('wellness.title', undefined, lang).toUpperCase();
            const comingUp = t('today.comingUp', undefined, lang).toUpperCase();
            const at = [START[lang], 'Water', comingUp, heading].map((words) => text.indexOf(words));
            expect(at.every((i) => i > -1), `${os}, ${lang}`).toBe(true);
            expect([...at].sort((a, b) => a - b), `${os}, ${lang}`).toEqual(at);
            const labels = pressables.map((p) => p.label);
            expect(labels.indexOf(HEARD[lang])).toBeLessThan(labels.indexOf(t('wellness.moodOption', { mood: t('wellness.moods.1', undefined, lang) }, lang)));
            expect(labels[labels.length - 1]).toBe(t('wellness.sleepOption', { hours: formatNumber(10, lang) }, lang));
          }
        }
      });
    }
  });

  describe('in Settings', () => {
    const order = (text: string, keys: string[], lang: Lang) => keys.map((key) => text.indexOf(t(key, undefined, lang)));
    for (const os of ['ios', 'android'] as const) {
      for (const lang of LANGS) {
        it(`has its row under the switches of 1.1 and over the exports, with Pro and without it (${os}, ${lang})`, () => {
          // Without Pro there is no streak row, on either platform (TR-97).
          const free = render(Settings, os, lang).text;
          expect(free).not.toContain(t('settings.streaksHelp', undefined, lang));
          const freeAt = order(free, ['settings.morningSummary', 'wellness.title', 'routines.title', 'settings.exportCsv'], lang);
          expect(freeAt.every((i) => i > -1)).toBe(true);
          expect([...freeAt].sort((a, b) => a - b)).toEqual(freeAt);
          // With it: the streaks' switch and its grace days, "Mood and sleep", then Routines, then the exports.
          pro.on = true;
          appStore.setStreaks(true);
          const paid = render(Settings, os, lang).text;
          const paidAt = order(paid, ['settings.morningSummary', 'settings.streaksHelp', 'settings.streakGraceHelp', 'wellness.settingHelp', 'routines.title', 'settings.exportCsv'], lang);
          expect(paidAt.every((i) => i > -1)).toBe(true);
          expect([...paidAt].sort((a, b) => a - b)).toEqual(paidAt);
          press(t('routines.title', undefined, lang));
          expect(route.navigated).toEqual(['/routines']);
        });
      }
    }
    it("exports a backup with the days' mood and sleep and the routines, each in its own list", async () => {
      await appStore.setDailyNote(DAY, { mood: 4, sleepHours: 7.5 });
      appStore.setLog('water', DAY, 'done');
      for (const os of ['ios', 'android'] as const) {
        backupFile.shared = [];
        render(Settings, os, 'en');
        press(t('settings.backupExport', undefined, 'en'));
        await settle();
        expect(backupFile.shared, os).toHaveLength(1);
        const file = JSON.parse(backupFile.shared[0].text);
        expect(file.dailyNotes, os).toEqual([{ date: DAY, mood: 4, sleepHours: 7.5 }]);
        expect(file.routines, os).toEqual([morning]);
        // Written on the day it is exported, by the clock: neither list sits where the clock is read.
        expect(file.exportedAt.slice(0, 10), os).toBe(new Date().toISOString().slice(0, 10));
        const parsed = parseBackup(backupFile.shared[0].text);
        expect(parsed.ok && [parsed.backup.activities.length, parsed.backup.logs.length, parsed.backup.dailyNotes.length, parsed.backup.routines], os).toEqual([3, 1, 1, [morning]]);
      }
    });
  });
});

describe('TraceRoutine Pro, where the build sells it (TR-96)', () => {
  // A build sells Pro on a platform when src/purchases/revenuecat.json holds that store's key. With none the app is
  // what it was: nothing about Pro on iOS, the "Let me know when it's ready" card on Android, and no Pro screen. With a
  // key, as the repository has both since 2026-12-24: the card leads to the Pro screen, which offers the store's two
  // plans at the store's prices, a restore, and for someone who has Pro what they have. Only the store is a stand-in
  // here, and the keys are made-up ones but in the last block, which draws the repository's own build.
  const OSES = ['ios', 'android'] as const;
  const KEYS = { ios: 'appl_TestKeyForTheAppStore', android: 'goog_TestKeyForGooglePlay' };
  const PLANS: Plan[] = [
    { id: 'annual', product: 'app.traceroutine.pro.annual', price: 'US$19.99', trial: { n: 7, unit: 'day' } },
    { id: 'monthly', product: 'app.traceroutine.pro.monthly', price: 'US$2.99', trial: null },
  ];
  const YEAR: Owned = { until: '2027-12-20', renews: true, trial: false, manageUrl: null };
  // Pro with no end: no plan the app sells (owner decision 2026-12-25), only what a store may still hold for an account.
  const FOREVER: Owned = { until: null, renews: false, trial: false, manageUrl: null };
  const shop = { plans: PLANS as Plan[], owned: null as Owned | null, nextBuy: { status: 'cancelled' } as Outcome, nextRestore: { status: 'none' } as Outcome, buys: [] as string[], asked: 0 };
  const billing: Billing = {
    owned: async () => shop.owned,
    plans: async () => { shop.asked += 1; return shop.plans; },
    buy: async (id) => { shop.buys.push(id); return shop.nextBuy; },
    restore: async () => shop.nextRestore,
    listen: () => () => {},
  };
  const opened: string[] = [];
  const realOpen = reactNativeStub.Linking.openURL;
  let stop: () => void = () => {};
  /**
   * The app started on `os` in a build with both stores' keys, the store asked for its plans as the Pro screen asks.
   * `keys` null is the repository's own file.
   */
  const sell = async (os: 'ios' | 'android', keys: typeof KEYS | null = KEYS) => {
    stop();
    platform.OS = os;
    setKeysForTests(keys);
    stop = startPurchases(os, { addEventListener: () => ({ remove: () => {} }) }, () => billing);
    await settle();
    await loadPlans();
  };
  const storeOf = (os: string) => (os === 'ios' ? 'App Store' : 'Google Play');
  const today = () => appStore.getState().today;
  /** Every string of the dictionary's `section`, the stores' own names apart. */
  const stringKeysUnder = (section: string) => stringKeys().filter((key) => key.startsWith(`${section}.`) && !/\.store(?:Ios|Android)$/.test(key));
  const events: [string, unknown][] = [];
  beforeAll(() => {
    setAnalyticsSink({ track: (event, props) => { events.push([event, props]); } });
    (reactNativeStub.Linking as { openURL: (url: string) => Promise<void> }).openURL = async (url: string) => { opened.push(url); };
  });
  afterAll(() => {
    setAnalyticsSink({ track: () => {} });
    reactNativeStub.Linking.openURL = realOpen;
  });
  afterEach(() => {
    stop();
    stop = () => {};
    setKeysForTests(null);
    appStore.setBoughtPro(false);
    pro.on = false;
    widget.linked = false;
    Object.assign(shop, { plans: PLANS, owned: null, nextBuy: { status: 'cancelled' }, nextRestore: { status: 'none' }, buys: [], asked: 0 });
    opened.length = 0;
    events.length = 0;
    hideToast();
  });

  describe("the repository's own build, with both stores' keys", () => {
    for (const os of OSES) {
      for (const lang of LANGS) {
        it(`has the Pro screen, and Settings' card leads to it with no "Let me know when it's ready" (${os}, ${lang})`, async () => {
          await sell(os, null);
          const screen = render(Pro, os, lang).text;
          expect(screen).not.toContain(t('notFound.body', undefined, lang));
          expect(screen).toContain(t('pro.restore', undefined, lang));
          const { text } = render(Settings, os, lang);
          expect(text).toContain(`TraceRoutine Pro ${t('settings.proBodySold', undefined, lang)}`);
          for (const key of ['settings.notifyMe', 'settings.proNotified', 'settings.proBody']) expect(text, key).not.toContain(t(key, undefined, lang));
          press(t('settings.proSee', undefined, lang));
          expect(route.navigated).toEqual(['/pro']);
        });
      }
    }
  });

  describe('a build with no key', () => {
    for (const os of OSES) {
      for (const lang of LANGS) {
        it(`has no Pro screen: a link to it shows what any link the app has no screen for shows (${os}, ${lang})`, () => {
          const { text } = render(Pro, os, lang);
          expect(text).toBe(`${t('notFound.body', undefined, lang)} ${t('notFound.goToday', undefined, lang)}`);
          expect(text).not.toMatch(/\bPro\b/);
        });
      }
    }
    it('Settings is what it was: no Pro card on iOS, and on Android the card that takes a "Let me know when it\'s ready"', () => {
      expect(render(Settings, 'ios', 'en').text).not.toMatch(/\bPro\b/);
      const android = render(Settings, 'android', 'en').text;
      expect(android).toContain(`${t('settings.proBody', undefined, 'en')} ${t('settings.freeLimit', { limit: 5, left: 5 }, 'en')} ${t('settings.notifyMe', undefined, 'en')}`);
      expect(android).not.toContain(t('settings.proSee', undefined, 'en'));
      expect(pressables.some((p) => p.testID === 'settings-pro')).toBe(false);
    });
  });

  describe("Settings' Pro card", () => {
    for (const os of OSES) {
      for (const lang of LANGS) {
        it(`says what Pro is in a line, how much of the free limit is left, and leads to the Pro screen (${os}, ${lang})`, async () => {
          await sell(os);
          appStore.upsertActivity({ ...newDraft('one', today()), name: 'One' });
          try {
            const { text } = render(Settings, os, lang);
            expect(text).toContain(`TraceRoutine Pro ${t('settings.proBodySold', undefined, lang)} ${t('settings.freeLimit', { limit: FREE_ACTIVE_LIMIT, left: 4 }, lang)} ${t('settings.proSee', undefined, lang)}`);
            // Nothing is promised for later where it can be had now.
            for (const key of ['settings.notifyMe', 'settings.proNotified', 'settings.proBody']) expect(text, key).not.toContain(t(key, undefined, lang));
            press(t('settings.proSee', undefined, lang));
            expect(route.navigated).toEqual(['/pro']);
            expect(events).toEqual([]); // no "interest" where there is a purchase
          } finally {
            appStore.deleteActivity('one');
          }
        });
        it(`with Pro says so, with no counter of a limit that is gone (${os}, ${lang})`, async () => {
          await sell(os);
          pro.on = true;
          const { text } = render(Settings, os, lang);
          expect(text).toContain(`TraceRoutine Pro ${t('settings.proOwned', undefined, lang)} ${t('settings.proSee', undefined, lang)}`);
          expect(text).not.toContain(t('settings.freeLimit', { limit: FREE_ACTIVE_LIMIT, left: 5 }, lang).split('—')[0]!.trim());
          press(t('settings.proSee', undefined, lang));
          expect(route.navigated).toEqual(['/pro']);
        });
      }
    }
  });

  describe('the Pro screen', () => {
    const buyTrial = (lang: Lang) => t('pro.buyTrial', undefined, lang);
    for (const os of OSES) {
      for (const lang of LANGS) {
        it(`offers the year and the month at the store's prices, the year chosen, with what the button commits to said above it, and nothing as one payment (${os}, ${lang})`, async () => {
          await sell(os);
          const { text, html } = render(Pro, os, lang);
          const yearly = `${t('pro.planAnnual', undefined, lang)} ${tCount('pro.trialDays', 7, { price: 'US$19.99' }, lang)}`;
          const monthly = `${t('pro.planMonthly', undefined, lang)} ${t('pro.priceMonthly', { price: 'US$2.99' }, lang)}`;
          const terms = `${t('pro.termsTrial', undefined, lang)} ${t('pro.termsAnnual', { price: 'US$19.99', store: storeOf(os) }, lang)}`;
          expect(text).toContain(`${t('settings.pro', undefined, lang)} ${t('pro.lead', undefined, lang)} ${t('pro.benefitsTitle', undefined, lang).toUpperCase()} ${t('pro.benefitActivities', { limit: FREE_ACTIVE_LIMIT }, lang)}`);
          expect(text).toContain(`${yearly} ${monthly} ${terms} ${buyTrial(lang)} ${t('pro.restore', undefined, lang)}`);
          expect(text).not.toMatch(/one payment|pago único|un solo pago|forever|para siempre|lifetime/i);
          // The two plans are radios in a named group, the first one checked.
          expect(html).toContain(`<div aria-label="${t('pro.plansLabel', undefined, lang)}"`);
          expect(html).toContain(`<button aria-label="${t('pro.planAnnual', undefined, lang)}, ${tCount('pro.trialDays', 7, { price: 'US$19.99' }, lang)}" role="radio" aria-checked="true" aria-selected="true"`);
          expect(html).toContain(`<button aria-label="${t('pro.planMonthly', undefined, lang)}, ${t('pro.priceMonthly', { price: 'US$2.99' }, lang)}" role="radio" aria-checked="false" aria-selected="false"`);
          // Every amount on screen is the store's: take its two prices out and no figure with decimals or a currency is left.
          expect(text.replaceAll('US$19.99', '').replaceAll('US$2.99', '')).not.toMatch(/[$€£]|\d[.,]\d\d/);
          // No pressure: no countdown, no "only today", no word that the free version is going away.
          expect(text).not.toMatch(/only today|last chance|hurry|solo hoy|última oportunidad|apúrate/i);
          expect(pressables.find((p) => p.testID === 'pro-buy')).toMatchObject({ label: buyTrial(lang), disabled: false });
        });
        it(`a purchase turns Pro on and says so, with the haptic of a save (${os}, ${lang})`, async () => {
          await sell(os);
          shop.nextBuy = { status: 'owned', owned: { ...YEAR, trial: true } };
          render(Pro, os, lang);
          press(buyTrial(lang));
          await settle();
          expect(shop.buys).toEqual(['annual']);
          expect(isBought()).toBe(true);
          expect(currentToast()).toBe(t('pro.bought', undefined, lang));
          expect(haptics.played).toEqual([FEEL.saved[os]]);
        });
        it(`a restore that finds nothing names the store account it looked in (${os}, ${lang})`, async () => {
          await sell(os);
          render(Pro, os, lang);
          press(t('pro.restore', undefined, lang));
          await settle();
          expect(currentToast()).toBe(t('pro.restoreNone', { store: storeOf(os) }, lang));
          expect(isBought()).toBe(false);
          expect(haptics.played).toEqual([]);
        });
        it(`someone who has the year reads when it renews and can manage it; the plans are gone (${os}, ${lang})`, async () => {
          shop.owned = YEAR;
          await sell(os);
          pro.on = true;
          const { text } = render(Pro, os, lang);
          expect(text).toContain(`${t('pro.bought', undefined, lang)} ${t('pro.ownedRenews', { date: formatFullDate('2027-12-20', lang) }, lang)} ${t('pro.manage', undefined, lang)}`);
          expect(formatFullDate('2027-12-20', lang)).toBe(lang === 'es' ? '20 de diciembre de 2027' : 'December 20, 2027');
          for (const key of ['pro.lead', 'pro.restore', 'pro.planAnnual', 'pro.buyTrial']) expect(text, key).not.toContain(t(key, undefined, lang));
          expect(pressables.some((p) => p.testID === 'pro-buy')).toBe(false);
          press(t('pro.manage', undefined, lang));
          expect(opened).toEqual([os === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions']);
        });
      }
    }

    it('a purchase backed out of says nothing; one that failed or waits for the store says which', async () => {
      await sell('ios');
      for (const [outcome, toast] of [[{ status: 'cancelled' }, null], [{ status: 'failed' }, t('pro.failed', undefined, 'en')], [{ status: 'pending' }, t('pro.pending', undefined, 'en')]] as [Outcome, string | null][]) {
        hideToast();
        shop.nextBuy = outcome;
        render(Pro, 'ios', 'en');
        press('Try it free');
        await settle();
        expect(currentToast(), outcome.status).toBe(toast);
        expect(isBought()).toBe(false);
      }
      expect(haptics.played).toEqual([]);
    });
    it('a restore that finds Pro turns it on', async () => {
      await sell('android');
      shop.nextRestore = { status: 'owned', owned: FOREVER };
      render(Pro, 'android', 'es');
      press(t('pro.restore', undefined, 'es'));
      await settle();
      expect(isBought()).toBe(true);
      expect(currentToast()).toBe('Ya tienes TraceRoutine Pro');
    });
    it('names no free days the store does not offer this account: the price, and a button that says what it charges', async () => {
      shop.plans = [{ ...PLANS[0]!, trial: null }, PLANS[1]!];
      await sell('ios');
      const { text } = render(Pro, 'ios', 'en');
      expect(text).toContain('Yearly US$19.99 a year Monthly US$2.99 a month It renews each year at US$19.99 until you cancel, which you can do at any time in your App Store account. Subscribe for US$19.99 a year Restore purchases');
      expect(text).not.toMatch(/days free|Try it free|Nothing is charged/);
    });
    it('with only the month on offer, sells that: what it renews at each month, and no free days', async () => {
      shop.plans = [PLANS[1]!];
      await sell('android');
      const { text } = render(Pro, 'android', 'en');
      expect(text).toContain('Monthly US$2.99 a month It renews each month at US$2.99 until you cancel, which you can do at any time in your Google Play account. Subscribe for US$2.99 a month Restore purchases');
      expect(text).not.toContain('Yearly');
      expect(text).not.toMatch(/days free|Try it free|Nothing is charged/);
      press('Subscribe for US$2.99 a month');
      await settle();
      expect(shop.buys).toEqual(['monthly']);
      const es = render(Pro, 'android', 'es').text;
      expect(es).toContain('Mensual US$2.99 al mes Se renueva cada mes por US$2.99 hasta que canceles, y puedes cancelar cuando quieras en tu cuenta de Google Play. Suscribirme por US$2.99 al mes Restaurar compras');
    });
    it('while the store is asked says so, and when it does not answer offers to ask again; a restore is there either way', async () => {
      await sell('ios');
      const asking = loadPlans(); // not answered yet
      const waiting = render(Pro, 'ios', 'en');
      expect(waiting.text).toContain('Asking the store for its plans… Restore purchases');
      expect(pressables.some((p) => p.testID === 'pro-buy')).toBe(false);
      await asking;
      shop.plans = [];
      await loadPlans();
      const { text } = render(Pro, 'ios', 'es');
      expect(text).toContain(`${t('pro.unavailable', undefined, 'es')} ${t('pro.retry', undefined, 'es')} ${t('pro.restore', undefined, 'es')}`);
      expect(text).not.toMatch(/US\$/);
      const asked = shop.asked;
      press(t('pro.retry', undefined, 'es'));
      await settle();
      expect(shop.asked).toBe(asked + 1);
    });
    it('Pro with no end says it does not expire and has nothing to manage; a subscription that was cancelled says when it ends', async () => {
      shop.owned = FOREVER;
      await sell('ios');
      pro.on = true;
      const forever = render(Pro, 'ios', 'en').text;
      expect(forever).toContain("You have TraceRoutine Pro It doesn't expire. WHAT PRO ADDS");
      expect(pressables.some((p) => p.testID === 'pro-manage')).toBe(false);
      shop.owned = { ...YEAR, renews: false };
      await refreshPurchases();
      expect(render(Pro, 'ios', 'en').text).toContain("It ends on December 20, 2027 and won't renew. Manage subscription");
      shop.owned = { ...YEAR, trial: true, manageUrl: 'https://play.google.com/store/account/subscriptions?sku=tr_pro' };
      await refreshPurchases();
      expect(render(Pro, 'android', 'es').text).toContain('Tus días gratis terminan el 20 de diciembre de 2027. Ese día se renueva, a menos que canceles. Administrar suscripción');
      // The address the store gave for this account wins over the store's general page.
      press('Administrar suscripción');
      expect(opened).toEqual(['https://play.google.com/store/account/subscriptions?sku=tr_pro']);
    });
    it("links Apple's terms on iOS only, and the privacy policy in the app's language on both", async () => {
      await sell('ios');
      render(Pro, 'ios', 'en');
      press('Terms of use');
      press('Privacy policy');
      expect(opened).toEqual(['https://www.apple.com/legal/internet-services/itunes/dev/stdeula/', privacyPolicyUrl('en')]);
      opened.length = 0;
      await sell('android');
      const { text } = render(Pro, 'android', 'es');
      expect(text).not.toContain(t('pro.terms', undefined, 'es'));
      press(t('pro.privacy', undefined, 'es'));
      expect(opened).toEqual([privacyPolicyUrl('es')]);
    });
    it('lists only what the build in hand has: the widget where its module is, never a frequency', async () => {
      await sell('ios');
      const plain = render(Pro, 'ios', 'en').text;
      expect(plain).toContain('As many active activities as you want (free: up to 5) Templates: a whole routine created in one step Advanced stats: activities compared, the year month by month Your month shared as an image, as often as you like Yearly');
      for (const key of ['pro.benefitWidget', 'pro.benefitHealth', 'pro.benefitNoAds']) expect(plain, key).not.toContain(t(key, undefined, 'en'));
      widget.linked = true;
      expect(render(Pro, 'ios', 'en').text).toContain('as often as you like The home screen widget: your week or your month Yearly');
      expect(plain.slice(plain.indexOf('WHAT PRO ADDS'), plain.indexOf('Yearly'))).not.toMatch(/frequenc/i);
    });
    it('goes back to where it was opened from, or to Settings when it was opened alone', async () => {
      await sell('android');
      render(Pro, 'android', 'en');
      press('Back');
      expect(route.backs).toBe(1);
      route.canGoBack = false;
      render(Pro, 'android', 'en');
      press('Back');
      expect(route.replaced).toEqual(['/(tabs)/settings']);
    });
    it('writes no amount of its own: the dictionaries hold no price, no currency and no number of free days', () => {
      for (const lang of LANGS) {
        for (const key of stringKeysUnder('pro')) {
          const text = t(key, undefined, lang);
          expect(text, `${key} (${lang})`).not.toMatch(/[$€£]|\bUS\b|\bUSD\b|\d+[.,]\d\d|\b(?:7|14|30)\b/);
        }
      }
    });
  });
});

describe('An activity another Trace app asks for (docs/trace-family-v1.md §2)', () => {
  // TraceObjective's link for an action of a goal, as expo-router hands its query to the editor.
  const fromObjective = { name: 'Ensayar en voz alta 10 min', ref: 'to:g1:a1', v: '1', days: '1,3,6', time: '18:00', from: 'traceobjective' };
  const constants = () => import('expo-constants').then((m) => m.default as unknown as { expoConfig: { extra?: Record<string, unknown> } });
  const events: { event: string; props?: unknown }[] = [];
  beforeAll(() => setAnalyticsSink({ track: (event, props) => { events.push({ event, props }); } }));
  afterAll(() => setAnalyticsSink({ track: () => {} }));
  beforeEach(async () => {
    const { resetLinked } = await import('../family/client');
    resetLinked();
    linking.installed.clear();
  });
  afterEach(async () => {
    hideToast();
    events.length = 0;
    pro.on = false;
    experiment.editor = 'form';
    templatesFlow.reset();
    delete (await constants()).expoConfig.extra;
    for (const a of appStore.getState().activities) appStore.deleteActivity(a.id);
  });

  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`fills the editor in, says Create goes back, and hands the new activity's id back once (${os}, ${lang})`, async () => {
        notifications.granted = true;
        linking.installed.add('traceobjective');
        route.params = fromObjective;
        const { html, text } = render(Editor, os, lang);
        expect(html).toContain('value="Ensayar en voz alta 10 min"');
        expect(text).toContain(t('editor.backTo', { app: 'TraceObjective' }, lang));
        press(t('editor.create', undefined, lang));
        await settle();
        const [created] = appStore.getState().activities;
        expect(created).toMatchObject({ name: 'Ensayar en voz alta 10 min', reminder: '18:00', freq: { type: 'weekdays', days: [1, 3, 6] }, family: { app: 'objective', ref: 'to:g1:a1', scheme: 'traceobjective' } });
        expect(linking.opened).toEqual([`traceobjective://family/linked?app=traceroutine&ref=to%3Ag1%3Aa1&id=${created.id}&v=1`]);
        expect(currentToast()).toBe(t('editor.created', undefined, lang));
        // Nothing about the family reaches the analytics: create_activity is as for any other activity.
        expect(JSON.stringify(events)).not.toMatch(/objective|family|to:g1/i);
      });
    }
  }
  it('sends nothing on Cancel, and nothing from a link without the contract, which still fills in the name', async () => {
    notifications.granted = true;
    linking.installed.add('traceobjective');
    route.params = fromObjective;
    render(Editor, 'android', 'en');
    press(t('editor.cancel', undefined, 'en'));
    await settle();
    expect(linking.opened).toEqual([]);
    expect(appStore.getState().activities).toEqual([]);

    route.params = { ...fromObjective, v: '2' };
    const { html, text } = render(Editor, 'android', 'en');
    expect(html).toContain('value="Ensayar en voz alta 10 min"');
    expect(text).not.toContain(t('editor.backTo', { app: 'TraceObjective' }, 'en'));
    press(t('editor.create', undefined, 'en'));
    await settle();
    expect(appStore.getState().activities[0]).not.toHaveProperty('family');
    expect(appStore.getState().activities[0].freq.type).toBe('everyN'); // a new activity's rule, as before the contract
    expect(linking.opened).toEqual([]);
  });
  it('sends nothing when Create stops at the active limit', async () => {
    notifications.granted = true;
    linking.installed.add('traceobjective');
    for (let i = 0; i < 20; i++) appStore.upsertActivity({ ...newDraft(`n${i}`, appStore.getState().today), name: `N${i}`, freq: { type: 'daily' } });
    route.params = fromObjective;
    render(Editor, 'android', 'en');
    press(t('editor.create', undefined, 'en'));
    await settle();
    expect(alerts.length).toBeGreaterThan(0);
    expect(appStore.getState().activities.some((a) => a.family)).toBe(false);
    expect(linking.opened).toEqual([]);
  });
  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`offers to open the app it came from on its own editor, in that app's build (${os}, ${lang})`, async () => {
        appStore.upsertActivity({ ...newDraft('a_tm', appStore.getState().today), name: 'Escalas', family: { app: 'mastery', ref: 'tm:sk_7', scheme: 'tracemastery-qa' } });
        linking.installed.add('tracemastery-qa');
        route.params = { id: 'a_tm', v: '1' };
        render(Editor, os, lang);
        press(t('editor.openIn', { app: 'TraceMastery' }, lang));
        await settle();
        expect(linking.opened).toEqual(['tracemastery-qa://family/open?ref=tm%3Ask_7&v=1']);
      });
    }
  }
  it('falls back to its store page when it does not open, and hides once the build knows it is gone', async () => {
    const { installs } = await import('../family/native');
    appStore.upsertActivity({ ...newDraft('a_to', appStore.getState().today), name: 'Ensayar', family: { app: 'objective', ref: 'to:g1:a1', scheme: 'traceobjective' } });
    route.params = { id: 'a_to' };
    render(Editor, 'ios', 'en'); // Expo Go or a build without the declarations: nobody can tell, so it shows
    press(t('editor.openIn', { app: 'TraceObjective' }, 'en'));
    await settle();
    expect(linking.opened).toEqual(['https://apps.apple.com/app/id6846552944']);

    (await constants()).expoConfig.extra = { familyQueries: true }; // a build with plugins/withFamilyQueries.js
    await installs.refresh();
    expect(installs.get().traceobjective).toBe(false);
    const gone = render(Editor, 'ios', 'en');
    expect(gone.text).toContain(t('editor.archive', undefined, 'en')); // the activity's own editor
    expect(gone.text).not.toContain(t('editor.openIn', { app: 'TraceObjective' }, 'en'));
    linking.installed.add('traceobjective');
    await installs.refresh(); // as when the app comes back to the foreground
    expect(render(Editor, 'ios', 'en').text).toContain(t('editor.openIn', { app: 'TraceObjective' }, 'en'));
  });
  it('shows nothing of the family on an activity made in TraceRoutine', () => {
    appStore.upsertActivity({ ...newDraft('a_own', appStore.getState().today), name: 'Leer' });
    route.params = { id: 'a_own' };
    const { text } = render(Editor, 'android', 'es');
    expect(text).toContain(t('editor.archive', undefined, 'es'));
    expect(text).not.toContain('TraceObjective');
    expect(text).not.toContain('TraceMastery');
  });
  it('draws nothing for an item link whose activity the phone does not have: it closes onto the tabs', () => {
    route.params = { id: 'a_ghost', v: '1' };
    const { text } = render(Editor, 'ios', 'en');
    expect(text).toBe('');
  });

  // Version 1.2 gives a new activity's editor two more shapes: with Pro, the "New" and "Templates" tabs (TR-93), and
  // in the experiment, the sentence (TR-98). A family link opens each as it opens the form, and what it asked for is
  // the activity of "New" alone.
  const linkedBack = (id: string) => `traceobjective://family/linked?app=traceroutine&ref=to%3Ag1%3Aa1&id=${id}&v=1`;
  const templatesTab = (os: 'ios' | 'android', lang: Lang) => {
    const name = t('templates.tabTemplates', undefined, lang);
    return os === 'ios' ? t('tabs.named', { name, n: 2, count: 2 }, lang) : name;
  };
  for (const os of ['ios', 'android'] as const) {
    for (const lang of LANGS) {
      it(`with Pro, opens "New" under the tabs with what the link asked for, and Create hands its id back once (${os}, ${lang})`, async () => {
        pro.on = true;
        notifications.granted = true;
        linking.installed.add('traceobjective');
        route.params = fromObjective;
        const { html, text } = render(Editor, os, lang);
        expect(pressables.map((p) => p.label)).toContain(templatesTab(os, lang)); // the tabs are there
        expect(html).toContain('value="Ensayar en voz alta 10 min"');
        expect(text).toContain(t('editor.backTo', { app: 'TraceObjective' }, lang));
        press(t('editor.create', undefined, lang));
        await settle();
        const [created] = appStore.getState().activities;
        expect(created).toMatchObject({ name: 'Ensayar en voz alta 10 min', reminder: '18:00', freq: { type: 'weekdays', days: [1, 3, 6] }, family: { app: 'objective', ref: 'to:g1:a1', scheme: 'traceobjective' } });
        expect(linking.opened).toEqual([linkedBack(created.id)]);
      });
      it(`a template chosen in that editor comes from no app: its activities keep no origin and nothing goes back (${os}, ${lang})`, async () => {
        pro.on = true;
        notifications.granted = true;
        linking.installed.add('traceobjective');
        route.params = fromObjective;
        render(Editor, os, lang);
        press(templatesTab(os, lang));
        const tpl = templateById('morning')!;
        render(Editor, os, lang);
        press(`${t(tpl.name, undefined, lang)}. ${t(tpl.about, undefined, lang)} ${tCount('templates.count', tpl.activities.length, {}, lang)}`);
        const review = render(Editor, os, lang);
        expect(review.text).not.toContain(t('editor.backTo', { app: 'TraceObjective' }, lang));
        press(t('templates.create', { n: tpl.activities.length }, lang));
        await settle();
        const made = appStore.getState().activities;
        expect(made).toHaveLength(tpl.activities.length);
        for (const a of made) expect(a, a.name).not.toHaveProperty('family');
        expect(linking.opened).toEqual([]);
      });
      it(`in the sentence editor, says Create goes back over the same button, and hands the id back once (${os}, ${lang})`, async () => {
        experiment.editor = 'conversation';
        notifications.granted = true;
        linking.installed.add('traceobjective');
        route.params = fromObjective;
        const { text } = render(Editor, os, lang);
        expect(text).toContain(t('conversation.asSentence', undefined, lang)); // the sentence, with its switch to the form
        const line = t('editor.backTo', { app: 'TraceObjective' }, lang);
        expect(text).toContain(line);
        expect(text.indexOf(line)).toBeLessThan(text.lastIndexOf(t('editor.create', undefined, lang))); // over Create
        press(t('editor.create', undefined, lang));
        await settle();
        const [created] = appStore.getState().activities;
        expect(created).toMatchObject({ name: 'Ensayar en voz alta 10 min', reminder: '18:00', freq: { type: 'weekdays', days: [1, 3, 6] }, family: { app: 'objective', ref: 'to:g1:a1', scheme: 'traceobjective' } });
        expect(linking.opened).toEqual([linkedBack(created.id)]);
      });
    }
  }
  it('says nothing about another app while one of a template\'s activities is open in the form', () => {
    const screen = readFileSync(fileURLToPath(new URL('../../app/editor.tsx', import.meta.url)), 'utf8');
    expect(screen).toMatch(/\{!existing && !part && <BackToOrigin origin=\{draft\.family\} id=\{draft\.id\} \/>\}/);
    // And one button, the form's and the sentence's: both draw `createButton`, which carries the line.
    expect(screen.match(/\{createButton\}/g)).toHaveLength(2);
    expect(screen.match(/testID="editor-save"/g)).toHaveLength(1);
  });
});
