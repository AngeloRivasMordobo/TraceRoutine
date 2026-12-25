/**
 * The QA link (TR-76): traceroutine://qa/seed?today=2026-08-26&lang=es, the fixed start the end-to-end tests open
 * first. Only a QA build (src/qa.ts) takes it: app/+native-intent.tsx hands it here, and the store
 * replaces everything with that start (`appStore.seedForQa`) and pins "today" to the link's date until the app is
 * relaunched. `data` says what the app then holds: the sample activities and their logs (`sample`, the default),
 * none (`empty`), or none and the onboarding, as on a first launch (`first-launch`). `pro=1` turns Pro on with it
 * (src/store/entitlements.ts), until the app is relaunched; without it Pro is off. `editor=conversation` opens a new
 * activity in the conversational editor, an experiment no store build shows (src/store/experiments.ts, TR-98), until
 * the app is relaunched; without it, in the form. In any other build the link is one like any other the app has no
 * screen for. Pure TypeScript, so app/+native-intent.tsx and Vitest read it
 * without React Native.
 */
import { isValidKey, type DateKey } from '../engine';
import { isLang, type Lang } from '../i18n';
import { isEditorVariant, type EditorVariant } from '../store/experiments';
import { noteLaunch, openLink } from './links';

/** What the app holds after the link: the sample, nothing, or nothing and the onboarding (a first launch). */
export const QA_DATA = ['sample', 'empty', 'first-launch'] as const;
export type QaData = (typeof QA_DATA)[number];

export interface QaSeed {
  /** The day "today" is pinned to until the app is relaunched. */
  today: DateKey;
  lang: Lang;
  data: QaData;
  /** Whether Pro is on until the app is relaunched (`pro=1`), to test the Pro features before the purchase exists. */
  pro: boolean;
  /**
   * `demo`: until the app is relaunched the app sells Pro from a made-up catalogue that charges nothing (`store=demo`,
   * src/purchases/demo.ts, TR-96), so the Pro screen can be walked before the products exist in the stores. Left out,
   * the build sells what its keys let it sell.
   */
  store?: 'demo';
  /**
   * The editor a new activity opens in until the app is relaunched, when the link names one the app has
   * (`editor=conversation`, TR-98). Left out, it is the form.
   */
  editor?: EditorVariant;
}

/** traceroutine://qa/seed, the scheme and the path in any case, with two slashes or three and a trailing slash, then the query. */
const SEED_LINK = /^traceroutine:\/\/\/?qa\/seed\/?(?:\?([^#]*))?(?:#[\s\S]*)?$/i;

/**
 * The seed a link asks for, or null: any other link, and a seed link without a real date, one of the app's languages
 * and, if it names one, a `data` the app knows. Other parameters are left aside.
 */
export function readQaSeed(url: string): QaSeed | null {
  const m = SEED_LINK.exec(url);
  if (!m) return null;
  const params = new Map<string, string>();
  for (const pair of (m[1] ?? '').split('&')) {
    if (!pair) continue;
    const at = pair.indexOf('=');
    try {
      params.set(decodeURIComponent(at < 0 ? pair : pair.slice(0, at)), decodeURIComponent(at < 0 ? '' : pair.slice(at + 1)));
    } catch {
      return null; // a malformed escape: no seed rather than a guess
    }
  }
  const today = params.get('today') ?? '';
  const lang = params.get('lang');
  const data = params.get('data') ?? 'sample';
  if (!isValidKey(today) || !isLang(lang) || !(QA_DATA as readonly string[]).includes(data)) return null;
  const editor = params.get('editor');
  return { today, lang, data: data as QaData, pro: params.get('pro') === '1', ...(params.get('store') === 'demo' ? { store: 'demo' as const } : {}), ...(isEditorVariant(editor) ? { editor } : {}) };
}

type Apply = (seed: QaSeed) => Promise<void>;
/** The store's side, there once it has loaded (app/_layout.tsx): it replaces the data and pins the day. */
let apply: Apply | null = null;
/** A seed that came before the store had loaded (the link that launched the app), and each wait for it. */
let waiting: { seed: QaSeed; settled: (() => void)[] } | null = null;

const run = (fn: Apply, seed: QaSeed): Promise<void> => Promise.resolve().then(() => fn(seed)).catch(() => {});

/**
 * Hands a seed to the store: at once once it has loaded, or as soon as it has. Resolves once the seed is applied, or
 * failed to be, which leaves the data as it was. A newer seed that comes while one waits takes its place, and the
 * waits for both end with it.
 */
export function requestQaSeed(seed: QaSeed): Promise<void> {
  if (apply) return run(apply, seed);
  return new Promise<void>((resolve) => {
    waiting = { seed, settled: [...(waiting?.settled ?? []), resolve] };
  });
}

/**
 * The store's side of the seeds, which app/_layout.tsx hands over once the store has loaded: from then on each seed is
 * applied as it comes, and one that came before is applied now. The function returned takes it back.
 */
export function applyQaSeeds(fn: Apply): () => void {
  apply = fn;
  const before = waiting;
  waiting = null;
  if (before) void run(fn, before.seed).then(() => before.settled.forEach((settle) => settle()));
  return () => {
    if (apply === fn) apply = null;
  };
}

/** Today's link: where a seed link leads once its seed is applied. */
const TODAY = 'traceroutine://today';

/**
 * The path a seed link opens, for app/+native-intent.tsx (QA builds only): Today, once the seed is applied. The link
 * that launched the app cannot wait for it, since no screen draws before the launch link has its path and the store
 * loads under the first screen: it opens Today at once, and the seed lands as soon as the store has loaded. Like any
 * link that names a screen, it wins over the tab the app was left on (TR-146). While the app is open, an editor with
 * unsaved changes asks first, as for any link (TR-158): "Keep editing" drops the seed with the link.
 */
export function openQaSeed(seed: QaSeed, url: string, initial: boolean): string | Promise<string | null> {
  if (initial) {
    noteLaunch(url);
    void requestQaSeed(seed);
    return '/';
  }
  return Promise.resolve(openLink(TODAY)).then((path) => (path === null ? null : requestQaSeed(seed).then(() => path)));
}
