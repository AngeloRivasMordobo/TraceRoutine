/// <reference types="node" />
/**
 * plugins/withFamilyQueries.js (docs/trace-family-v1.md §3): the native declarations that let `Linking.canOpenURL`
 * tell whether a caller is installed — Android's `<queries>` and iOS's `LSApplicationQueriesSchemes` — with the
 * callers' schemes only, every variant (TraceRoutine has one build), and the mark that tells the app its build has them
 * (`extra.familyQueries`). Offline and without a prebuild: the plugin's mods run here on a sample manifest and a sample
 * Info.plist. Ported from TraceObjective's src/config/familyQueries.test.ts.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { QUERY_SCHEMES } from './catalogue';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')) as { expo: Record<string, unknown> & { plugins: (string | [string, unknown])[]; extra?: Record<string, unknown> } };

type Intent = { action?: { $: Record<string, string> }[]; data?: { $: Record<string, string> }[]; category?: unknown[] };
type Query = { intent?: Intent[]; package?: { $: Record<string, string> }[] };
type Manifest = { manifest: { $: Record<string, string>; queries?: Query[]; application?: unknown[] } };
type Plist = Record<string, unknown> & { LSApplicationQueriesSchemes?: string[] };
type ModConfig = Record<string, unknown> & { modResults?: unknown; modRequest?: Record<string, unknown> };
type Mod = (config: ModConfig) => Promise<ModConfig>;
type PluginConfig = Record<string, unknown> & { name: string; slug: string; extra?: Record<string, unknown>; mods?: { android?: Record<string, Mod>; ios?: Record<string, Mod> } };
type Plugin = ((config: PluginConfig) => PluginConfig) & {
  FAMILY_SCHEMES: readonly string[];
  addQueries(manifest: Manifest, schemes: readonly string[]): Manifest;
  addQueriesSchemes(plist: Plist, schemes: readonly string[]): Plist;
};

const plugin = require('../../plugins/withFamilyQueries.js') as Plugin;

const VIEW = 'android.intent.action.VIEW';
const view = (scheme: string): Intent => ({ action: [{ $: { 'android:name': VIEW } }], data: [{ $: { 'android:scheme': scheme } }] });
const SCHEMES = ['traceobjective', 'traceobjective-qa', 'traceobjective-dev', 'tracemastery', 'tracemastery-qa', 'tracemastery-dev'];

/** A manifest like the prebuild template's: no `<queries>`. */
const sampleManifest = (queries?: Query[]): Manifest => ({
  manifest: {
    $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
    ...(queries ? { queries } : {}),
    application: [{ $: { 'android:name': '.MainApplication' } }],
  },
});

/** The schemes the `<queries>` VIEW intents declare, in order. */
const declaredOnAndroid = (m: Manifest) =>
  (m.manifest.queries ?? []).flatMap((q) => q.intent ?? []).filter((i) => i.action?.some((a) => a.$['android:name'] === VIEW)).flatMap((i) => i.data?.map((d) => d.$['android:scheme']) ?? []);

/** Runs the plugin on a config and both of its mods on the sample native files. */
async function run(config: PluginConfig, manifest = sampleManifest(), plist: Plist = {}) {
  const out = plugin({ ...config });
  const android = out.mods?.android ?? {};
  const ios = out.mods?.ios ?? {};
  expect(Object.keys(android)).toEqual(['manifest']);
  expect(Object.keys(ios)).toEqual(['infoPlist']);
  const m = await android.manifest({ ...out, modResults: manifest, modRequest: { platform: 'android', introspect: false } });
  const p = await ios.infoPlist({ ...out, modResults: plist, modRequest: { platform: 'ios', introspect: false } });
  return { manifest: m.modResults as Manifest, plist: p.modResults as Plist };
}

const routine = (): PluginConfig => ({ name: 'TraceRoutine', slug: 'traceroutine', scheme: 'traceroutine' });

describe('plugins/withFamilyQueries.js (§3)', () => {
  it('declares the catalogue’s callers, every variant: TraceObjective’s and TraceMastery’s schemes', () => {
    expect([...plugin.FAMILY_SCHEMES]).toEqual(QUERY_SCHEMES);
    expect([...plugin.FAMILY_SCHEMES]).toEqual(SCHEMES);
  });

  it('adds one VIEW intent per scheme under <queries> and the schemes to LSApplicationQueriesSchemes', async () => {
    const { manifest, plist } = await run(routine());
    expect(manifest.manifest.queries).toEqual([{ intent: SCHEMES.map(view) }]);
    expect(plist.LSApplicationQueriesSchemes).toEqual(SCHEMES);
    expect(manifest.manifest.application).toEqual([{ $: { 'android:name': '.MainApplication' } }]); // the rest untouched
  });

  it('never declares anything but a caller’s scheme: no package query, no category, no other app', async () => {
    const { manifest, plist } = await run(routine());
    for (const scheme of [...declaredOnAndroid(manifest), ...(plist.LSApplicationQueriesSchemes ?? [])]) expect(scheme).toMatch(/^trace(objective|mastery)(-qa|-dev)?$/);
    for (const q of manifest.manifest.queries ?? []) {
      expect(q.package).toBeUndefined();
      for (const intent of q.intent ?? []) expect(intent.category).toBeUndefined();
    }
  });

  it('keeps what other plugins declared, and running it twice changes nothing', async () => {
    const mail: Intent = { action: [{ $: { 'android:name': 'android.intent.action.SENDTO' } }], data: [{ $: { 'android:scheme': 'mailto' } }] };
    const first = await run(routine(), sampleManifest([{ intent: [mail, view('tracemastery')] }]), { LSApplicationQueriesSchemes: ['mailto', 'tracemastery'] });
    expect(first.manifest.manifest.queries).toEqual([{ intent: [mail, view('tracemastery'), ...SCHEMES.filter((s) => s !== 'tracemastery').map(view)] }]);
    expect(first.plist.LSApplicationQueriesSchemes).toEqual(['mailto', 'tracemastery', ...SCHEMES.filter((s) => s !== 'tracemastery')]);

    const again = await run(routine(), structuredClone(first.manifest), structuredClone(first.plist));
    expect(again.manifest).toEqual(first.manifest);
    expect(again.plist).toEqual(first.plist);
    expect(plugin.addQueries(structuredClone(first.manifest), SCHEMES)).toEqual(first.manifest);
    expect(plugin.addQueriesSchemes(structuredClone(first.plist), SCHEMES)).toEqual(first.plist);
  });

  it('marks the config (extra.familyQueries), keeping what extra holds and leaving the config it was given as it was', () => {
    const config: PluginConfig = { ...routine(), extra: { router: {}, eas: { projectId: 'x' } } };
    const before = structuredClone(config.extra);
    expect(plugin(config).extra).toEqual({ ...before, familyQueries: true });
    expect(config.extra).toEqual(before);
    expect(plugin(routine()).extra).toEqual({ familyQueries: true });
  });

  it('the mark reaches the public config, the one the app reads as Constants.expoConfig (expo config --type public)', () => {
    const { getConfig } = require('expo/config') as typeof import('expo/config');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'traceroutine-queries-'));
    try {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'traceroutine', version: '1.0.0' }));
      const expo = { name: 'TraceRoutine', slug: 'traceroutine', scheme: 'traceroutine', extra: appJson.expo.extra, plugins: [path.join(ROOT, 'plugins/withFamilyQueries.js')] };
      fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({ expo }));
      const { exp } = getConfig(dir, { isPublicConfig: true, skipSDKVersionRequirement: true });
      expect(exp.extra).toEqual({ ...appJson.expo.extra, familyQueries: true });
      expect(exp).not.toHaveProperty('mods');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is registered in app.json (a native change: the next build carries it, not an update)', () => {
    expect(appJson.expo.plugins).toContain('./plugins/withFamilyQueries');
  });
});
