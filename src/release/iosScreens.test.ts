/**
 * What App Review sees on iOS v1 (owner decision, 2026-10-19: iOS sells nothing), checked on the real
 * screens rather than on the helpers alone: Settings and the editor are rendered to static markup in
 * Node, once as iOS and once as Android, with the native modules replaced by plain stand-ins
 * (src/test/nativeStubs.ts). Dropping a platform guard in a screen fails here even when the pure rules
 * in src/store/limits.ts still pass. Layout, keyboard and touch still need the real-iPhone QA (RELEASE-IOS.md §4).
 */
import { createElement, Fragment, type ComponentType, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAnalyticsSink } from '../analytics';
import { toBackup } from '../data/backup';
import { addDays, parseKey, weekday, type Activity, type CellState } from '../engine';
import { formatDayMonth, formatMonthYear, formatRelativeDay, formatShortDate, freqLabel, LANGS, localizedCycleSteps, monthNames, t, tCount, type Lang } from '../i18n';
import { holdDraft } from '../navigation/links';
import { goOn, pauseTimer, runSteps, startRun, startTimer, STEP_SETTLE_MS, toggleTimer, withoutStep, withStep, withStepMinutes, withStepMoved, NO_TIMER, type Routine, type Run, type RunStep } from '../routines/routineModel';
import { appStore, bootstrapStore, logLookup } from '../store/appStore';
import { MIDNIGHT_MARGIN_MS, watchMidnight } from '../store/midnight';
import { PURCHASE_WORDS, visibleText } from '../test/copy';
import { accessibilityAction, alerts, announced, longPress, platform, press, pressables, reactNativeStub, resetStubs, tapAlert } from '../test/nativeStubs';
import { Cell } from '../ui/Cell';
import { Button, Seg } from '../ui/components';
import { Chip, Sheet, Stepper, Toggle } from '../ui/controls';
import { CycleStepChips } from '../ui/editor/CycleStepChips';
import { newDraft } from '../ui/editor/editorModel';
import { LogSheet } from '../ui/LogSheet';
import { MonthRowMenu } from '../ui/month/MonthRowMenu';
import { ReorderRows } from '../ui/ReorderRows';
import { RoutineForm } from '../ui/routines/RoutineForm';
import { RunView } from '../ui/routines/RunView';
import { ThemeProvider, type ThemeMode } from '../ui/theme';
import { currentToast, hideToast, showToast } from '../ui/toast';
import { accentRamp, activityColors, dark, DISABLED_OPACITY, light, mix, neutral, rgba, space, type Theme } from '../ui/tokens';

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
/** The file "Import backup" picks, and whether the phone's database refuses its import (TR-66). */
const backupFile = vi.hoisted(() => ({ picked: null as string | null, refused: false }));
vi.mock('../data/files', () => ({ shareText: async () => {}, pickTextFile: async () => backupFile.picked }));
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

/** ThemeProvider with its children optional, so they can go as createElement's third argument. */
const Themed = ThemeProvider as ComponentType<{ mode: ThemeMode; children?: ReactNode }>;

/** What the screen shows on `os`, in `lang` (and in the theme `mode`, dark by default as in the app). */
function render(screen: ComponentType, os: 'ios' | 'android', lang: Lang, mode: ThemeMode = 'dark'): { html: string; text: string } {
  resetStubs();
  platform.OS = os;
  appStore.setLang(lang);
  const html = renderToStaticMarkup(createElement(Themed, { mode }, createElement(screen)));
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
});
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
          expect(tag).not.toContain('data-outline-color');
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
    it(`offers Edit, Archive and View stats under the activity's name (${lang})`, () => {
      expect(render(menuOf('walk'), 'ios', lang).text).toBe({ en: 'Walk Edit Archive View stats', es: 'Walk Editar Archivar Ver estadísticas' }[lang]);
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
    it(`gives a screen reader Archive and View stats on the header (${lang})`, () => {
      render(Month, 'ios', lang);
      const [archive, stats] = { en: ['Archive', 'View stats'], es: ['Archivar', 'Ver estadísticas'] }[lang];
      expect(headerOf('Walk')?.actions).toEqual([{ name: 'archive', label: archive }, { name: 'stats', label: stats }]);
      accessibilityAction(headerOf('Read')?.label ?? '', 'stats');
      expect(route.navigated).toEqual([toStats('read')]);
      accessibilityAction(headerOf('Walk')?.label ?? '', 'archive');
      expect(isArchived('walk')).toBe(true);
      expect(isArchived('read')).toBe(false);
    });
  }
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
    expect(html.match(/data-hit-slop="top:7 bottom:7"/g)).toHaveLength(2); // Language and Theme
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
