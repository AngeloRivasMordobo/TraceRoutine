import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { redirectSystemPath } from '../../app/+native-intent';
import { requestToday, takeOpenRequest } from '../reminders/openRequest';
import { ALIASES, isTab, noteLaunch, noteTabsShown, resolveSystemPath, tabHref, TABS, tabToRestore } from './links';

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
