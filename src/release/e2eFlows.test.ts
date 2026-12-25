/**
 * The end-to-end flows of .maestro/ (TR-76), checked without Maestro, which only CI runs (.github/workflows/e2e.yml).
 * Each flow is read as Maestro reads it, and every text and test id it looks for has to be one the app shows in that
 * flow, in the language it speaks at that step, on both platforms. The screens are drawn here, in Node, in the states
 * each flow reaches, and each state is reached through the app's own code: the QA link through app/+native-intent.tsx
 * and the store, a press on the control the flow taps, and, where a flow goes through a sheet a static render cannot
 * open (it opens from a screen's own state), the store call that sheet makes, the walk naming what that sheet shows
 * (`offscreen`). Which step of its flow shows a text is not checked here: a check or a tap at the wrong step, or a step
 * left out, fails only when Maestro runs the flow, so each walk follows its flow's order. Layout, gestures, the keyboard
 * and the system's own screens (the link's prompt, the share sheet) are left to the runs on the emulator and the
 * simulator.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement, type ComponentType, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { parseAllDocuments } from 'yaml';
import appJson from '../../app.json';
import { PRESET_IDS, type DateKey } from '../engine';
import type { Lang } from '../i18n';
import { readQaSeed } from '../navigation/qaSeed';
import { prePromptButtons } from '../reminders/prePrompt';
import { platform } from '../test/nativeStubs';
import type { ThemeMode } from '../ui/theme';

(globalThis as Record<string, unknown>).__DEV__ = false;

const root = fileURLToPath(new URL('../..', import.meta.url));
const FLOWS = join(root, '.maestro');
const PLATFORMS = ['ios', 'android'] as const;
type Os = (typeof PLATFORMS)[number];

/** Every control drawn with a test id, by its id, as the last render drew it; and each id with the states it was drawn in. */
const drawn = vi.hoisted(() => ({ controls: new Map<string, Record<string, unknown>>(), onDraw: null as ((id: string, props: Record<string, unknown>) => void) | null }));
/** The route of the screen drawn, and where its presses navigate. */
const route = vi.hoisted(() => ({ params: {} as Record<string, string>, replaced: [] as unknown[], dismissedTo: [] as unknown[], tabIds: [] as string[] }));
/** The files Settings handed to the share sheet, by name. */
const shared = vi.hoisted(() => ({ names: [] as string[] }));

vi.mock('react-native', async () => {
  const { reactNativeStub } = await import('../test/nativeStubs');
  const { createElement: h } = await import('react');
  type Props = Record<string, unknown> & { testID?: string };
  /** A host that keeps what each control with a test id was drawn with, as Maestro finds it by that id. */
  const kept = (Host: ComponentType<Props>) =>
    function Kept(props: Props) {
      if (props.testID) {
        drawn.controls.set(props.testID, props);
        drawn.onDraw?.(props.testID, props);
      }
      return h(Host, props);
    };
  const stub = reactNativeStub as unknown as Record<string, ComponentType<Props>>;
  return { ...reactNativeStub, Pressable: kept(stub.Pressable), TextInput: kept(stub.TextInput), View: kept(stub.View), Text: kept(stub.Text) };
});
vi.mock('react-native-svg', async () => (await import('../test/nativeStubs')).svgStub);
vi.mock('react-native-reanimated', async () => (await import('../test/nativeStubs')).reanimatedStub);
vi.mock('react-native-safe-area-context', async () => ({
  SafeAreaView: (await import('../test/nativeStubs')).reactNativeStub.View,
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 48, left: 0 }),
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.1' }, platform: { android: {} } } }));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-US' }] }));
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => route.params,
  useRouter: () => ({
    // The first activity's editor replaced the screen under it; the "+"'s opens over the tabs.
    canGoBack: () => route.params.first !== '1',
    back: () => {},
    replace: (href: unknown) => { route.replaced.push(href); },
    push: () => {},
    navigate: () => {},
    dismissTo: (href: unknown) => { route.dismissedTo.push(href); },
  }),
  useNavigation: () => ({ setOptions: () => {}, addListener: () => () => {}, setParams: () => {}, popTo: () => {} }),
  Link: ({ children }: { children?: ReactNode }) => children,
  Stack: { Screen: () => null },
  // The tab bar keeps each tab button's test id; a tab draws only the button it brings (the "+").
  Tabs: Object.assign(({ children }: { children?: ReactNode }) => children, {
    Screen: ({ options }: { options?: { tabBarButton?: () => ReactNode; tabBarButtonTestID?: string } }) => {
      if (options?.tabBarButtonTestID) route.tabIds.push(options.tabBarButtonTestID);
      return options?.tabBarButton?.() ?? null;
    },
  }),
}));
vi.mock('../ui/icons', () => ({ ActivityIcon: () => null, UIIcon: () => null, ICON_KEYS: ['paint', 'barbell', 'book', 'meditate', 'water', 'pill', 'plant', 'guitar', 'run', 'write'] }));
vi.mock('../ui/Logo', () => ({ Logo: () => null }));
vi.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light', Soft: 'soft' },
  AndroidHaptics: { Confirm: 'confirm', Virtual_Key: 'virtual-key', Clock_Tick: 'clock-tick', Segment_Tick: 'segment-tick' },
  impactAsync: async () => {},
  selectionAsync: async () => {},
  performAndroidHapticsAsync: async () => {},
}));
vi.mock('../ui/TimeField', () => ({ TimeField: () => null }));
vi.mock('@react-native-community/datetimepicker', () => ({ default: () => null, DateTimePickerAndroid: { open: () => {} } }));
vi.mock('../data/files', () => ({ shareText: async (name: string) => { shared.names.push(name); }, shareImage: async () => {}, pickTextFile: async () => null }));
// The flows' start allows notifications (.maestro/common/start.yaml), so saving an activity asks nothing.
vi.mock('expo-notifications', () => ({
  addNotificationResponseReceivedListener: () => ({ remove: () => {} }),
  getLastNotificationResponse: () => null,
  clearLastNotificationResponse: () => {},
  getPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  cancelAllScheduledNotificationsAsync: async () => {},
  scheduleNotificationAsync: async () => 'id',
}));
vi.mock('../data/persistence', () => {
  const memory = () => ({
    load: async () => ({ activities: [], logs: [], settings: {} }),
    saveActivity: async () => {},
    deleteActivity: async () => {},
    setLog: async () => {},
    setDailyNote: async () => {},
    setSetting: async () => {},
    saveRoutines: async () => {},
    clearAll: async () => {},
    importAll: async () => {},
  });
  return { createMemoryPersister: memory, createPersister: async () => memory() };
});
vi.mock('../i18n/device', () => ({ deviceLocaleTags: () => ['en-US'] }));
// The flows drive a QA build, the one that takes the QA link (src/qa.ts).
vi.mock('../qa', () => ({ QA_BUILD: true }));
vi.mock('../widget/native', () => ({ widgetNative: null }));
vi.mock('../shortcuts/native', () => ({ shortcutsNative: null }));

// ---------------------------------------------------------------------------------------------------------------
// The flows, as Maestro reads them
// ---------------------------------------------------------------------------------------------------------------

type Selector = string | { id?: string; text?: string; selected?: boolean; enabled?: boolean; optional?: boolean };
type Command = string | Record<string, unknown>;
interface MaestroFile {
  /** Its path from the repo's root. */
  file: string;
  header: { appId?: string; name?: string; tags?: string[] };
  commands: Command[];
}

/** A Maestro file: its header, "---", then its commands. */
function readMaestro(path: string): MaestroFile {
  const docs = parseAllDocuments(readFileSync(path, 'utf8'));
  const file = relative(root, path);
  if (!Array.isArray(docs) || docs.length !== 2 || docs.some((d) => d.errors.length)) throw new Error(`${file}: Maestro reads a header, "---", then the commands`);
  return { file, header: (docs[0].toJS() ?? {}) as MaestroFile['header'], commands: (docs[1].toJS() ?? []) as Command[] };
}
const flowNames = existsSync(FLOWS) ? readdirSync(FLOWS).filter((f) => /\.ya?ml$/.test(f) && f !== 'config.yaml' && statSync(join(FLOWS, f)).isFile()).sort() : [];
/** The flows Maestro runs: the YAML files at the top of .maestro/, the workspace's config.yaml aside. */
const flows = new Map(flowNames.map((f) => [f.replace(/\.ya?ml$/, ''), readMaestro(join(FLOWS, f))] as const));

/** The ten flows of TR-76, by file, and which three CI runs on every pull request (tagged critical). */
const TEN = {
  '01-onboarding': 'onboarding to the first activity',
  '02-create-presets': 'create an activity with each of the 7 presets',
  '03-mark-done': 'mark done on Today',
  '04-minimum': 'the minimum',
  '05-skip-other': 'skip with a reason ("Other" and its words)',
  '06-edit-past': "edit the past in Month's grid",
  '07-change-month': 'change month',
  '08-language-theme': 'switch language and theme',
  '09-export-csv': 'export CSV, up to the share sheet',
  '10-delete-all': 'Delete all data with its BORRAR / DELETE confirmation',
} as const;
type FlowKey = keyof typeof TEN;
const CRITICAL: FlowKey[] = ['02-create-presets', '03-mark-done', '06-edit-past'];

// ---------------------------------------------------------------------------------------------------------------
// The screens, drawn in the states each flow reaches
// ---------------------------------------------------------------------------------------------------------------

/** What a flow's screens show, per platform and language: every text, screen-reader label, field value and placeholder. */
type Shown = Record<Os, Record<Lang, Set<string>>>;
const emptyShown = (): Shown => ({ ios: { es: new Set(), en: new Set() }, android: { es: new Set(), en: new Set() } });
interface Reached {
  shown: Shown;
  /** The test ids drawn, each with the states it was drawn in ("selected", "disabled"…). */
  ids: Map<string, Set<string>>;
  /** Texts the flow looks for that the code gives without drawing them here: a month the arrows reach, the files shared. */
  derived: Record<Lang, Set<string>>;
  /**
   * What the sheets, menus and alerts the flow goes through show, where a static render cannot open them (each opens
   * from a screen's own state): their texts, per platform and language, from the app's strings, and the test ids of
   * the controls the flow taps there. The walk names them where the flow gets there (`offscreen`); no other flow may
   * look for them.
   */
  offscreen: { shown: Shown; ids: Set<string> };
}
const reached = new Map<FlowKey, Reached>();
let current: Reached;

const decode = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

let app: typeof import('../store/appStore') & typeof import('../i18n') & {
  redirectSystemPath: typeof import('../../app/+native-intent').redirectSystemPath;
  LogSheet: typeof import('../ui/LogSheet').LogSheet;
  MonthGrid: typeof import('../ui/month/MonthGrid').MonthGrid;
  ThemeProvider: typeof import('../ui/theme').ThemeProvider;
  monthOverall: typeof import('../stats/statsModel').monthOverall;
};
let screens: Record<'Today' | 'Month' | 'Settings' | 'Editor' | 'Onboarding' | 'FirstActivity' | 'TabBar', ComponentType>;

/** What the last draw showed, on each platform. */
let last: Record<Os, Set<string>> = { ios: new Set(), android: new Set() };

/** Draws `node` on both platforms as the app does, in the store's theme, and keeps all it shows under the store's language. */
function draw(node: () => ReactNode): void {
  const s = app.appStore.getState();
  const Themed = app.ThemeProvider as ComponentType<{ mode: ThemeMode; children?: ReactNode }>;
  last = { ios: new Set(), android: new Set() };
  for (const os of PLATFORMS) {
    platform.OS = os;
    route.tabIds = [];
    drawn.onDraw = (id, props) => {
      const states = current.ids.get(id) ?? new Set<string>();
      const a11y = (props.accessibilityState ?? {}) as { selected?: boolean; disabled?: boolean };
      states.add(a11y.selected ? 'selected' : 'unselected');
      states.add(props.disabled || a11y.disabled ? 'disabled' : 'enabled');
      current.ids.set(id, states);
    };
    const html = renderToStaticMarkup(createElement(Themed, { mode: s.themeMode }, node()));
    for (const id of route.tabIds) current.ids.set(id, new Set(['unselected', 'enabled']));
    const keep = (text: string) => {
      current.shown[os][s.lang].add(text);
      last[os].add(text);
    };
    for (const m of html.matchAll(/ (?:aria-label|data-value|data-placeholder)="([^"]*)"/g)) keep(decode(m[1]));
    for (const m of html.matchAll(/>([^<>]+)</g)) {
      const text = decode(m[1]).trim();
      if (text) keep(text);
    }
  }
  drawn.onDraw = null;
}
/** The texts a flow checks at this step: the last draw shows each of them, on both platforms. */
function now(...texts: string[]): void {
  for (const os of PLATFORMS) for (const text of texts) expect(last[os], `${os} shows "${text}" here`).toContain(text);
}
const show = (screen: keyof typeof screens, params: Record<string, string> = {}) => {
  route.params = params;
  draw(() => createElement(screens[screen]));
};
const sheet = (id: string, date: DateKey, mode: 'skip' | 'value' | 'full') => {
  const activity = app.appStore.getState().activities.find((a) => a.id === id);
  if (!activity) throw new Error(`No activity ${id}`);
  draw(() => createElement(app.LogSheet, { activity, date, mode, visible: true, onClose: () => {} }));
};
/**
 * A sheet, a menu or an alert the flow goes through here that a static render cannot open: the texts it shows, in the
 * store's language (a function of the platform where they differ), and the test ids of the controls the flow taps on
 * it, each a `testID="…"` of the code. They count for this flow only.
 */
function offscreen(texts: string[] | ((os: Os) => string[]), ids: string[] = []): void {
  const lang = app.appStore.getState().lang;
  for (const os of PLATFORMS) for (const text of typeof texts === 'function' ? texts(os) : texts) current.offscreen.shown[os][lang].add(text);
  for (const id of ids) current.offscreen.ids.add(id);
}
/**
 * The explanation before the system's notification permission (common/reminder-prompt.yaml), an Alert the first save
 * of an activity with a reminder shows when the system was never asked: its title and the button that asks, on each
 * platform, as src/reminders/service.ts builds it. The flows' start allows notifications, so here nothing is asked.
 */
const reminderPrompt = () => offscreen((os) => [app.t('reminders.prePromptTitle'), ...prePromptButtons(os).filter((b) => b.asks).map((b) => app.t(b.label))]);
/** A control the last render drew, by its test id: what a tap or a hold on it runs. */
function control(id: string) {
  const props = drawn.controls.get(id);
  if (!props) throw new Error(`No control drawn with the test id "${id}"`);
  return props as { onPress?: () => unknown; onLongPress?: () => unknown; onAccessibilityAction?: (e: { nativeEvent: { actionName: string } }) => unknown };
}
const press = (id: string) => control(id).onPress?.();
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * The QA link a flow opens, applied as the app applies it: app/+native-intent.tsx, then the store (app/_layout.tsx).
 * It opens Today, or the onboarding on a first launch (the root Stack's guard), which is drawn here.
 */
async function open(link: string) {
  expect(await app.redirectSystemPath({ path: link, initial: false }), link).toBe('/');
  route.replaced = [];
  route.dismissedTo = [];
  show(app.appStore.getState().onboarded ? 'Today' : 'Onboarding');
}
const DAY = '2026-08-26';
const SAMPLE_ES = `traceroutine://qa/seed?today=${DAY}&lang=es`;

/** The words flow 5 types for "Other", and flow 2's activities: the name it types, the preset it picks, the row Month then shows. */
const SKIP_WORDS = 'Lluvia';
const PRESET_ROWS: [string, string, string][] = [
  ['Yoga', 'daily', 'Yoga, Todos los días'],
  ['Piano', 'everyOtherDay', 'Piano, Día por medio'],
  ['Pilates', 'mwf', 'Pilates, Lun · Mié · Vie'],
  ['Golf', 'threePerWeek', 'Golf, 3 veces por semana'],
  ['Karate', 'everyN', 'Karate, Cada 3 días'],
  ['Surf', 'weekends', 'Surf, Sáb · Dom'],
  ['Gym', 'pushPullLegs', 'Gym, Ciclo: Empuje › Jalón › Pierna › descanso'],
];

/**
 * The month a Month screen shows, and its number, for months the flows reach with the arrows, which a static render
 * cannot press (Month keeps the month in its own state). The words are Month's: the walk checks that they are what it
 * drew for the month it opens on.
 */
function monthWords(y: number, m: number): string[] {
  const s = app.appStore.getState();
  const pct = app.monthOverall(s.activities, y, m, s.today, app.logLookup(s.logs)).pct;
  return [app.formatMonthYear(y, m), `${app.t('month.overall')}: ${pct === null ? app.t('stats.noData') : `${pct}%`}`];
}

/**
 * Each flow's states, drawn from the start its QA link opens through what it taps, with what the flow checks at each
 * step: on Wednesday 26 August the sample has Leer (an amount, 3 times a week), Tratamiento and Regar plantas due, and
 * Entrenar resting.
 */
const WALKS: Record<FlowKey, () => Promise<void>> = {
  '01-onboarding': async () => {
    await open(`traceroutine://qa/seed?today=${DAY}&lang=es&data=first-launch`);
    now('Tu rutina, a tu ritmo.', 'Cualquier actividad. Tu frecuencia real. Sin culpa.', 'No todo es diario', 'Los días malos también cuentan');
    // "Empezar" takes the place of "Siguiente" on the last page, which the onboarding reaches by its own state.
    offscreen([], ['onboarding-start']);
    show('FirstActivity');
    now('¿Qué quieres sostener?');
    press('first-read');
    const editor = route.replaced.at(-1) as { pathname: string; params: Record<string, string> };
    expect(editor.pathname).toBe('/editor');
    app.appStore.completeOnboarding(); // the onboarding's "Empezar", before the first activity
    show('Editor', editor.params);
    now('Nueva actividad');
    press('editor-save');
    await settle();
    reminderPrompt();
    expect(route.replaced.at(-1), 'the first activity lands on Month (TR-37)').toBe('/(tabs)/month');
    show('Month');
    now('Leer, 3 veces por semana');
  },
  '02-create-presets': async () => {
    for (const [name, preset, row] of PRESET_ROWS) {
      await open(`traceroutine://qa/seed?today=${DAY}&lang=es&data=empty`);
      now('26 de agosto');
      show('TabBar');
      // The preset's chip applies it to the new draft as the editor's `preset` parameter does (applyPreset, the
      // steps in the app's language); a static render cannot press it, since the draft is the editor's own state.
      show('Editor', { name, preset });
      press('editor-save');
      await settle();
      reminderPrompt();
      expect(route.dismissedTo.at(-1), `${preset}: Create lands on Month (TR-37)`).toBe('/(tabs)/month');
      show('Month');
      now(row);
    }
  },
  '03-mark-done': async () => {
    await open(SAMPLE_ES);
    now('26 de agosto', '0 de 3 hechas', 'Tratamiento: marcar como hecha');
    show('TabBar');
    show('Today');
    press('check-treatment');
    show('Today');
    now('Tratamiento: hecha, toca para deshacer', '1 de 3 hechas');
    press('check-plants');
    show('Today');
    now('Regar plantas: hecha, toca para deshacer', '2 de 3 hechas');
    press('check-read'); // logged as an amount: "How much?" first
    sheet('read', DAY, 'value');
    now('¿Cuánto?');
    await app.appStore.setLog('read', DAY, 'done', { value: 12, reason: null }); // what that sheet saves with 12 typed
    show('Today');
    now('Leer: hecha, toca para deshacer', '3 de 3 hechas');
    press('check-treatment');
    show('Today');
    now('Tratamiento: marcar como hecha', '2 de 3 hechas');
  },
  '04-minimum': async () => {
    await open(SAMPLE_ES);
    now('0 de 3 hechas');
    show('TabBar');
    show('Today');
    control('check-read').onLongPress?.();
    show('Today');
    now('Leer: mínima, toca para marcar como hecha', '1 de 3 hechas');
    // "Hice la mínima" in the row's menu (which opens from the row's own state) runs the circle's `minimum`, as its
    // screen-reader action does.
    offscreen([], ['row-menu-minimum']);
    control('check-treatment').onAccessibilityAction?.({ nativeEvent: { actionName: 'minimum' } });
    show('Today');
    now('Tratamiento: mínima, toca para marcar como hecha', '2 de 3 hechas');
    show('Month');
    now('Tratamiento, 26 ago: mínima');
    show('Today');
    press('check-read');
    show('Today');
    now('Leer: hecha, toca para deshacer', '2 de 3 hechas');
  },
  '05-skip-other': async () => {
    await open(SAMPLE_ES);
    show('TabBar');
    show('Today');
    // "Omitir" in the row's menu opens the skip sheet, whose field for the words shows once "Otro" is picked: both
    // open from their own state.
    offscreen([], ['row-menu-skip', 'log-other-words']);
    sheet('plants', DAY, 'skip');
    now('Omitir Regar plantas hoy');
    // What the skip sheet saves with "Otro" picked and its words typed.
    await app.appStore.setLog('plants', DAY, 'skip', { value: null, reason: 'other', note: SKIP_WORDS });
    show('Today');
    now('Regar plantas: omitida, toca para deshacer', '0 de 3 hechas');
    show('Month');
    now('Regar plantas, 26 ago: omitida');
    sheet('plants', DAY, 'full');
    now('Regar plantas · 26 ago', SKIP_WORDS);
    show('Month');
    now('Regar plantas, 26 ago: omitida');
  },
  '06-edit-past': async () => {
    await open(SAMPLE_ES);
    show('TabBar');
    show('Month');
    now('agosto 2026', 'Constancia global: 96%', 'Tratamiento, 24 ago: hecha');
    // A minimum counts as done; a skip is a due day missed; an empty past day reads "no hecha".
    for (const shows of [['mínima', '96%'], ['omitida', '93%'], ['no hecha', '93%'], ['hecha', '96%']]) {
      press('cell-treatment-2026-08-24');
      show('Month');
      now(`Tratamiento, 24 ago: ${shows[0]}`, `Constancia global: ${shows[1]}`);
    }
    now('Entrenar, 22 ago: no hecha · Empuje');
    sheet('gym', '2026-08-22', 'full');
    now('Entrenar · 22 ago');
    // What the day sheet saves with "hecha" picked, on a day that had no log.
    await app.appStore.setLog('gym', '2026-08-22', 'done', { value: null, reason: null, note: null });
    show('Month');
    now('Entrenar, 22 ago: hecha · Empuje');
  },
  '07-change-month': async () => {
    await open(SAMPLE_ES);
    show('TabBar');
    show('Month');
    now(...monthWords(2026, 8));
    for (const [y, m, shows] of [[2026, 7, ['Tratamiento, 15 jul: no toca']], [2026, 9, ['Tratamiento, 7 sep: toca', 'Tratamiento, 9 sep: no toca']]] as const) {
      draw(() => createElement(app.MonthGrid, { y, m }));
      now(...shows);
      for (const word of monthWords(y, m)) current.derived.es.add(word);
    }
    expect(monthWords(2026, 7)).toEqual(['julio 2026', 'Constancia global: Sin datos todavía']);
    expect(monthWords(2026, 9)[0]).toBe('septiembre 2026');
  },
  '08-language-theme': async () => {
    await open(SAMPLE_ES);
    show('TabBar');
    show('Settings');
    now('Idioma');
    press('settings-lang-en');
    show('Settings');
    now('Language');
    show('Today');
    now('August 26', '0 of 3 done');
    show('Settings');
    for (const mode of ['light', 'auto', 'dark']) {
      press(`settings-theme-${mode}`);
      show('Settings');
      expect(app.appStore.getState().themeMode).toBe(mode);
    }
    press('settings-lang-es');
    show('Settings');
    now('Idioma');
    show('Today');
    now('26 de agosto');
  },
  '09-export-csv': async () => {
    await open(SAMPLE_ES);
    show('TabBar');
    show('Settings');
    now('Exportar CSV');
    shared.names = [];
    press('settings-export-csv');
    await settle();
    expect(shared.names, 'Export CSV shares two files, one after the other, named after the pinned day').toEqual([`traceroutine-activities-${DAY}.csv`, `traceroutine-logs-${DAY}.csv`]);
    // The share sheet names each file; iOS may leave the extension out.
    for (const name of shared.names) current.derived.es.add(name.replace(/\.csv$/, '(\\.csv)?'));
  },
  '10-delete-all': async () => {
    for (const [lang, word, title, tagline] of [['es', 'BORRAR', 'Escribe BORRAR para confirmar', 'Tu rutina, a tu ritmo.'], ['en', 'DELETE', 'Type DELETE to confirm', 'Your routine, at your pace.']] as const) {
      await open(`traceroutine://qa/seed?today=${DAY}&lang=${lang}`);
      show('TabBar');
      show('Settings');
      // Delete all data opens its two sheets from Settings' own state: the first asks, and the last asks for the word,
      // which its button waits for (deleteAllConfirmWord in appStoreDeclarations.test.ts).
      expect(app.t('settings.deleteWord')).toBe(word);
      expect(app.t('settings.deleteType')).toBe(title);
      offscreen([app.t('settings.deleteTitle'), app.t('settings.deleteType')], ['delete-continue', 'delete-word', 'delete-confirm']);
      await app.appStore.clearAll(); // what that button does once the word is typed
      show('Onboarding');
      now(tagline);
      press('onboarding-skip');
      expect(route.replaced.at(-1)).toBe('/first-activity');
      show('FirstActivity');
      press('first-skip');
      expect(route.replaced.at(-1)).toBe('/(tabs)');
      show('Today');
      now(app.t('today.emptyTitle'));
    }
  },
};

beforeAll(async () => {
  const store = await import('../store/appStore');
  const i18n = await import('../i18n');
  const { redirectSystemPath } = await import('../../app/+native-intent');
  const { applyQaSeeds } = await import('../navigation/qaSeed');
  const { LogSheet } = await import('../ui/LogSheet');
  const { MonthGrid } = await import('../ui/month/MonthGrid');
  const { ThemeProvider } = await import('../ui/theme');
  const { monthOverall } = await import('../stats/statsModel');
  app = { ...store, ...i18n, redirectSystemPath, LogSheet, MonthGrid, ThemeProvider, monthOverall };
  screens = {
    Today: (await import('../../app/(tabs)/index')).default,
    Month: (await import('../../app/(tabs)/month')).default,
    Settings: (await import('../../app/(tabs)/settings')).default,
    Editor: (await import('../../app/editor')).default,
    Onboarding: (await import('../../app/onboarding')).default,
    FirstActivity: (await import('../../app/first-activity')).default,
    TabBar: (await import('../../app/(tabs)/_layout')).default,
  };
  await store.bootstrapStore(false, 'android');
  applyQaSeeds(store.appStore.seedForQa); // as app/_layout.tsx does once the store has loaded
  for (const key of Object.keys(WALKS) as FlowKey[]) {
    current = { shown: emptyShown(), ids: new Map(), derived: { es: new Set(), en: new Set() }, offscreen: { shown: emptyShown(), ids: new Set() } };
    reached.set(key, current);
    // Every flow starts on the app as just installed, which opens on the onboarding: common/start.yaml waits for
    // it before it opens the QA link.
    show('Onboarding');
    await WALKS[key]();
  }
  platform.OS = 'ios';
});

// ---------------------------------------------------------------------------------------------------------------
// What a flow may look for
// ---------------------------------------------------------------------------------------------------------------

/** What the system draws, not the app, and where: the prompt before a link opens the app, the permission alerts, the share sheet. */
const SYSTEM: Record<string, Os[]> = { Open: ['ios'], Allow: ['ios', 'android'], Close: ['ios'] };

/** Every literal test id in the app's code (`testID="…"`): what a walk may name for a sheet a static render cannot open. */
const CODE_IDS = new Set(
  ['app', 'src'].flatMap((dir) =>
    (readdirSync(join(root, dir), { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .flatMap((f) => [...readFileSync(join(root, dir, f), 'utf8').matchAll(/testID="([^"]+)"/g)].map((m) => m[1])),
  ),
);

/**
 * Maestro matches a text as a regular expression over the whole text. The flows write the app's words as they are,
 * a regex character escaped ("¿Borrar todos los datos\?"); the only pattern allowed is a share-sheet file's optional
 * extension, which the walk derives from the files Settings shares.
 */
const REGEX_CHARS = /[?*+()[\]{}|^$\\]/;
const unescaped = (text: string) => REGEX_CHARS.test(text.replace(/\\[.?*+()[\]{}|^$\\]/g, ''));
const unescape = (text: string) => text.replace(/\\([.?*+()[\]{}|^$\\])/g, '$1');

/** One step's context: the platforms it runs on, the app's language there, and the subflow's variables. */
interface Context {
  flow: FlowKey;
  oses: readonly Os[];
  lang: Lang;
  env: Record<string, string>;
  where: string;
}
interface Found {
  texts: { text: string; ctx: Context }[];
  ids: { id: string; ctx: Context; state?: string }[];
  typed: { text: string; ctx: Context }[];
  links: { link: string; ctx: Context }[];
  errors: string[];
}

/** `${NAME}` in a step, from the variables its runFlow passed. */
function fill(value: string, ctx: Context, found: Found): string {
  return value.replace(/\$\{(\w+)\}/g, (_, name: string) => {
    if (!(name in ctx.env)) found.errors.push(`${ctx.where}: \${${name}} is not passed to it`);
    return ctx.env[name] ?? '';
  });
}

function selector(sel: unknown, ctx: Context, found: Found): void {
  if (typeof sel === 'string') return void found.texts.push({ text: fill(sel, ctx, found), ctx });
  const s = (sel ?? {}) as Exclude<Selector, string>;
  if (s.text !== undefined) found.texts.push({ text: fill(String(s.text), ctx, found), ctx });
  if (s.id !== undefined) {
    const id = fill(String(s.id), ctx, found);
    found.ids.push({ id, ctx });
    if (s.selected !== undefined) found.ids.push({ id, ctx, state: s.selected ? 'selected' : 'unselected' });
    if (s.enabled !== undefined) found.ids.push({ id, ctx, state: s.enabled ? 'enabled' : 'disabled' });
  }
  if (s.id === undefined && s.text === undefined) found.errors.push(`${ctx.where}: a selector with neither a text nor an id`);
}

/** Every step of `commands`, the subflows' included, as Maestro would run them. */
function walk(commands: Command[], ctx: Context, dir: string, found: Found): Context {
  for (const [i, command] of commands.entries()) {
    const step = { ...ctx, where: `${ctx.where} step ${i + 1}` };
    const [name, arg] = typeof command === 'string' ? [command, undefined] : Object.entries(command)[0];
    switch (name) {
      case 'tapOn':
      case 'longPressOn':
      case 'assertVisible':
      case 'assertNotVisible':
        selector(arg, step, found);
        // Settings' language pill: from the next step on, the app speaks that language.
        if (name === 'tapOn' && typeof arg === 'object' && /^settings-lang-(es|en)$/.test(String((arg as { id?: string }).id))) ctx = { ...ctx, lang: String((arg as { id: string }).id).slice(-2) as Lang };
        break;
      case 'scrollUntilVisible':
        selector((arg as { element?: unknown }).element, step, found);
        break;
      case 'extendedWaitUntil':
        selector((arg as { visible?: unknown }).visible, step, found);
        break;
      case 'inputText':
        found.typed.push({ text: fill(String(arg), step, found), ctx: step });
        break;
      case 'openLink': {
        const link = fill(String(arg), step, found);
        found.links.push({ link, ctx: step });
        const seed = readQaSeed(link);
        if (seed) ctx = { ...ctx, lang: seed.lang };
        break;
      }
      case 'runFlow': {
        const run = typeof arg === 'string' ? { file: arg } : (arg as { file?: string; env?: Record<string, string>; when?: { platform?: string; visible?: unknown; notVisible?: unknown }; commands?: Command[] });
        let oses = ctx.oses;
        if (run.when?.platform) oses = oses.filter((os) => os === run.when!.platform!.toLowerCase());
        const inner = { ...step, oses };
        if (run.when?.visible !== undefined) selector(run.when.visible, inner, found);
        if (run.when?.notVisible !== undefined) selector(run.when.notVisible, inner, found);
        if (run.commands) ctx = { ...walk(run.commands, inner, dir, found), oses: ctx.oses, env: ctx.env, where: ctx.where };
        if (run.file) {
          const path = join(dir, run.file);
          if (!existsSync(path)) {
            found.errors.push(`${step.where}: runs ${run.file}, which is not there`);
            break;
          }
          const env = Object.fromEntries(Object.entries(run.env ?? {}).map(([k, v]) => [k, fill(String(v), step, found)]));
          const sub = readMaestro(path);
          const after = walk(sub.commands, { ...inner, env, where: `${sub.file} (from ${step.where})` }, dirname(path), found);
          ctx = { ...ctx, lang: after.lang };
        }
        break;
      }
      // Steps run again from the first if one fails: what they look for is what their commands look for.
      case 'retry': {
        const { maxRetries, commands: again } = (arg ?? {}) as { maxRetries?: unknown; commands?: Command[] };
        if (!Number.isInteger(maxRetries) || (maxRetries as number) < 1 || (maxRetries as number) > 3) found.errors.push(`${step.where}: a retry says how often it tries again, 1 to 3 times (Maestro allows no more)`);
        if (!again?.length) found.errors.push(`${step.where}: a retry with no commands`);
        else ctx = { ...walk(again, step, dir, found), where: ctx.where };
        break;
      }
      case 'launchApp':
      case 'pressKey':
      case 'back':
      case 'hideKeyboard':
      case 'waitForAnimationToEnd':
        break;
      // A swipe between two points of the screen looks for nothing: the system's share sheet, which iOS 26 draws
      // with no Close, is closed with one.
      case 'swipe': {
        const { start, end } = (arg ?? {}) as { start?: unknown; end?: unknown };
        const point = (p: unknown) => typeof p === 'string' && /^\d{1,3}%, ?\d{1,3}%$/.test(p);
        if (!point(start) || !point(end)) found.errors.push(`${step.where}: a swipe goes from one point of the screen to another, each as "x%, y%"`);
        break;
      }
      default:
        found.errors.push(`${step.where}: ${name} is a command these checks do not read; teach walk() what it looks for`);
    }
  }
  return ctx;
}

/** All a flow looks for, its subflows' included. */
function lookFor(key: FlowKey): Found {
  const flow = flows.get(key)!;
  const found: Found = { texts: [], ids: [], typed: [], links: [], errors: [] };
  walk(flow.commands, { flow: key, oses: PLATFORMS, lang: 'es', env: {}, where: flow.file }, FLOWS, found);
  return found;
}

/** Why a text a flow looks for is not one the app shows there, or null when it is. */
function textProblem(raw: string, ctx: Context): string | null {
  const r = reached.get(ctx.flow)!;
  if (r.derived[ctx.lang].has(raw)) return null;
  if (unescaped(raw)) return `"${raw}" has an unescaped regex character: Maestro reads a text as a regular expression`;
  const text = unescape(raw);
  const missing = ctx.oses.filter((os) => !(r.shown[os][ctx.lang].has(text) || r.offscreen.shown[os][ctx.lang].has(text) || SYSTEM[text]?.includes(os)));
  return missing.length ? `"${text}" is not shown in ${ctx.lang} on ${missing.join(' and ')} in this flow: draw it in its walk, or, for a sheet a static render cannot open, name it there with offscreen()` : null;
}

// ---------------------------------------------------------------------------------------------------------------
// The checks
// ---------------------------------------------------------------------------------------------------------------

describe('the end-to-end flows (TR-76)', () => {
  it('are the ten flows of TR-76, each a Maestro flow for the app on both platforms', () => {
    expect([...flows.keys()]).toEqual(Object.keys(TEN));
    for (const [key, flow] of flows) {
      expect(flow.header.appId, flow.file).toBe(appJson.expo.ios.bundleIdentifier);
      expect(flow.header.name, `${flow.file}: a name for Maestro's report`).toBeTruthy();
      expect(readFileSync(join(root, flow.file), 'utf8'), `${flow.file} says what it covers`).toContain(`TR-76 · flow ${Number(key.slice(0, 2))}`);
    }
    expect(appJson.expo.android.package).toBe(appJson.expo.ios.bundleIdentifier);
  });
  it('tag the three critical ones, which CI runs on every pull request: create, mark done and edit the past', () => {
    const tagged = [...flows].filter(([, f]) => f.header.tags?.includes('critical')).map(([key]) => key);
    expect(tagged).toEqual(CRITICAL);
    for (const [, f] of flows) for (const tag of f.header.tags ?? []) expect(tag, `${f.file}: CI selects flows by the tag critical alone`).toBe('critical');
  });
  it('make, in flow 2, the activities its walk makes: one per preset, each with the row Month shows for it', () => {
    const steps = flows.get('02-create-presets')!.commands;
    const made = steps.flatMap((step, i) => {
      const run = (step as { runFlow?: { file?: string; env?: Record<string, string> } }).runFlow;
      if (run?.file !== 'common/create-activity.yaml') return [];
      // The row Month shows: the next check after it (the reminders' prompt, if any, comes first).
      const row = steps.slice(i + 1).find((s): s is { assertVisible: string } => typeof s === 'object' && 'assertVisible' in s);
      return [[run.env?.NAME, run.env?.PRESET, row?.assertVisible]];
    });
    expect(made).toEqual(PRESET_ROWS);
    expect(PRESET_ROWS.map(([, preset]) => preset)).toEqual(PRESET_IDS);
  });
  it('each start from the QA link, on a fixed day and in a fixed language, the app as just installed', () => {
    const start = readMaestro(join(FLOWS, 'common/start.yaml'));
    // The link waits for the app's first screen: Android hands a link that comes during the launch to nobody. A
    // launch that never draws it is made again: CI's emulator sometimes kills the process it has just started.
    expect(start.commands[0]).toEqual({
      retry: {
        maxRetries: 2,
        commands: [
          { launchApp: { clearState: true, permissions: { notifications: 'allow' } } },
          { extendedWaitUntil: { visible: { id: 'onboarding-next' }, timeout: 45000 } },
        ],
      },
    });
    expect(start.commands[1]).toEqual({ runFlow: { file: 'seed.yaml', env: { LINK: '${LINK}', READY: '${READY}' } } });
    expect(start.commands).toHaveLength(2);
    const seed = readMaestro(join(FLOWS, 'common/seed.yaml'));
    expect(seed.commands[0]).toEqual({ openLink: '${LINK}' });
    expect(seed.commands.at(-1)).toMatchObject({ extendedWaitUntil: { visible: '${READY}' } });
    for (const [key, flow] of flows) {
      const first = flow.commands[0] as { runFlow?: { file?: string; env?: { LINK?: string; READY?: string } } };
      expect(first.runFlow?.file, `${flow.file} starts with common/start.yaml`).toBe('common/start.yaml');
      const found = lookFor(key as FlowKey);
      expect(found.links.length, flow.file).toBeGreaterThan(0);
      for (const { link, ctx } of found.links) {
        const qa = readQaSeed(link);
        expect(qa, `${ctx.where}: ${link} is a QA link the app reads`).not.toBeNull();
        expect(qa?.today, `${ctx.where}: the flows' fixed day`).toBe(DAY);
      }
    }
  });
  it('use only texts the app shows in that flow, in the language it speaks at that step, on both platforms', () => {
    const problems: string[] = [];
    for (const key of flows.keys()) {
      const found = lookFor(key as FlowKey);
      problems.push(...found.errors);
      for (const { text, ctx } of found.texts) {
        const problem = textProblem(text, ctx);
        if (problem) problems.push(`${ctx.where}: ${problem}`);
      }
    }
    expect(problems).toEqual([]);
  });
  it('use only test ids the app gives the controls of that flow, in the states the flows look for', () => {
    const problems: string[] = [];
    for (const key of flows.keys()) {
      const r = reached.get(key as FlowKey)!;
      for (const { id, ctx, state } of lookFor(key as FlowKey).ids) {
        const states = r.ids.get(id);
        if (!states && !CODE_IDS.has(id)) problems.push(`${ctx.where}: no control has the test id "${id}"`);
        else if (!states && !r.offscreen.ids.has(id)) problems.push(`${ctx.where}: "${id}" is not drawn in this flow: draw it in its walk, or, on a sheet a static render cannot open, name it there with offscreen()`);
        else if (state && states && !states.has(state)) problems.push(`${ctx.where}: "${id}" is never drawn ${state} there`);
        else if (state && !states) {
          // A control of a sheet a static render cannot open: its state is the code's to say.
          const source = ['app', 'src'].flatMap((dir) => (readdirSync(join(root, dir), { recursive: true }) as string[]).filter((f) => /\.tsx$/.test(f)).map((f) => readFileSync(join(root, dir, f), 'utf8'))).join('\n');
          const element = new RegExp(`<\\w+[^>]*testID="${id}"[^>]*>`).exec(source)?.[0] ?? '';
          const prop = state === 'selected' || state === 'unselected' ? 'on=' : 'disabled=';
          if (!element.includes(prop)) problems.push(`${ctx.where}: "${id}" has no ${prop} to be ${state} in the code`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
  it('name off screen only what the flow looks for and its walk cannot draw', () => {
    const problems: string[] = [];
    for (const key of flows.keys()) {
      const r = reached.get(key as FlowKey)!;
      const found = lookFor(key as FlowKey);
      for (const id of r.offscreen.ids) {
        if (!found.ids.some((x) => x.id === id)) problems.push(`${key}: its walk names "${id}" off screen, which the flow never looks for`);
        if (r.ids.has(id)) problems.push(`${key}: its walk names "${id}" off screen, but draws it`);
      }
      for (const os of PLATFORMS) {
        for (const lang of ['es', 'en'] as const) {
          for (const text of r.offscreen.shown[os][lang]) {
            if (!found.texts.some((x) => x.ctx.lang === lang && x.ctx.oses.includes(os) && unescape(x.text) === text)) problems.push(`${key}: its walk names "${text}" off screen on ${os}, which the flow never looks for there`);
            if (r.shown[os][lang].has(text)) problems.push(`${key}: its walk names "${text}" off screen on ${os}, but draws it`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });
  it("type only one ASCII word at a time, which Android takes from Maestro and the keyboard's autocorrect leaves alone", () => {
    // A space after a word lets the keyboard correct it, and so does Return after a name (create-activity.yaml):
    // names are words of the emulator's and the simulator's English keyboard.
    const english = ['Yoga', 'Piano', 'Pilates', 'Golf', 'Karate', 'Surf', 'Gym'];
    for (const key of flows.keys()) {
      for (const { text, ctx } of lookFor(key as FlowKey).typed) expect(text, ctx.where).toMatch(/^[\x21-\x7e]+$/);
    }
    expect(PRESET_ROWS.map(([name]) => name)).toEqual(english);
  });
  it('keep their shared steps in .maestro/common, which Maestro runs only from the flows', () => {
    const config = readMaestroConfig();
    expect(config).toEqual({ flows: ['*'] });
    const shared = readdirSync(join(FLOWS, 'common')).sort();
    expect(shared).toEqual(['close-share-sheet.yaml', 'create-activity.yaml', 'reminder-prompt.yaml', 'seed.yaml', 'start.yaml']);
    for (const f of shared) expect(readMaestro(join(FLOWS, 'common', f)).header.appId, f).toBe(appJson.expo.ios.bundleIdentifier);
  });
  it('are walked here through every state they look for, and say how to run them', () => {
    expect([...reached.keys()].sort()).toEqual(Object.keys(TEN));
    const readme = readFileSync(join(FLOWS, 'README.md'), 'utf8');
    for (const words of ['maestro test .maestro', '--include-tags=critical', 'EXPO_PUBLIC_QA_BUILD=1', 'traceroutine://qa/seed', '--profile qa']) expect(readme).toContain(words);
  });
});

/** .maestro/config.yaml, Maestro's settings for the folder. */
function readMaestroConfig(): unknown {
  const docs = parseAllDocuments(readFileSync(join(FLOWS, 'config.yaml'), 'utf8'));
  return Array.isArray(docs) ? docs[0]?.toJS() : null;
}
