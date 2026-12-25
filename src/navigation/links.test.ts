import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CommonActions, StackActions, StackRouter, type ParamListBase, type RouterConfigOptions, type StackNavigationState } from 'expo-router/build/react-navigation/routers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { redirectSystemPath } from '../../app/+native-intent';
import { requestToday, takeOpenRequest } from '../reminders/openRequest';
import { ALIASES, editorScreenId, heldElsewhere, holdDraft, isTab, noteLaunch, noteTabsShown, resolveSystemPath, tabHref, TABS, tabToRestore, type Draft } from './links';

const root = fileURLToPath(new URL('../..', import.meta.url));

// The launch is noted once per run of the app; each test starts from the app opened from its icon.
beforeEach(() => noteLaunch('traceroutine:///'));

describe('links that name no route of their own (TR-144, TR-145)', () => {
  it('opens Today for traceroutine://today, with two slashes or three, a trailing slash or in capitals', () => {
    for (const url of ['traceroutine://today', 'traceroutine:///today', 'traceroutine://today/', 'traceroutine://TODAY', 'TraceRoutine://Today']) {
      expect(resolveSystemPath(url), url).toBe('/');
    }
  });
  it('opens the editor for traceroutine://new, never the tab that hands over to it', () => {
    for (const url of ['traceroutine://new', 'traceroutine:///new', 'traceroutine://new/', 'traceroutine://NEW']) {
      expect(resolveSystemPath(url), url).toBe('/editor');
    }
  });
  it('keeps the query, so a link can fill the editor in', () => {
    expect(resolveSystemPath('traceroutine://new?name=Read')).toBe('/editor?name=Read');
    expect(resolveSystemPath('traceroutine:///today?from=widget')).toBe('/?from=widget');
  });
  it('leaves every other URL as it came', () => {
    for (const url of [
      'traceroutine://month', // a route of its own, which already worked
      'traceroutine://',
      'traceroutine:///', // the app opened from its icon
      'traceroutine://today/extra',
      'traceroutine://constructor', // a name every object has is no alias
      'exp+traceroutine://expo-development-client/?url=http%3A%2F%2F192.168.1.5%3A8081', // a development build
      'https://example.com/today',
      '/editor',
    ]) {
      expect(resolveSystemPath(url), url).toBe(url);
    }
  });
  it('points at routes the app has', () => {
    const routeFile = (path: string) => join(root, 'app', path === '/' ? '(tabs)/index.tsx' : `${path.slice(1)}.tsx`);
    for (const to of Object.values(ALIASES)) expect(existsSync(routeFile(to)), to).toBe(true);
  });
  it('keeps the Trace family’s query as it came, for the editor to read (docs/trace-family-v1.md §2)', () => {
    const fromObjective = 'traceroutine://new?name=Ensayar%20en%20voz%20alta%2010%20min&ref=to%3Ag1%3Aa1&v=1&days=1%2C3%2C6&time=18%3A00&from=traceobjective';
    expect(resolveSystemPath(fromObjective)).toBe('/editor?name=Ensayar%20en%20voz%20alta%2010%20min&ref=to%3Ag1%3Aa1&v=1&days=1%2C3%2C6&time=18%3A00&from=traceobjective');
  });
});

describe('the Trace family’s routes (docs/trace-family-v1.md §2)', () => {
  it('opens an activity’s editor for traceroutine://item/<id>?v=1', () => {
    expect(resolveSystemPath('traceroutine://item/a_mj4k2?v=1')).toBe('/editor?id=a_mj4k2');
    expect(resolveSystemPath('traceroutine:///item/a_1/?v=1')).toBe('/editor?id=a_1');
    expect(resolveSystemPath('TraceRoutine://Item/a_1?x=y&v=1')).toBe('/editor?id=a_1');
    expect(redirectSystemPath({ path: 'traceroutine://item/a_1?v=1', initial: true })).toBe('/editor?id=a_1');
  });
  it('opens the first screen, never the screen for a link it has no screen for, for an item link it cannot read', () => {
    for (const url of ['traceroutine://item/a_1', 'traceroutine://item/a_1?v=2', 'traceroutine://item?v=1', 'traceroutine://item/a%201?v=1', 'traceroutine://item/a/b?v=1', `traceroutine://item/${'x'.repeat(129)}?v=1`, 'traceroutine://item/%E0?v=1']) {
      expect(resolveSystemPath(url), url).toBe('/');
    }
  });
  it('opens the first screen for family/linked and family/open, which name nothing in TraceRoutine', () => {
    for (const url of ['traceroutine://family/linked?app=traceobjective&ref=to%3Ag1&id=g1&v=1', 'traceroutine://family/open?ref=to%3Ag1&v=1', 'traceroutine://family', 'traceroutine:///family/whatever']) {
      expect(resolveSystemPath(url), url).toBe('/');
      expect(redirectSystemPath({ path: url, initial: true }), url).toBe('/');
    }
  });
  it('opens such a link as the app’s icon does, on the tab it was left on; an item link names its screen', () => {
    for (const url of ['traceroutine://family/linked?v=1', 'traceroutine://family/open?ref=x&v=1', 'traceroutine://item/a_1']) {
      noteLaunch(url);
      expect(tabToRestore('stats'), url).toBe('stats');
    }
    noteLaunch('traceroutine://item/a_1?v=1');
    expect(tabToRestore('stats')).toBeNull();
  });
});

describe('app/+native-intent', () => {
  it('rewrites the launch URL and a link that comes while the app is open alike', () => {
    expect(redirectSystemPath({ path: 'traceroutine://new', initial: true })).toBe('/editor');
    expect(redirectSystemPath({ path: 'traceroutine://new', initial: false })).toBe('/editor');
    expect(redirectSystemPath({ path: 'traceroutine://today', initial: false })).toBe('/');
    expect(redirectSystemPath({ path: 'traceroutine://month', initial: false })).toBe('traceroutine://month');
  });
  it('opens Today rather than crash on a path it cannot read', () => {
    const unreadable = { toString: () => { throw new Error('unreadable'); } } as unknown as string;
    expect(redirectSystemPath({ path: unreadable, initial: false })).toBe('/');
    expect(redirectSystemPath({ path: unreadable, initial: true })).toBe('/');
  });
  it('notes the launch URL only: a link while the app is open leaves the tab to reopen on alone', () => {
    redirectSystemPath({ path: 'traceroutine:///', initial: true });
    redirectSystemPath({ path: 'traceroutine://month', initial: false });
    expect(tabToRestore('stats')).toBe('stats');
    redirectSystemPath({ path: 'traceroutine://today', initial: true });
    expect(tabToRestore('stats')).toBeNull();
  });
});

describe('traceroutine://new while the editor is open (TR-144)', () => {
  // The root Stack of app/_layout.tsx. expo-router turns a screen's `dangerouslySingular` into its getId
  // (build/useScreens.js), and its own copy of this router (build/layouts/StackClient.js, which does not load in Node)
  // finds a route by that id the same way. The link reaches the Stack as this navigate, its query as the params.
  type Stack = StackNavigationState<ParamListBase>;
  const routeNames = ['onboarding', '(tabs)', 'first-activity', 'editor'];
  const router = StackRouter({});
  const ids: RouterConfigOptions['routeGetIdList'] = { editor: (o) => editorScreenId('editor', o.params || {}) };
  const stack = (...routes: { key: string; name: string; params?: Record<string, string> }[]): Stack =>
    ({ stale: false, type: 'stack', key: 'root', index: routes.length - 1, routeNames, routes, preloadedRoutes: [] });
  const tabs = { key: 'tabs', name: '(tabs)' };
  const editor = (params?: Record<string, string>) => ({ key: 'editor', name: 'editor', params });
  const link = (state: Stack, query?: Record<string, string>, routeGetIdList = ids) =>
    router.getStateForAction(state, CommonActions.navigate({ name: 'editor', params: query, path: '/editor' }), { routeNames, routeParamList: {}, routeGetIdList }) as Stack;
  /** Each route's key and params; a route the link added shows as 'added'. */
  const shown = (state: Stack) => state.routes.map((r) => ({ key: r.key.startsWith('editor-') ? 'added' : r.key, params: r.params }));

  it("opens a new activity's editor over an edit, and leaves the edit under it as it was", () => {
    const walk = stack(tabs, editor({ id: 'walk' }));
    // With no editor ids, the link took the edit over and dropped its id.
    expect(shown(link(walk, undefined, {}))).toEqual([{ key: 'tabs', params: undefined }, { key: 'editor', params: undefined }]);
    const next = link(walk);
    expect(shown(next)).toEqual([{ key: 'tabs', params: undefined }, { key: 'editor', params: { id: 'walk' } }, { key: 'added', params: undefined }]);
    expect(next.index).toBe(2);
    expect(shown(link(walk, { name: 'Read' }))[2]).toEqual({ key: 'added', params: { name: 'Read' } }); // traceroutine://new?name=Read
  });
  it('opens that new editor once, however many links follow', () => {
    const once = link(stack(tabs, editor({ id: 'walk' })));
    expect(link(once).routes.map((r) => r.key)).toEqual(once.routes.map((r) => r.key));
  });
  it("keeps a new activity's editor, the \"+\"'s or the first activity's, as the only one", () => {
    expect(shown(link(stack(tabs, editor()), { name: 'Read' }))).toEqual([{ key: 'tabs', params: undefined }, { key: 'editor', params: { name: 'Read' } }]);
    // The first activity's editor can be the only route; the screen keeps the params it opened with (app/editor.tsx).
    expect(link(stack(editor({ first: '1', preset: 'daily', name: 'Read' }))).routes.map((r) => r.key)).toEqual(['editor']);
  });
  it("gives a new activity's editor its id, and an edit none, whatever the activity's id", () => {
    for (const id of ['walk', 'new']) expect(editorScreenId('editor', { id }), id).toBeUndefined();
    for (const params of [{}, { id: '' }, { id: ['a', 'b'] }, { first: '1', name: 'Read' }]) expect(editorScreenId('editor', params), JSON.stringify(params)).toBe('new');
  });
  it('never moves an edit up from under another screen: expo-router warns that can freeze the native stack', () => {
    // A copy of the tabs over Walk's editor, and Walk opened again from it: a second editor, Walk's first one left where it is.
    const below = stack(tabs, editor({ id: 'walk' }), { key: 'tabs2', name: '(tabs)' });
    const next = router.getStateForAction(below, StackActions.push('editor', { id: 'walk' }), { routeNames, routeParamList: {}, routeGetIdList: ids }) as Stack;
    expect(shown(next).map((r) => r.key)).toEqual(['tabs', 'editor', 'tabs2', 'added']);
  });
  it('is how the root Stack tells its editors apart', () => {
    expect(readFileSync(join(root, 'app/_layout.tsx'), 'utf8')).toMatch(/<Stack\.Screen name="editor" dangerouslySingular=\{editorScreenId\}/);
  });
});

describe('a link that comes while an editor has unsaved changes (TR-158)', () => {
  // A link that opens a tab reaches the root Stack as the tabs' screen in its route's params, and the Stack takes them
  // in as it draws (useNavigationBuilder), with no beforeRemove: the editor went, changes and all, on both platforms.
  // app/+native-intent.tsx now holds such a link while an editor has changes, until its back's question is answered.

  /** An editor with unsaved changes, held as app/editor.tsx holds them; its question waits for `answer`. */
  type Open = { draft: Draft; log: string[]; answer: (discard: boolean) => void; release: () => void };
  const open: Open[] = [];
  function editor(name = 'editor', ask?: () => Promise<boolean>): Open {
    const log: string[] = [];
    const replies: ((discard: boolean) => void)[] = [];
    let leaving = false;
    const draft: Draft = {
      unsaved: () => !leaving,
      ask: ask ?? (() => {
        log.push(`${name} asks`);
        return new Promise<boolean>((reply) => replies.push(reply));
      }),
      discard: () => {
        log.push(`${name} lets go`);
        leaving = true;
      },
      close: () => log.push(`${name} closes the editors`),
    };
    const held = { draft, log, answer: (discard: boolean) => replies.shift()?.(discard), release: holdDraft(draft) };
    open.push(held);
    return held;
  }
  /** Each link while the app is open, as expo-router's linking hands it over. */
  const link = (url: string) => redirectSystemPath({ path: url, initial: false });
  /** Let the answers and the links they let on settle. */
  const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
  afterEach(async () => {
    for (const e of open) e.answer(false); // no question is left waiting for the next case
    await settled();
    for (const e of open.splice(0)) e.release();
  });

  it('lets a link on at once while no editor has unsaved changes', () => {
    expect(link('traceroutine://today')).toBe('/');
    const saved = editor();
    saved.draft.discard(); // saved, or let go: the editor is closing
    expect(link('traceroutine://today')).toBe('/');
    expect(link('traceroutine://month')).toBe('traceroutine://month');
    expect(saved.log).toEqual(['editor lets go']);
  });
  it('holds a link that opens a tab, and drops it on "Keep editing"', async () => {
    const edit = editor();
    const today = link('traceroutine://today');
    expect(today).toBeInstanceOf(Promise);
    expect(edit.log).toEqual(['editor asks']);
    edit.answer(false);
    expect(await today).toBeNull(); // the app stays on the editor, changes and all
    expect(edit.log).toEqual(['editor asks']);
    expect(edit.draft.unsaved()).toBe(true);
    void link('traceroutine://month'); // the next link asks again
    expect(edit.log).toEqual(['editor asks', 'editor asks']);
  });
  it('on "Discard", lets the changes go and closes the editor before the link goes on', async () => {
    const edit = editor();
    const today = Promise.resolve(link('traceroutine://today')).then((path) => {
      edit.log.push(`then ${path}`);
      return path;
    });
    edit.answer(true);
    expect(await today).toBe('/');
    expect(edit.log).toEqual(['editor asks', 'editor lets go', 'editor closes the editors', 'then /']);
  });
  it('holds every link but the editor\'s own: a tab, a screen the app has not and the bare scheme alike', async () => {
    for (const [url, path] of [
      ['traceroutine://today', '/'],
      ['traceroutine://month', 'traceroutine://month'],
      ['traceroutine:///stats?from=widget', 'traceroutine:///stats?from=widget'],
      ['traceroutine://settings', 'traceroutine://settings'],
      ['traceroutine://', 'traceroutine://'],
      ['traceroutine://somewhere-else', 'traceroutine://somewhere-else'], // a screen over the editor, whose "Go to Today" closes it
    ]) {
      const edit = editor();
      const next = link(url);
      expect(next, url).toBeInstanceOf(Promise);
      edit.answer(true);
      expect(await next, url).toBe(path);
      edit.release();
    }
  });
  it("asks nothing for the editor's own link: traceroutine://new closes nothing (TR-144)", () => {
    const edit = editor();
    expect(link('traceroutine://new')).toBe('/editor');
    expect(link('traceroutine:///new?name=Read')).toBe('/editor?name=Read');
    expect(link('traceroutine://new?name=Leer&ref=to%3Ag1%3Aa1&v=1&from=traceobjective')).toBe('/editor?name=Leer&ref=to%3Ag1%3Aa1&v=1&from=traceobjective');
    expect(edit.log).toEqual([]);
  });
  it("asks first for an activity's editor (traceroutine://item/<id>), as for a tab: an edit never goes under another", async () => {
    const edit = editor();
    const item = link('traceroutine://item/a_1?v=1');
    expect(item).toBeInstanceOf(Promise);
    edit.answer(true);
    expect(await item).toBe('/editor?id=a_1');
    expect(edit.log).toEqual(['editor asks', 'editor lets go', 'editor closes the editors']);
    edit.release();
    const other = editor();
    const family = link('traceroutine://family/linked?v=1');
    other.answer(false);
    expect(await family).toBeNull();
  });
  it('asks the editor on top once for two open editors, and lets both go on "Discard"', async () => {
    // traceroutine://new over an edit with changes, then changes in the new one too.
    const edit = editor('edit');
    const created = editor('new');
    const today = link('traceroutine://today');
    expect([...edit.log, ...created.log]).toEqual(['new asks']);
    created.answer(true);
    expect(await today).toBe('/');
    expect(edit.log).toEqual(['edit lets go']);
    expect(created.log).toEqual(['new asks', 'new lets go', 'new closes the editors']);
  });
  it('asks the edit under a new editor that has no changes, and it closes them both', async () => {
    const edit = editor('edit');
    const today = link('traceroutine://today');
    expect(edit.log).toEqual(['edit asks']);
    edit.answer(true);
    expect(await today).toBe('/');
    expect(edit.log).toEqual(['edit asks', 'edit lets go', 'edit closes the editors']);
  });
  it('asks once while more links come, and lets the newest on', async () => {
    const edit = editor();
    const today = link('traceroutine://today');
    const month = link('traceroutine://month');
    expect(await today).toBeNull(); // the newer link took its place
    expect(edit.log).toEqual(['editor asks']);
    edit.answer(true);
    expect(await month).toBe('traceroutine://month');
    expect(edit.log).toEqual(['editor asks', 'editor lets go', 'editor closes the editors']);
  });
  it('holds the Today that a link it cannot read opens, too', async () => {
    const edit = editor();
    const unreadable = { toString: () => { throw new Error('unreadable'); } } as unknown as string;
    const next = link(unreadable);
    expect(edit.log).toEqual(['editor asks']);
    edit.answer(true);
    expect(await next).toBe('/');
  });
  it('lets the link on as before when the question cannot be put, letting nothing go', async () => {
    for (const ask of [() => Promise.reject(new Error('no alert')), () => { throw new Error('no alert'); }]) {
      const edit = editor('editor', ask);
      expect(await link('traceroutine://month')).toBe('traceroutine://month');
      expect(edit.log).toEqual([]);
      expect(edit.draft.unsaved()).toBe(true);
      edit.release();
    }
  });
  it('still lets the link on after "Discard" when closing the editors fails, and holds the next one as before', async () => {
    const edit = editor();
    edit.draft.close = () => { throw new Error('no navigator'); };
    const today = link('traceroutine://today');
    edit.answer(true);
    expect(await today).toBe('/'); // a link to a tab closes the editors itself as the tabs come up
    const kept = editor();
    const month = link('traceroutine://month');
    expect(kept.log).toEqual(['editor asks']);
    kept.answer(false);
    expect(await month).toBeNull();
  });
  it('holds nothing at launch, when there is no editor yet', () => {
    editor();
    expect(redirectSystemPath({ path: 'traceroutine://today', initial: true })).toBe('/');
  });
  it('holds nothing once the editor has closed', () => {
    const edit = editor();
    edit.release();
    expect(link('traceroutine://today')).toBe('/');
    expect(edit.log).toEqual([]);
  });
  it('tells Create in a new editor whether the edit under it still has changes, which Month would close (TR-37)', () => {
    const edit = editor('edit');
    const created = editor('new');
    expect(heldElsewhere(created.draft)).toBe(true);
    expect(heldElsewhere(edit.draft)).toBe(true); // the new one has changes too
    edit.draft.discard();
    expect(heldElsewhere(created.draft)).toBe(false);
    edit.release();
    created.release();
    expect(heldElsewhere(created.draft)).toBe(false);
  });

  // What the editor's "close" does to the root Stack (navigation.popTo('(tabs)', undefined, { merge: true })), and
  // why the link needs it: with nothing under the editor, the link put the tabs over it and left it there.
  const routeNames = ['onboarding', '(tabs)', 'first-activity', 'editor', '+not-found'];
  const router = StackRouter({});
  const options = { routeNames, routeParamList: {}, routeGetIdList: { editor: (o: { params?: object }) => editorScreenId('editor', (o.params ?? {}) as Record<string, string>) } };
  type Stack = StackNavigationState<ParamListBase>;
  const stack = (...routes: { key: string; name: string; params?: object }[]): Stack =>
    ({ stale: false, type: 'stack', key: 'root', index: routes.length - 1, routeNames, routes, preloadedRoutes: [] });
  const tabs = { key: 'tabs', name: '(tabs)', params: { screen: 'stats' } };
  const close = (state: Stack) => router.getStateForAction(state, StackActions.popTo('(tabs)', undefined, { merge: true }), options) as Stack;
  /** A link to a tab as the root Stack takes it in: navigate to the tabs, popping what is over them. */
  const toTab = (state: Stack) => router.getStateForAction(state, CommonActions.navigate({ name: '(tabs)', params: { screen: 'month' }, pop: true }), options) as Stack;

  it('closes every editor over the tabs, and leaves the tabs as they were', () => {
    for (const over of [[{ key: 'edit', name: 'editor', params: { id: 'walk' } }], [{ key: 'edit', name: 'editor', params: { id: 'walk' } }, { key: 'new', name: 'editor' }]]) {
      const next = close(stack(tabs, ...over));
      expect(next.routes).toEqual([tabs]);
      expect(next.routes[0]).toBe(tabs); // the same route, its params kept
    }
  });
  it('puts the tabs in place of an editor with nothing under it, which a link alone left under them', () => {
    const alone = stack({ key: 'first', name: 'editor', params: { first: '1' } });
    expect(toTab(alone).routes.map((r) => r.name)).toEqual(['editor', '(tabs)']); // the "discarded" draft, still under the tabs
    const closed = close(alone);
    expect(closed.routes.map((r) => r.name)).toEqual(['(tabs)']);
    expect(toTab(closed).routes.map((r) => r.name)).toEqual(['(tabs)']);
  });
  it("is held by the editor while it has changes, with its back's question", () => {
    const screen = readFileSync(join(root, 'app/editor.tsx'), 'utf8');
    const why = 'app/editor.tsx holds its changes against links while it has any (TR-158): find where it does now and update this test';
    expect(screen, why).toMatch(/useEffect\(\(\) => \(touched \? holdDraft\(hold\) : undefined\), \[touched, hold\]\);/);
    expect(screen, why).toMatch(/ask: \(\) => new Promise<boolean>\(\(answer\) => askDiscard\(\(\) => answer\(true\), \(\) => answer\(false\)\)\),/);
    expect(screen, why).toMatch(/close: \(\) => navigation\.popTo\('\(tabs\)', undefined, \{ merge: true \}\),/);
  });
});

describe('the tab the app reopens on (TR-146)', () => {
  it('is the tab it was left on, when it opens from its icon', () => {
    for (const tab of ['month', 'stats', 'settings'] as const) expect(tabToRestore(tab)).toBe(tab);
  });
  it('is none when that tab is Today, where the app opens anyway', () => {
    expect(tabToRestore('index')).toBeNull();
  });
  it('gives way to the screen a launch link names, the app has it or not', () => {
    for (const url of ['traceroutine://today', 'traceroutine://month', 'traceroutine://new', 'traceroutine:///new?name=Read', 'TRACEROUTINE://Stats', 'traceroutine://somewhere-else']) {
      noteLaunch(url);
      expect(tabToRestore('stats'), url).toBeNull();
    }
  });
  it('gives way to a tapped reminder that asks for Today, while it waits (TR-152)', () => {
    requestToday('gym');
    expect(tabToRestore('settings')).toBeNull();
    takeOpenRequest();
    expect(tabToRestore('settings')).toBe('settings');
  });
  it('is restored once per launch: tabs that mount later, over another screen, open where they were sent', () => {
    expect(tabToRestore('stats')).toBe('stats'); // the launch's first tabs, as they draw
    expect(tabToRestore('stats')).toBe('stats'); // drawn again before they show: reading it uses nothing up
    noteTabsShown();
    expect(tabToRestore('stats')).toBeNull(); // e.g. the first activity's "Not now" after a link while the app was open
    noteLaunch('traceroutine:///'); // the app opened again
    expect(tabToRestore('stats')).toBe('stats');
  });
  it('is used up by the launch\'s first tabs even when a tapped reminder won over it (TR-152)', () => {
    requestToday('gym');
    expect(tabToRestore('settings')).toBeNull();
    noteTabsShown();
    takeOpenRequest();
    expect(tabToRestore('settings')).toBeNull();
  });
  it("takes no development build's own URL, and no URL at all, for a link", () => {
    for (const url of [
      'exp+traceroutine://expo-development-client/?url=http%3A%2F%2F192.168.1.5%3A8081',
      'traceroutine://expo-development-client/?url=http%3A%2F%2F192.168.1.5%3A8081',
      'traceroutine://',
      '',
    ]) {
      noteLaunch('traceroutine://month'); // a link first, so each URL below has to undo it
      noteLaunch(url);
      expect(tabToRestore('stats'), url).toBe('stats');
    }
  });
  it('is one of the four tabs of the bar, never the "+" between them', () => {
    expect(TABS.map(tabHref)).toEqual(['/', '/month', '/stats', '/settings']);
    for (const tab of TABS) expect(existsSync(join(root, 'app/(tabs)', `${tab}.tsx`)), tab).toBe(true);
    for (const other of ['new', 'editor', 'onboarding', 'Stats', '', undefined, null]) expect(isTab(other), String(other)).toBe(false);
  });
});
