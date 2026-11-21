import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { redirectSystemPath } from '../../app/+native-intent';
import { ALIASES, resolveSystemPath } from './links';

const root = fileURLToPath(new URL('../..', import.meta.url));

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
  });
});
