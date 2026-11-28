/**
 * Store configuration for the iOS launch, decided on 2026-10-19: iPhone only, no export-compliance
 * prompt, Spanish and English listed on the App Store, EAS builds on the SDK 57 image and an
 * EAS Submit profile for App Store Connect. Android's live configuration must not move.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import appJson from '../../app.json';
import easJson from '../../eas.json';

// The tokens pick the monospace face per platform; the colours are all this file needs.
vi.mock('react-native', () => ({ Platform: { select: (o: Record<string, unknown>) => o.default } }));
const { dark } = await import('../ui/tokens');

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const ios = appJson.expo.ios as Record<string, unknown> & { config?: Record<string, unknown>; infoPlist?: Record<string, unknown> };
const plugins = appJson.expo.plugins as (string | [string, unknown])[];
const pluginProps = (name: string) => (plugins.find((p) => Array.isArray(p) && p[0] === name) as [string, Record<string, string>] | undefined)?.[1];

describe('iOS app config', () => {
  it('ships for iPhone only', () => {
    expect(ios.supportsTablet).toBe(false);
    expect(ios.bundleIdentifier).toBe('app.traceroutine');
  });
  it('declares no non-exempt encryption, so builds skip the export-compliance question', () => {
    // The app only talks HTTPS through the OS (PostHog and Sentry, when configured); no crypto of its own.
    expect(ios.config?.usesNonExemptEncryption).toBe(false);
  });
  it('declares Spanish and English so the App Store lists both', () => {
    expect(ios.infoPlist?.CFBundleLocalizations).toEqual(['en', 'es']);
    const locales = pluginProps('./plugins/withIosLocales');
    expect(Object.keys(locales ?? {}).sort()).toEqual(['en', 'es']);
    for (const file of Object.values(locales ?? {})) {
      const json = JSON.parse(readFileSync(join(root, file), 'utf8')) as { ios?: Record<string, string> };
      expect(json.ios?.CFBundleDisplayName).toBe(appJson.expo.name);
    }
  });
  it('localizes iOS only: the locales plugin registers no Android mod', () => {
    const withIosLocales = require('../../plugins/withIosLocales.js') as (config: object, props: object) => { mods?: Record<string, Record<string, unknown>> };
    const out = withIosLocales({ name: 'TraceRoutine', slug: 'traceroutine' }, pluginProps('./plugins/withIosLocales') ?? {});
    expect(Object.keys(out.mods ?? {})).toEqual(['ios']);
    expect(Object.keys(out.mods?.ios ?? {})).toEqual(['xcodeproj']);
    expect((appJson.expo as Record<string, unknown>).locales).toBeUndefined();
  });
  it('hands both language files to Expo\'s iOS locales step when the mod runs, so the .lproj folders get written', async () => {
    // The plugin and this test load the same CommonJS copy of expo/config-plugins, so the spy sees the
    // plugin's call. Expo's step writes nothing when the config it receives has no `locales`.
    type Mod = (config: object) => Promise<object>;
    const { IOSConfig } = require('expo/config-plugins') as { IOSConfig: { Locales: { setLocalesAsync: (config: object, options: object) => Promise<unknown>; getLocales: (config: object) => unknown } } };
    const project = { pbxproj: 'stand-in' };
    const spy = vi.spyOn(IOSConfig.Locales, 'setLocalesAsync').mockResolvedValue(project);
    try {
      const withIosLocales = require('../../plugins/withIosLocales.js') as (config: object, props: object) => { mods: { ios: { xcodeproj: Mod } } };
      const props = pluginProps('./plugins/withIosLocales') ?? {};
      const out = withIosLocales({ name: 'TraceRoutine', slug: 'traceroutine' }, props);
      const result = (await out.mods.ios.xcodeproj({
        ...out,
        modResults: project,
        modRequest: { projectRoot: root, platformProjectRoot: join(root, 'ios'), platform: 'ios', modName: 'xcodeproj', introspect: false },
      })) as { modResults: unknown };
      expect(spy).toHaveBeenCalledTimes(1);
      const [config, options] = spy.mock.calls[0];
      expect(IOSConfig.Locales.getLocales(config)).toEqual({ en: './locales/en.json', es: './locales/es.json' });
      expect(options).toEqual({ projectRoot: root, project });
      expect(result.modResults).toBe(project);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('Reminder buttons with the app closed (TR-151)', () => {
  type Prebuild = { exp: { _internal?: { autolinkedModules?: string[] } } };
  type Introspected = { ios?: { infoPlist?: Record<string, unknown> } };
  const { getPrebuildConfigAsync } = require('@expo/prebuild-config') as { getPrebuildConfigAsync: (projectRoot: string, options: Record<string, unknown>) => Promise<Prebuild> };
  const { compileModsAsync } = require('expo/config-plugins') as { compileModsAsync: (config: object, options: Record<string, unknown>) => Promise<Introspected> };

  it('links expo-task-manager on Android only, so the iOS Info.plist gains no background mode', async () => {
    // Prebuild applies expo-task-manager's plugin to every platform that links it, and the plugin adds the "fetch"
    // background mode to the iOS Info.plist. package.json (expo.autolinking.ios.exclude) keeps it, and the app loader
    // only it uses, off iOS: iOS needs no task, and its binary stays as App Review saw it. This is the Info.plist
    // `expo prebuild --platform ios` writes (EAS runs prebuild per platform), worked out without writing any file.
    const iosPrebuild = await getPrebuildConfigAsync(root, { platforms: ['ios'], bundleIdentifier: ios.bundleIdentifier });
    expect(iosPrebuild.exp._internal?.autolinkedModules).not.toContain('expo-task-manager');
    expect(iosPrebuild.exp._internal?.autolinkedModules).not.toContain('unimodules-app-loader');
    const plist = (await compileModsAsync(iosPrebuild.exp, { projectRoot: root, platforms: ['ios'], introspect: true, assertMissingModProviders: false })).ios?.infoPlist;
    expect(plist?.CFBundleLocalizations).toEqual(['en', 'es']); // the iOS steps did run
    expect(plist?.UIBackgroundModes).toBeUndefined();
    const androidPrebuild = await getPrebuildConfigAsync(root, { platforms: ['android'], packageName: appJson.expo.android.package });
    expect(androidPrebuild.exp._internal?.autolinkedModules).toContain('expo-task-manager');
  });
  it('defines the task, and starts the reminders service, before Expo Router starts: the entry point imports them first', () => {
    // A Done tapped with the app closed starts the JavaScript with no screen, and TaskManager drops a task it cannot find.
    // On iOS the service listens for taps from the moment it loads; Expo Router would load it only to build its routes.
    expect((JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { main?: string }).main).toBe('index.ts');
    const imports = [...readFileSync(join(root, 'index.ts'), 'utf8').matchAll(/^import '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports).toEqual(['./src/reminders/backgroundTask', './src/reminders/service', 'expo-router/entry']);
  });
});

describe('Colours in app.json', () => {
  it('are the dark theme tokens: the launch grounds are its ground and the notification tint its accent', () => {
    // JSON cannot import src/ui/tokens.ts and the colour lint (TR-149) only reads code, so this keeps them in step.
    expect(appJson.expo.android.adaptiveIcon.backgroundColor).toBe(dark.bg);
    expect(pluginProps('expo-splash-screen')?.backgroundColor).toBe(dark.bg);
    expect(pluginProps('expo-notifications')?.color).toBe(dark.accent);
  });
});

describe('EAS', () => {
  const build = easJson.build as Record<string, Record<string, unknown> & { ios?: Record<string, unknown> }>;
  const submit = easJson.submit.production as Record<string, Record<string, unknown>>;

  it('builds the store binary on the SDK 57 iOS image', () => {
    expect(build.production.ios?.image).toBe('sdk-57');
    expect(build.production.distribution ?? 'store').toBe('store');
  });
  it('submits to App Store Connect under the MORDOBO TECHNOLOGIES LLC team', () => {
    expect(submit.ios).toEqual({ bundleIdentifier: 'app.traceroutine', appleTeamId: 'CTC5PRH3D3', appName: 'TraceRoutine' });
  });
  it('keeps the Google Play submit profile as it was', () => {
    expect(submit.android).toEqual({ serviceAccountKeyPath: '/Users/angelorivas/.config/eas-keys/mordobo-play-eas-submit.json', track: 'internal' });
  });
});

describe('The QA build (TR-161)', () => {
  // A store build brings in at most 5 active activities from a backup; docs/performance.md loads 7 and 10 on a QA
  // build, where EXPO_PUBLIC_QA_BUILD=1 (written into the bundle as it is built) keeps them all. It must never ship.
  type Profile = { extends?: string; env?: Record<string, string>; distribution?: string; developmentClient?: boolean; android?: Record<string, unknown>; ios?: Record<string, unknown> };
  const build = easJson.build as Record<string, Profile>;
  /** The variables a profile builds with: those of the profile it extends, then its own, as EAS merges them. */
  const envOf = (name: string, seen: string[] = []): Record<string, string> => {
    const profile = build[name];
    if (!profile || seen.includes(name)) return {};
    return { ...(profile.extends ? envOf(profile.extends, [...seen, name]) : {}), ...profile.env };
  };

  it('has its own EAS profile: a release build, installed from a link, that sets EXPO_PUBLIC_QA_BUILD=1', () => {
    expect(build.qa).toMatchObject({ distribution: 'internal', android: { buildType: 'apk' }, ios: { image: 'sdk-57' } });
    expect(build.qa.developmentClient ?? false).toBe(false);
    expect(envOf('qa').EXPO_PUBLIC_QA_BUILD).toBe('1');
  });
  it('is never the store build: neither production nor a build profile a submit profile sends sets it, also through extends', () => {
    // `eas build --auto-submit` sends a build with the submit profile of the same name.
    expect(build.production).toBeDefined();
    for (const name of new Set(['production', ...Object.keys(easJson.submit)])) expect(envOf(name), name).not.toHaveProperty('EXPO_PUBLIC_QA_BUILD');
  });
  it('is read in one place, src/qa.ts, in the form Expo writes into the bundle', () => {
    const code = ['app', 'src', 'plugins', 'scripts'].flatMap((dir) =>
      (readdirSync(join(root, dir), { recursive: true }) as string[])
        .map((rel) => join(dir, rel))
        .filter((file) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(file) && !/\.test\.tsx?$/.test(file)),
    );
    const readers = [...code, 'index.ts', 'app.config.js'].filter((file) => readFileSync(join(root, file), 'utf8').includes('EXPO_PUBLIC_QA_BUILD'));
    expect(readers).toEqual([join('src', 'qa.ts')]);
    // Expo replaces `process.env.EXPO_PUBLIC_…` written out in full, and nothing else, with the value of the build.
    expect(readFileSync(join(root, 'src/qa.ts'), 'utf8')).toContain("export const QA_BUILD = process.env.EXPO_PUBLIC_QA_BUILD === '1';");
  });
  it('is on only in a build that sets EXPO_PUBLIC_QA_BUILD to 1', async () => {
    try {
      for (const [value, on] of [['1', true], [undefined, false], ['0', false], ['true', false], ['', false]] as const) {
        vi.stubEnv('EXPO_PUBLIC_QA_BUILD', value);
        vi.resetModules();
        expect((await import('../qa')).QA_BUILD, String(value)).toBe(on);
      }
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});
