import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CommonActions, StackActions, StackRouter, type ParamListBase, type RouterConfigOptions, type StackNavigationState } from 'expo-router/build/react-navigation/routers';
import { beforeEach, describe, expect, it } from 'vitest';
import { redirectSystemPath } from '../../app/+native-intent';
import { requestToday, takeOpenRequest } from '../reminders/openRequest';
import { ALIASES, editorScreenId, isTab, noteLaunch, noteTabsShown, resolveSystemPath, tabHref, TABS, tabToRestore } from './links';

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
