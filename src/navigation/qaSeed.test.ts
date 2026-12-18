/**
 * The QA link (TR-76), traceroutine://qa/seed?today=…&lang=…, from where it is read (app/+native-intent.tsx) to where it
 * is handed to the store (app/_layout.tsx, `applyQaSeeds`). A QA build takes it, before any screen at launch and while
 * the app is open; any other build leaves it as it came, a link like any other the app has no screen for. What the
 * store then holds is src/store/qaSeed.test.ts.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Draft } from './links';
import { readQaSeed, type QaSeed } from './qaSeed';

/** Whether this is a QA build (src/qa.ts): a store build unless a test says so. */
const qa = vi.hoisted(() => ({ build: false }));
vi.mock('../qa', () => ({
  get QA_BUILD() {
    return qa.build;
  },
}));

const LINK = 'traceroutine://qa/seed?today=2026-08-26&lang=es';
const SEED: QaSeed = { today: '2026-08-26', lang: 'es', data: 'sample', pro: false };

/** A new run of the app: the links, the seeds and app/+native-intent.tsx as they load, the app opened from its icon. */
async function launch() {
  vi.resetModules();
  const links = await import('./links');
  const seeds = await import('./qaSeed');
  const { redirectSystemPath } = await import('../../app/+native-intent');
  links.noteLaunch('traceroutine:///');
  return { ...links, ...seeds, redirectSystemPath };
}
type App = Awaited<ReturnType<typeof launch>>;

/** The store's side as app/_layout.tsx hands it over: each seed it applies, in order, and when each one ends. */
function store(app: App, fail = false) {
  const applied: QaSeed[] = [];
  const log: string[] = [];
  const stop = app.applyQaSeeds(async (seed) => {
    log.push(`apply ${seed.today}`);
    applied.push(seed);
    if (fail) throw new Error('SQLITE_FULL');
  });
  return { applied, log, stop };
}

/** An editor with unsaved changes, held as app/editor.tsx holds them; its question waits for `answer`. */
function editor(app: App) {
  let reply: ((discard: boolean) => void) | null = null;
  let leaving = false;
  const draft: Draft = {
    unsaved: () => !leaving,
    ask: () => new Promise<boolean>((resolve) => (reply = resolve)),
    discard: () => { leaving = true; },
    close: () => {},
  };
  const release = app.holdDraft(draft);
  return { answer: (discard: boolean) => reply?.(discard), asked: () => reply !== null, release };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => { qa.build = false; });
afterEach(() => { qa.build = false; });

describe('reading the QA link (TR-76)', () => {
  it('reads the day, the language and what the app holds, the sample unless the link says otherwise', () => {
    expect(readQaSeed(LINK)).toEqual(SEED);
    expect(readQaSeed('traceroutine://qa/seed?today=2026-12-31&lang=en&data=empty')).toEqual({ today: '2026-12-31', lang: 'en', data: 'empty', pro: false });
    // Pro is on only for pro=1, until the app is relaunched (src/store/entitlements.ts).
    expect(readQaSeed('traceroutine://qa/seed?today=2026-12-31&lang=en&pro=1')).toEqual({ today: '2026-12-31', lang: 'en', data: 'sample', pro: true });
    expect(readQaSeed('traceroutine://qa/seed?today=2026-12-31&lang=en&pro=yes')?.pro).toBe(false);
    expect(readQaSeed('traceroutine://qa/seed?data=first-launch&lang=es&today=2027-01-01')).toEqual({ today: '2027-01-01', lang: 'es', data: 'first-launch', pro: false });
  });
  it('reads the editor a new activity opens in when the link names one the app has, and leaves it out otherwise (TR-98)', () => {
    const base = 'traceroutine://qa/seed?today=2026-08-26&lang=es';
    expect(readQaSeed(`${base}&editor=conversation`)).toEqual({ ...SEED, editor: 'conversation' });
    expect(readQaSeed(`${base}&editor=form`)).toEqual({ ...SEED, editor: 'form' });
    expect(readQaSeed(`${base}&pro=1&editor=conversation&data=empty`)).toEqual({ today: '2026-08-26', lang: 'es', data: 'empty', pro: true, editor: 'conversation' });
    // A value it does not know is no editor: the seed is read as without it, and the form opens.
    for (const editor of ['Conversation', 'chat', '', '1']) expect(readQaSeed(`${base}&editor=${editor}`), editor).toEqual(SEED);
    expect(readQaSeed(base)).not.toHaveProperty('editor');
  });
  it('reads it with two slashes or three, a trailing slash, in capitals, escaped and with parameters it does not use', () => {
    for (const url of [
      'traceroutine:///qa/seed?today=2026-08-26&lang=es',
      'traceroutine://qa/seed/?today=2026-08-26&lang=es',
      'TraceRoutine://QA/Seed?today=2026-08-26&lang=es',
      'traceroutine://qa/seed?today=2026%2D08%2D26&lang=es',
      'traceroutine://qa/seed?today=2026-08-26&lang=es&run=42#top',
      'traceroutine://qa/seed?&today=2026-08-26&&lang=es',
    ]) {
      expect(readQaSeed(url), url).toEqual(SEED);
    }
  });
  it('reads no seed from any other link, nor from one without a real day, a language of the app or a data it knows', () => {
    for (const url of [
      'traceroutine://qa/seed', // no day, no language
      'traceroutine://qa/seed?lang=es',
      'traceroutine://qa/seed?today=2026-08-26',
      'traceroutine://qa/seed?today=2026-02-30&lang=es', // no such day
      'traceroutine://qa/seed?today=26-08-2026&lang=es',
      'traceroutine://qa/seed?today=2026-08-26&lang=fr',
      'traceroutine://qa/seed?today=2026-08-26&lang=ES',
      'traceroutine://qa/seed?today=2026-08-26&lang=es&data=all',
      'traceroutine://qa/seed?today=2026-08-26&lang=es&data=%E0%A4%A', // a malformed escape
      'traceroutine://qa/seeds?today=2026-08-26&lang=es',
      'traceroutine://qa/seed/more?today=2026-08-26&lang=es',
      'traceroutine://qa?today=2026-08-26&lang=es',
      'traceroutine://today?today=2026-08-26&lang=es',
      'https://example.com/qa/seed?today=2026-08-26&lang=es',
      'exp+traceroutine://qa/seed?today=2026-08-26&lang=es',
      '',
    ]) {
      expect(readQaSeed(url), url).toBeNull();
    }
  });
});

describe('the QA link in a store build (TR-76): one like any other the app has no screen for', () => {
  it('is left as it came, at launch and while the app is open, as traceroutine://somewhere-else is', async () => {
    const app = await launch();
    const { applied } = store(app);
    for (const initial of [true, false]) {
      expect(app.redirectSystemPath({ path: LINK, initial }), String(initial)).toBe(LINK);
      expect(app.redirectSystemPath({ path: 'traceroutine://somewhere-else', initial }), String(initial)).toBe('traceroutine://somewhere-else');
    }
    await settled();
    expect(applied).toEqual([]);
  });
  it('wins over the tab the app was left on at launch, as any link that names a screen does, and changes nothing else', async () => {
    const app = await launch();
    expect(app.tabToRestore('stats')).toBe('stats');
    app.redirectSystemPath({ path: LINK, initial: true });
    expect(app.tabToRestore('stats')).toBeNull();
  });
  it('waits for the question of an editor with unsaved changes, as any link does (TR-158), and applies nothing', async () => {
    const app = await launch();
    const { applied } = store(app);
    const edit = editor(app);
    const next = app.redirectSystemPath({ path: LINK, initial: false });
    expect(next).toBeInstanceOf(Promise);
    expect(edit.asked()).toBe(true);
    edit.answer(true);
    expect(await next).toBe(LINK);
    expect(applied).toEqual([]);
    edit.release();
  });
});

describe('the QA link in a QA build (TR-76)', () => {
  beforeEach(() => { qa.build = true; });

  it('while the app is open, opens Today once the store has applied the seed', async () => {
    const app = await launch();
    const { applied, log } = store(app);
    const next = Promise.resolve(app.redirectSystemPath({ path: LINK, initial: false })).then((path) => {
      log.push(`open ${path}`);
      return path;
    });
    expect(await next).toBe('/');
    expect(applied).toEqual([SEED]);
    expect(log).toEqual(['apply 2026-08-26', 'open /']);
  });
  it('at launch, opens Today at once and applies the seed as soon as the store has loaded', async () => {
    const app = await launch();
    // No screen draws until the launch link has its path, and the store loads under the first screen: it cannot wait.
    expect(app.redirectSystemPath({ path: 'traceroutine://qa/seed?today=2026-08-26&lang=en&data=first-launch', initial: true })).toBe('/');
    await settled();
    const { applied } = store(app); // app/_layout.tsx, once the store has loaded
    await settled();
    expect(applied).toEqual([{ today: '2026-08-26', lang: 'en', data: 'first-launch', pro: false }]);
  });
  it('at launch, wins over the tab the app was left on, as any link that names a screen does (TR-146)', async () => {
    const app = await launch();
    expect(app.tabToRestore('settings')).toBe('settings');
    app.redirectSystemPath({ path: LINK, initial: true });
    expect(app.tabToRestore('settings')).toBeNull();
  });
  it('applies only the newest of the seeds that came before the store had loaded, and each waits for it', async () => {
    const app = await launch();
    const first = app.redirectSystemPath({ path: LINK, initial: false });
    const second = app.redirectSystemPath({ path: 'traceroutine://qa/seed?today=2026-09-01&lang=en&data=empty', initial: false });
    let opened = 0;
    void Promise.all([first, second]).then(() => (opened = 2));
    await settled();
    expect(opened).toBe(0); // the store has not loaded yet
    const { applied } = store(app);
    expect(await first).toBe('/');
    expect(await second).toBe('/');
    expect(applied).toEqual([{ today: '2026-09-01', lang: 'en', data: 'empty', pro: false }]);
  });
  it('applies each seed in turn once the store has loaded, and stops when the store takes its side back', async () => {
    const app = await launch();
    const { applied, stop } = store(app);
    await app.redirectSystemPath({ path: LINK, initial: false });
    await app.redirectSystemPath({ path: 'traceroutine://qa/seed?today=2026-08-27&lang=es&data=empty', initial: false });
    expect(applied.map((s) => `${s.today} ${s.data}`)).toEqual(['2026-08-26 sample', '2026-08-27 empty']);
    stop();
    const later = app.redirectSystemPath({ path: LINK, initial: false });
    await settled();
    expect(applied).toHaveLength(2); // it waits for the store again
    const again = store(app);
    expect(await later).toBe('/');
    expect(again.applied).toEqual([SEED]);
  });
  it('still opens Today when the store fails to apply the seed, which leaves the data as it was', async () => {
    const app = await launch();
    const { applied } = store(app, true);
    expect(await app.redirectSystemPath({ path: LINK, initial: false })).toBe('/');
    expect(applied).toEqual([SEED]);
  });
  it('asks an editor with unsaved changes first: "Keep editing" drops the seed, "Discard" applies it and opens Today (TR-158)', async () => {
    const app = await launch();
    const { applied } = store(app);
    const kept = editor(app);
    const dropped = app.redirectSystemPath({ path: LINK, initial: false });
    kept.answer(false);
    expect(await dropped).toBeNull();
    expect(applied).toEqual([]);
    const next = app.redirectSystemPath({ path: LINK, initial: false });
    kept.answer(true);
    expect(await next).toBe('/');
    expect(applied).toEqual([SEED]);
    kept.release();
  });
  it('leaves a QA link it cannot read as it came, so it shows the screen for a link the app has no screen for', async () => {
    const app = await launch();
    const { applied } = store(app);
    for (const url of ['traceroutine://qa/seed?today=2026-08-26', 'traceroutine://qa/seed?today=2026-08-32&lang=es']) {
      expect(app.redirectSystemPath({ path: url, initial: false }), url).toBe(url);
      expect(app.redirectSystemPath({ path: url, initial: true }), url).toBe(url);
    }
    await settled();
    expect(applied).toEqual([]);
  });
  it("is applied by the store once it has loaded, the layout's first loaded step, and let go when the layout goes (app/_layout.tsx)", () => {
    const layout = readFileSync(fileURLToPath(new URL('../../app/_layout.tsx', import.meta.url)), 'utf8');
    expect(layout).toMatch(/void ensureStore\(__DEV__, Platform\.OS\)\.then\(async \(\) => \{\s*(?:\/\/[^\n]*\n\s*)*stopSeeds = applyQaSeeds\(appStore\.seedForQa\);/);
    expect(layout).toMatch(/return \(\) => \{[^}]*\bstopSeeds\?\.\(\);[^}]*\};\s*\}, \[\]\);/);
  });
  it('rewrites every other link as a store build does', async () => {
    const app = await launch();
    expect(app.redirectSystemPath({ path: 'traceroutine://new?name=Read', initial: false })).toBe('/editor?name=Read');
    expect(app.redirectSystemPath({ path: 'traceroutine://today', initial: true })).toBe('/');
    expect(app.redirectSystemPath({ path: 'traceroutine://month', initial: false })).toBe('traceroutine://month');
    const unreadable = { toString: () => { throw new Error('unreadable'); } } as unknown as string;
    expect(app.redirectSystemPath({ path: unreadable, initial: false })).toBe('/');
  });
});
