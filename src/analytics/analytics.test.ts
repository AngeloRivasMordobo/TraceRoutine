import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALLOWED_PROPS, sanitize, setAnalyticsOptOut, setAnalyticsSink, track, type EventName, type Sink } from './index';

// __DEV__ is a React Native global; tests run in node.
(globalThis as Record<string, unknown>).__DEV__ = false;

describe('analytics without PII (TR-77)', () => {
  afterEach(() => setAnalyticsOptOut(false));

  it('drops unknown keys, free text and long strings', () => {
    expect(sanitize('create_activity', { type: 'everyN', anchor: 'relative', first_activity: true, name: 'Tratamiento de ansiedad' })).toEqual({ type: 'everyN', anchor: 'relative', first_activity: true });
    expect(sanitize('skip', { reason: 'no time' })).toEqual({});
    expect(sanitize('skip', { reason: 'noTime' })).toEqual({ reason: 'noTime' });
    expect(sanitize('open_grid', { anything: 1 })).toEqual({});
    // An import the limit of 5 left partly archived says so (TR-163, TR-161); the activities' names never go.
    expect(sanitize('free_limit_reached', { active: 5, source: 'import', names: 'Walk,Read' })).toEqual({ active: 5, source: 'import' });
    // A shared month says its format and whether the names were hidden (TR-92); what the image shows never goes.
    expect(sanitize('share_month', { format: 'story', names_hidden: true, names: 'Walk,Read', month: '2026-08', pct: 86 })).toEqual({ format: 'story', names_hidden: true });
  });
  it('lets through which editor an activity was created in, the form or the experiment\'s sentence, and nothing typed there (TR-98)', () => {
    for (const editor_variant of ['form', 'conversation']) {
      expect(sanitize('create_activity', { type: 'everyN', anchor: 'relative', first_activity: false, editor_variant, minimal: '3 breaths' })).toEqual({ type: 'everyN', anchor: 'relative', first_activity: false, editor_variant });
    }
    expect(sanitize('create_activity', { type: 'daily', editor_variant: 'I want to meditate' })).toEqual({ type: 'daily' });
    // No other event carries it: it says how an activity was created.
    expect(sanitize('complete', { type: 'daily', editor_variant: 'form' })).toEqual({ type: 'daily' });
  });
  it('honors opt-out before reaching the sink', () => {
    const sink: Sink = { track: vi.fn(), setOptOut: vi.fn(), setUserProperties: vi.fn() };
    setAnalyticsSink(sink);
    setAnalyticsOptOut(true);
    track('complete', { type: 'daily' });
    expect(sink.track).not.toHaveBeenCalled();
    expect(sink.setOptOut).toHaveBeenCalledWith(true);
    setAnalyticsOptOut(false);
    track('complete', { type: 'daily', note: 'private' });
    expect(sink.track).toHaveBeenCalledWith('complete', { type: 'daily' });
  });
  it('never breaks the app if a sink throws', () => {
    setAnalyticsSink({ track: () => { throw new Error('network'); } });
    expect(() => track('backup')).not.toThrow();
  });
});

describe('mood and sleep never leave the app (TR-95)', () => {
  const ABOUT_THEM = /mood|sleep|wellness|dailynote/i;

  it('has no event and no property for them', () => {
    const names = Object.entries(ALLOWED_PROPS).flatMap(([event, props]) => [event, ...props]);
    expect(names.filter((name) => ABOUT_THEM.test(name))).toEqual([]);
  });
  it('drops them from any event handed them by mistake', () => {
    for (const event of Object.keys(ALLOWED_PROPS) as EventName[]) {
      expect(sanitize(event, { mood: 4, sleepHours: 7.5, sleep_hours: 7.5, wellness: true, dailyNotes: 30 }), event).toEqual({});
    }
  });
  it('is sent by no file of the feature: its model, its screens and its stats import no analytics', () => {
    const root = fileURLToPath(new URL('../..', import.meta.url));
    const files = ['src/wellness', 'src/ui/wellness', 'src/stats']
      .flatMap((dir) => readdirSync(join(root, dir)).map((name) => join(dir, name)))
      .filter((file) => !file.includes('.test.') && (file.includes('wellness') || file.includes('Wellness')));
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const file of files) expect(readFileSync(join(root, file), 'utf8'), file).not.toMatch(/from '[^']*(?:analytics|posthog|sentry)[^']*'|\btrack\(|\bsetUserProperties\(/i);
    // And the properties that travel with every event are read from a list that names neither (src/analytics/watch.ts).
    expect(readFileSync(join(root, 'src/analytics/watch.ts'), 'utf8')).not.toMatch(ABOUT_THEM);
  });
});
