/**
 * Store configuration for the iOS launch, decided on 2026-10-19: iPhone only, no export-compliance
 * prompt, Spanish and English listed on the App Store, EAS builds on the SDK 57 image and an
 * EAS Submit profile for App Store Connect. Android's live configuration must not move.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import appJson from '../../app.json';
import easJson from '../../eas.json';
import { PRIVACY_POLICY_URL } from '../about/links';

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
  it("keeps the app awake when iOS starts it in the background for a button: the app's own module, linked on iOS only", async () => {
    // With the app closed iOS starts it in the background for Done or Minimum and suspends it once the tap is
    // answered, which expo-notifications does before any JavaScript has loaded: on the iOS 26.5 simulator the app was
    // suspended 1.1 s after the tap and the day was logged only when the app was next opened (2026-12-02).
    // modules/launch-hold holds a background task over that start. Expo's autolinking takes it from the app's
    // `modules/` folder, for iOS alone; it has no JavaScript side, and the test above shows it adds no background mode.
    const iosPrebuild = await getPrebuildConfigAsync(root, { platforms: ['ios'], bundleIdentifier: ios.bundleIdentifier });
    expect(iosPrebuild.exp._internal?.autolinkedModules).toContain('launch-hold');
    const androidPrebuild = await getPrebuildConfigAsync(root, { platforms: ['android'], packageName: appJson.expo.android.package });
    expect(androidPrebuild.exp._internal?.autolinkedModules).not.toContain('launch-hold');
    const module = join(root, 'modules/launch-hold');
    expect(JSON.parse(readFileSync(join(module, 'expo-module.config.json'), 'utf8'))).toEqual({ platforms: ['apple'], apple: { appDelegateSubscribers: ['LaunchHoldAppDelegateSubscriber'] } });
    // The pod is named as the Swift module Expo's provider imports, and builds every Swift file beside it.
    expect(readdirSync(join(module, 'ios')).sort()).toEqual(['LaunchHold.podspec', 'LaunchHoldAppDelegateSubscriber.swift']);
    const podspec = readFileSync(join(module, 'ios/LaunchHold.podspec'), 'utf8');
    expect(podspec).toMatch(/s\.name\s+= 'LaunchHold'/);
    expect(podspec).toMatch(/s\.dependency 'ExpoModulesCore'/);
    const swift = readFileSync(join(module, 'ios/LaunchHoldAppDelegateSubscriber.swift'), 'utf8');
    expect(swift).toMatch(/public class LaunchHoldAppDelegateSubscriber: ExpoAppDelegateSubscriber \{/);
    // Only a start in the background is held: a launch from the home screen begins no task.
    expect(swift).toMatch(/didFinishLaunchingWithOptions[^{]+\{\s*guard application\.applicationState == \.background else \{\s*return true\s*\}\s*task = application\.beginBackgroundTask\(/);
    expect(swift.match(/beginBackgroundTask\(/g)).toHaveLength(1);
    // The task is always ended, once: by the timer, or when iOS asks for the time back. One never ended gets the app killed.
    expect(swift).toMatch(/beginBackgroundTask\(withName: "[^"]+"\) \{ \[weak self\] in\s*self\?\.end\(application\)\s*\}/);
    expect(swift).toMatch(/asyncAfter\(deadline: \.now\(\) \+ Self\.seconds\) \{ \[weak self\] in\s*self\?\.end\(application\)\s*\}/);
    expect(swift).toMatch(/guard task != \.invalid else \{\s*return\s*\}\s*application\.endBackgroundTask\(task\)\s*task = \.invalid/);
    // Long enough for the JavaScript to load, log the day and plan the reminders; under the 30 s or so iOS allows.
    const seconds = Number(/static let seconds: TimeInterval = (\d+)\n/.exec(swift)?.[1]);
    expect(seconds).toBeGreaterThanOrEqual(10);
    expect(seconds).toBeLessThanOrEqual(25);
  });
  it('defines the task, and starts the reminders service, before Expo Router starts: the entry point imports them first', () => {
    // A Done tapped with the app closed starts the JavaScript with no screen, and TaskManager drops a task it cannot find.
    // On iOS the service listens for taps from the moment it loads; Expo Router would load it only to build its routes.
    expect((JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { main?: string }).main).toBe('index.ts');
    const imports = [...readFileSync(join(root, 'index.ts'), 'utf8').matchAll(/^import '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports).toEqual(['./src/reminders/backgroundTask', './src/reminders/service', 'expo-router/entry']);
  });
});

describe('Siri, the Shortcuts app and the app icon (TR-172)', () => {
  type Plugin = { (config: object): { mods?: Record<string, Record<string, unknown>> }; localesMap: (keys: string[]) => Record<string, Record<string, string>>; TABLES: Record<string, string[]> };
  type Prebuild = { exp: { _internal?: { autolinkedModules?: string[] } } };
  const withAppIntents = require('../../plugins/withAppIntents.js') as Plugin;
  const { getPrebuildConfigAsync } = require('@expo/prebuild-config') as { getPrebuildConfigAsync: (projectRoot: string, options: Record<string, unknown>) => Promise<Prebuild> };
  const module = join(root, 'modules/shortcuts');
  const intents = readFileSync(join(module, 'app/TraceRoutineIntents.swift'), 'utf8');
  /** The Swift without its comments: what is quoted there is no text of the app. */
  const code = intents.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  /** A Swift text as a .strings file names it: its parameters by name. */
  const key = (text: string) => `"${text.replace(/\\\(\\\.\$(\w+)\)/g, '${$1}').replace(/\\\(\.(\w+)\)/g, '${$1}')}"`;

  it("links the app's own module on both platforms, its names as the native sides look them up", async () => {
    for (const platform of ['ios', 'android'] as const) {
      const { exp } = await getPrebuildConfigAsync(root, { platforms: [platform], bundleIdentifier: ios.bundleIdentifier, packageName: appJson.expo.android.package });
      expect(exp._internal?.autolinkedModules, platform).toContain('shortcuts');
    }
    expect(JSON.parse(readFileSync(join(module, 'expo-module.config.json'), 'utf8'))).toEqual({
      platforms: ['apple', 'android'],
      apple: { modules: ['ShortcutsModule'] },
      android: { modules: ['app.traceroutine.shortcuts.ShortcutsModule'] },
    });
    const swift = readFileSync(join(module, 'ios/ShortcutsModule.swift'), 'utf8');
    const kotlin = readFileSync(join(module, 'android/src/main/java/app/traceroutine/shortcuts/ShortcutsModule.kt'), 'utf8');
    const js = readFileSync(join(root, 'src/shortcuts/native.ts'), 'utf8');
    for (const source of [swift, kotlin]) {
      expect(source).toContain('Name("TraceShortcuts")');
      for (const name of ['marks', 'drop', 'clear']) expect(source).toContain(`Function("${name}")`);
    }
    expect(js).toContain("requireOptionalNativeModule<ShortcutsNative>('TraceShortcuts')");
    expect(swift).toContain('Function("write")');
    expect(kotlin).toContain('Function("publish")');
    // The pod asks the app's own target, by name, to tell Siri the activities' names changed.
    expect(swift).toContain('NSClassFromString("TraceRoutineSiriNames")');
    expect(intents).toContain('@objc(TraceRoutineSiriNames)');
    // Expo's own generated file imports the pod as internal, and Swift refuses to build two imports that differ.
    expect(intents).toMatch(/^internal import TraceShortcuts$/m);
  });
  it("puts the intents in the app's own target, where iOS looks for them, on iOS only", () => {
    expect(appJson.expo.plugins).toContain('./plugins/withAppIntents');
    const out = withAppIntents({ name: 'TraceRoutine', slug: 'traceroutine' });
    expect(Object.keys(out.mods ?? {})).toEqual(['ios']);
    expect(Object.keys(out.mods?.ios ?? {})).toEqual(['xcodeproj']); // no Info.plist key, entitlement or background mode
    // The pod builds `ios` alone, so the intents are never in it too.
    expect(readdirSync(join(module, 'ios')).sort()).toEqual(['ShortcutFiles.swift', 'ShortcutsModule.swift', 'TodaySheet.swift', 'TraceShortcuts.podspec']);
  });
  it('has every text of the intents in both languages, and every phrase naming the app', () => {
    const phrases = [...code.matchAll(/phrases: \[([\s\S]*?)\]/g)].flatMap((m) => [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((q) => q[1]));
    const texts = [...code.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).filter((text) => !phrases.includes(text) && !['checkmark.circle', 'list.bullet', '\\(name)'].includes(text));
    const tables = Object.fromEntries(Object.entries(withAppIntents.TABLES).map(([file, keys]) => [file, withAppIntents.localesMap(keys)]));
    for (const lang of ['en', 'es']) {
      expect(Object.keys(tables['AppShortcuts.strings'][lang]).sort(), lang).toEqual([...new Set(phrases.map(key))].sort());
      expect(Object.keys(tables['Localizable.strings'][lang]).sort(), lang).toEqual([...new Set(texts.map(key))].sort());
    }
    for (const phrase of Object.values(tables['AppShortcuts.strings'].es)) expect(phrase).toContain('${applicationName}');
    expect(tables['AppShortcuts.strings'].es['"Mark ${activity} in ${applicationName}"']).toBe('Marca ${activity} en ${applicationName}');
    for (const [english, spanish] of Object.entries(tables['AppShortcuts.strings'].es)) expect(spanish.includes('${activity}'), english).toBe(english.includes('${activity}'));
  });
  it('lets no other app and no link log a day on Android: only the icon’s own shortcuts reach the activity that takes it', () => {
    // A link reaches MainActivity, which is exported, and no code gives one a way to mark: the app's links only open screens.
    const manifest = readFileSync(join(module, 'android/src/main/AndroidManifest.xml'), 'utf8');
    expect(manifest).toMatch(/android:name="\.MarkActivity"\s+android:exported="false"/);
    expect(manifest).not.toMatch(/<intent-filter|<uses-permission|<receiver|<provider|<service/);
    const marking = readdirSync(join(module, 'android/src/main/java/app/traceroutine/shortcuts')).filter((file) => readFileSync(join(module, 'android/src/main/java/app/traceroutine/shortcuts', file), 'utf8').includes('Marks.add('));
    expect(marking).toEqual(['MarkActivity.kt']);
  });
  it('draws the icon’s shortcuts in the app’s colours: the app icon’s ground and the accent', async () => {
    const { dark } = await import('../ui/tokens');
    const xml = readFileSync(join(module, 'android/src/main/res/values/shortcut_colors.xml'), 'utf8');
    expect(Object.fromEntries([...xml.matchAll(/<color name="(\w+)">(#[0-9a-f]{6})</g)].map(([, name, hex]) => [name, hex]))).toEqual({
      shortcut_ground: appJson.expo.android.adaptiveIcon.backgroundColor,
      shortcut_accent: dark.accent,
    });
  });
});

describe('Android permissions (TR-162)', () => {
  type Manifest = { manifest: { $?: Record<string, string>; 'uses-permission'?: { $: Record<string, string> }[] } };
  type AndroidPrebuild = { exp: { _internal?: { autolinkedModules?: string[] }; android?: { permissions?: string[] } } };
  const { getPrebuildConfigAsync } = require('@expo/prebuild-config') as { getPrebuildConfigAsync: (projectRoot: string, options: Record<string, unknown>) => Promise<AndroidPrebuild> };
  const { BaseMods, compileModsAsync } = require('expo/config-plugins') as {
    BaseMods: { getAndroidModFileProviders: () => { manifest: { read: (path: string, config: object) => Promise<Manifest> } } };
    compileModsAsync: (config: object, options: Record<string, unknown>) => Promise<{ _internal?: { modResults?: { android?: { manifest?: Manifest } } } }>;
  };
  const TEMPLATE = "Expo's template";
  /**
   * Google's ads SDK (play-services-ads and the libraries it brings, from Maven, TR-165) declares the advertising ID
   * permissions in its own AAR manifests, which Gradle merges into the app's and which no node_modules manifest shows.
   */
  const ADS_MAVEN = 'play-services-ads (Maven)';
  /**
   * Google Play's billing library (com.android.billingclient:billing, from Maven), which RevenueCat's SDK brings
   * (TR-96): it declares Play's billing permission in its own AAR manifest, as the merged manifest of a release build
   * showed on 2026-12-20. Every Android build since carries it, with a store key or without one.
   */
  const BILLING_MAVEN = 'Google Play Billing (Maven)';
  /** Declared by a library Gradle fetches, which no manifest in node_modules shows. */
  const fromMaven = (by: string[]) => by.some((who) => who.endsWith('(Maven)'));
  /**
   * Every permission the Android build can declare: who declares it (Expo's template, which prebuild starts the
   * manifest from, or a shipped module's own manifest, "(debug)" for one only a development build merges), and what in
   * the app needs it. Build 1.0.0 declared every one. One nothing in the app uses is blocked: app.json's
   * android.blockedPermissions takes it out of the final manifest, whoever declares it.
   */
  const PERMISSIONS: Record<string, { by: string[]; needs?: string; unused?: string }> = {
    'android.permission.POST_NOTIFICATIONS': { by: ['expo-notifications'], needs: 'the reminders: Android 13 and later ask for it before the first one' },
    'android.permission.RECEIVE_BOOT_COMPLETED': { by: ['expo-notifications'], needs: "the reminders after a restart: expo-notifications plans them again, and the reminder task's receiver (expo-task-manager) listens for it too" },
    'android.permission.VIBRATE': { by: [TEMPLATE, 'expo-haptics'], needs: 'the light tap of done and the minimum (expo-haptics, TR-40)' },
    'android.permission.INTERNET': { by: [TEMPLATE, '@sentry/react-native', 'expo-file-system', 'react-native-google-mobile-ads'], needs: 'the banner (TR-165), a development build loading its JavaScript, and PostHog and Sentry once a build carries their keys (TR-104)' },
    'android.permission.ACCESS_NETWORK_STATE': { by: ['@sentry/react-native', 'react-native-google-mobile-ads'], needs: 'the ads SDK, which asks for a banner only with a connection, and Sentry, which waits for one to send a crash report' },
    'android.permission.WAKE_LOCK': { by: ['react-native-google-mobile-ads'], needs: "the ads SDK (TR-165), which declares it for its own work in the background; it was on 1.0.0's Play page already (\"prevent device from sleeping\")" },
    'android.permission.READ_EXTERNAL_STORAGE': { by: [TEMPLATE, 'expo-file-system'], unused: "a backup or a CSV is written in the app's cache and handed to the share sheet, and an import reads the copy the file picker leaves in the cache" },
    'android.permission.WRITE_EXTERNAL_STORAGE': { by: [TEMPLATE, 'expo-file-system'], unused: 'the same: nothing is written outside the app' },
    'android.permission.SYSTEM_ALERT_WINDOW': { by: [TEMPLATE, 'react-native (debug)'], unused: "nothing draws over other apps; in a development build only React Native's performance monitor would" },
    // Owner decision 2026-12-13 (TR-165): every ad is non-personalised, so the advertising ID and Android's Privacy
    // Sandbox APIs are not used, and Play Console's "Advertising ID" stays "No" (store/google-play/GOOGLE-PLAY-CONSOLE.md).
    'com.google.android.gms.permission.AD_ID': { by: [ADS_MAVEN], unused: 'every ad is non-personalised (src/ads/policy.ts): no advertising ID is read' },
    'android.permission.ACCESS_ADSERVICES_AD_ID': { by: [ADS_MAVEN], unused: "the same, through Android's Privacy Sandbox" },
    'android.permission.ACCESS_ADSERVICES_ATTRIBUTION': { by: [ADS_MAVEN], unused: 'no ad attribution: the app measures no installs or conversions' },
    'android.permission.ACCESS_ADSERVICES_TOPICS': { by: [ADS_MAVEN], unused: 'no interest-based ads (Topics): every ad is non-personalised' },
    // Not a permission the phone ever asks its user for: Google Play requires it of an app that sells through it.
    'com.android.vending.BILLING': { by: [BILLING_MAVEN], needs: 'the purchase of TraceRoutine Pro through Google Play (TR-96, src/purchases/): buying, restoring and asking what the account owns' },
  };
  const BLOCKED = Object.keys(PERMISSIONS).filter((p) => PERMISSIONS[p].unused).sort();
  const RECORD = 'store/google-play/GOOGLE-PLAY-CONSOLE.md §2 says what the build declares: update it with this table';

  let prebuild: Promise<AndroidPrebuild> | undefined;
  /** The config `expo prebuild --platform android` works from, read once. */
  const androidPrebuild = () => (prebuild ??= getPrebuildConfigAsync(root, { platforms: ['android'], packageName: appJson.expo.android.package }));
  /** The `uses-permission` names a manifest declares. */
  const usesPermissions = (xml: string) => [...xml.matchAll(/<uses-permission\b[^>]*\bandroid:name="([^"]+)"/g)].map((m) => m[1]);
  const packageDir = (name: string) => {
    // The app's own modules (TR-172, TR-91) are linked from `modules/`, not from node_modules.
    if (existsSync(join(root, 'modules', name, 'expo-module.config.json'))) return join(root, 'modules', name);
    try {
      return dirname(require.resolve(`${name}/package.json`));
    } catch {
      return join(root, 'node_modules', name); // a package whose exports leave out package.json
    }
  };
  /** The manifest of each module an Android build ships: Expo's, as autolinked for Android, the app's own in `modules/`, the libraries in dependencies, and React Native's own. */
  async function moduleManifests(): Promise<{ by: string; xml: string }[]> {
    const deps = Object.keys((JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }).dependencies);
    const names = [...new Set([...((await androidPrebuild()).exp._internal?.autolinkedModules ?? []), ...deps])].sort();
    return names.flatMap((name) => {
      const src = name === 'react-native' ? join(packageDir(name), 'ReactAndroid', 'src') : join(packageDir(name), 'android', 'src');
      return (['main', 'debug'] as const)
        .map((variant) => ({ by: variant === 'main' ? name : `${name} (debug)`, file: join(src, variant, 'AndroidManifest.xml') }))
        .filter(({ file }) => existsSync(file))
        .map(({ by, file }) => ({ by, xml: readFileSync(file, 'utf8') }));
    });
  }
  /** Each permission declared, with who declares it. */
  async function declared(): Promise<Record<string, string[]>> {
    // Read where there is no Android project, so the provider gives the template prebuild writes the manifest from.
    const template = await BaseMods.getAndroidModFileProviders().manifest.read(join(root, '.no-android-project', 'AndroidManifest.xml'), { android: { package: appJson.expo.android.package }, modRequest: { introspect: true } });
    const out: Record<string, string[]> = {};
    const add = (permission: string, by: string) => (out[permission] = [...new Set([...(out[permission] ?? []), by])].sort());
    for (const entry of template.manifest['uses-permission'] ?? []) add(entry.$['android:name'], TEMPLATE);
    for (const { by, xml } of await moduleManifests()) for (const permission of usesPermissions(xml)) add(permission, by);
    return out;
  }

  it('blocks storage, drawing over other apps and the advertising ID, which nothing in the app uses, and nothing else', () => {
    // Build 1.0.0's Google Play page listed the first three: "read the contents of your USB storage", "modify or delete
    // the contents of your USB storage" and "draw over other apps" (store/google-play/LISTING.md). The advertising ID
    // ones came with the ads SDK (TR-165, owner decision 2026-12-13: non-personalised ads only).
    expect(appJson.expo.android.blockedPermissions).toEqual([
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'com.google.android.gms.permission.AD_ID',
      'android.permission.ACCESS_ADSERVICES_AD_ID',
      'android.permission.ACCESS_ADSERVICES_ATTRIBUTION',
      'android.permission.ACCESS_ADSERVICES_TOPICS',
    ]);
    expect([...appJson.expo.android.blockedPermissions].sort()).toEqual(BLOCKED);
    for (const [permission, { needs, unused }] of Object.entries(PERMISSIONS)) expect(!!needs !== !!unused, `${permission}: what needs it, or why nothing does`).toBe(true);
  });

  it("knows every permission Expo's template or a shipped module declares, and who declares it", async () => {
    // The Maven libraries of the ads SDK and of the purchase SDK are not in node_modules: what the first declare is
    // checked blocked, below and above, and what the second declares is checked to still come with it, below.
    const table = Object.fromEntries(Object.entries(PERMISSIONS).filter(([, { by }]) => !fromMaven(by)).map(([permission, { by }]) => [permission, [...by].sort()]));
    expect(await declared(), `a module declares a new permission, or no longer one: say what needs it or block it. ${RECORD}`).toEqual(table);
    // The app's own modules are read too: the icon's shortcuts (TR-172) and the home-screen widget (TR-91), whose
    // receivers and midnight alarm need no permission.
    expect((await moduleManifests()).map((m) => m.by)).toEqual(expect.arrayContaining(['shortcuts', 'widget']));
  });

  it("carries Google Play's billing permission through the purchase SDK, and never blocks it (TR-96)", () => {
    // RevenueCat's Android library brings Google's billing library, whose manifest declares the permission: with
    // react-native-purchases in the dependencies the build has it, and the Play record says so.
    const deps = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }).dependencies;
    expect(deps['react-native-purchases']).toBe('11.1.1');
    expect(readFileSync(join(packageDir('react-native-purchases'), 'android', 'build.gradle'), 'utf8')).toMatch(/implementation 'com\.revenuecat\.purchases:purchases-hybrid-common:[\d.]+'/);
    // Its own manifest declares nothing: the permission comes from Maven alone.
    expect(usesPermissions(readFileSync(join(packageDir('react-native-purchases'), 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8'))).toEqual([]);
    expect(BLOCKED).not.toContain('com.android.vending.BILLING');
    expect(appJson.expo.android.blockedPermissions).not.toContain('com.android.vending.BILLING');
    const record = readFileSync(join(root, 'store', 'google-play', 'GOOGLE-PLAY-CONSOLE.md'), 'utf8');
    expect(record, RECORD).toContain('`com.android.vending.BILLING`');
  });

  it('never blocks one the reminders, their task after a restart, the haptics, the network or the banner need', async () => {
    const manifests = await moduleManifests();
    for (const name of ['expo-notifications', 'expo-task-manager', 'expo-haptics', '@sentry/react-native', 'react-native-google-mobile-ads']) {
      const theirs = manifests.filter((m) => m.by === name).flatMap((m) => usesPermissions(m.xml));
      expect(theirs.filter((p) => BLOCKED.includes(p)), name).toEqual([]);
    }
    // A receiver that listens for the phone's restart needs RECEIVE_BOOT_COMPLETED, which expo-notifications declares:
    // its own (the reminders planned again) and the reminder task's (expo-task-manager, TR-151).
    expect(manifests.filter((m) => m.xml.includes('android.intent.action.BOOT_COMPLETED')).map((m) => m.by)).toEqual(['expo-notifications', 'expo-task-manager']);
    expect(BLOCKED).not.toContain('android.permission.RECEIVE_BOOT_COMPLETED');
  });

  it("needs no storage permission for a backup: it stays in the app's own storage", () => {
    // The only code that touches a file (TR-65, TR-66): a backup or a CSV is written in the app's cache and handed to
    // the share sheet, and an import reads the copy the system's file picker leaves in the cache.
    const code = ['app', 'src'].flatMap((dir) =>
      (readdirSync(join(root, dir), { recursive: true }) as string[]).map((rel) => join(dir, rel)).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file)),
    );
    expect(code.filter((file) => /from 'expo-(?:file-system|document-picker|sharing)'/.test(readFileSync(join(root, file), 'utf8')))).toEqual([join('src', 'data', 'files.ts')]);
    const files = readFileSync(join(root, 'src/data/files.ts'), 'utf8');
    expect(files.match(/\bPaths\.\w+/g)).toEqual(['Paths.cache']);
    expect(files).toContain('copyToCacheDirectory: true');
  });

  it('marks them removed in the manifest prebuild writes, whoever declares them, and keeps the rest of the template', async () => {
    const { exp } = await androidPrebuild();
    // expo-file-system's plugin asks for both storage permissions too; the blocked list takes them out of its request.
    expect((exp.android?.permissions ?? []).filter((p) => BLOCKED.includes(p))).toEqual([]);
    const manifest = (await compileModsAsync(exp, { projectRoot: root, platforms: ['android'], introspect: true, assertMissingModProviders: false }))._internal?.modResults?.android?.manifest;
    const entries = manifest?.manifest['uses-permission'] ?? [];
    expect(entries.filter((e) => e.$['tools:node'] === 'remove').map((e) => e.$['android:name']).sort()).toEqual(BLOCKED);
    expect(entries.filter((e) => !e.$['tools:node']).map((e) => e.$['android:name']).sort()).toEqual(['android.permission.INTERNET', 'android.permission.VIBRATE']);
    expect(manifest?.manifest.$?.['xmlns:tools']).toBe('http://schemas.android.com/tools');
  });
});

describe('The health link (TR-101)', () => {
  // EXPO_PUBLIC_HEALTH=1 brings in HealthKit and Health Connect. App Store Connect and Google Play ask for a declaration
  // the day a store build carries them, so without the flag a build must carry nothing: no entitlement, no purpose
  // string, no permission, no library. Both states are read from what prebuild and autolinking make of them.
  type Exp = { plugins?: (string | [string, unknown])[]; ios?: { entitlements?: Record<string, unknown>; infoPlist?: Record<string, string> }; android?: { permissions?: string[] }; _internal?: { autolinkedModules?: string[] } };
  type Introspected = { _internal?: { modResults?: { android?: { manifest?: unknown; gradleProperties?: { key?: string; value?: string }[] } } } };
  const { getPrebuildConfigAsync } = require('@expo/prebuild-config') as { getPrebuildConfigAsync: (projectRoot: string, options: Record<string, unknown>) => Promise<{ exp: Exp }> };
  const { compileModsAsync } = require('expo/config-plugins') as { compileModsAsync: (config: object, options: Record<string, unknown>) => Promise<Introspected> };
  const health = require('../../plugins/withHealth.js') as { PERMISSIONS: string[]; POLICY: string; mainActivity: (src: string) => string };
  const LIBRARIES = ['@kingstinct/react-native-healthkit', '@react-native-healthkit/core', 'react-native-health-connect', 'react-native-nitro-modules'];
  const READS = ['android.permission.health.READ_EXERCISE', 'android.permission.health.READ_SLEEP', 'android.permission.health.READ_STEPS'];

  async function build(flag: '1' | undefined) {
    vi.stubEnv('EXPO_PUBLIC_HEALTH', flag);
    try {
      const { exp: iosExp } = await getPrebuildConfigAsync(root, { platforms: ['ios'], bundleIdentifier: ios.bundleIdentifier });
      const { exp } = await getPrebuildConfigAsync(root, { platforms: ['android'], packageName: appJson.expo.android.package });
      const android = (await compileModsAsync(exp, { projectRoot: root, platforms: ['android'], introspect: true, assertMissingModProviders: false }))._internal?.modResults?.android;
      return { ios: iosExp, android: exp, manifest: JSON.stringify(android?.manifest), minSdk: android?.gradleProperties?.find((p) => p.key === 'android.minSdkVersion')?.value };
    } finally {
      vi.unstubAllEnvs();
    }
  }
  /** The native libraries autolinking hands each platform's build, as Gradle and CocoaPods ask it for them. */
  function linked(platform: 'ios' | 'android', flag: string): { name: string; root: string }[] {
    const cli = join(root, 'node_modules/expo-modules-autolinking/bin/expo-modules-autolinking.js');
    const out = execFileSync(process.execPath, [cli, 'react-native-config', '--platform', platform, '--json'], { cwd: root, env: { ...process.env, EXPO_PUBLIC_HEALTH: flag }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return Object.entries((JSON.parse(out) as { dependencies: Record<string, { root: string }> }).dependencies).map(([name, d]) => ({ name, root: d.root }));
  }
  const healthOnes = (found: { root: string }[]) => LIBRARIES.filter((name) => found.some((d) => d.root.endsWith(join('node_modules', name))));

  it('is in no EAS profile, and the flag is read only where it turns something on', () => {
    for (const [name, profile] of Object.entries(easJson.build as Record<string, { env?: Record<string, string> }>)) expect(profile.env ?? {}, name).not.toHaveProperty('EXPO_PUBLIC_HEALTH');
    const code = ['app', 'src', 'plugins', 'scripts'].flatMap((dir) => (readdirSync(join(root, dir), { recursive: true }) as string[]).map((rel) => join(dir, rel)).filter((file) => /\.(tsx?|m?js)$/.test(file) && !/\.test\.tsx?$/.test(file)));
    const readers = [...code, 'index.ts', 'app.config.js', 'metro.config.js', 'react-native.config.js'].filter((file) => readFileSync(join(root, file), 'utf8').includes('process.env.EXPO_PUBLIC_HEALTH'));
    expect(readers).toEqual([join('src', 'health', 'flag.ts'), join('src', 'health', 'native.android.ts'), join('src', 'health', 'native.ios.ts'), 'app.config.js', 'react-native.config.js']);
    // Only those two load the libraries, behind the flag written out in full, so a bundle without it drops them.
    for (const [file, library] of [['native.ios.ts', LIBRARIES[0]], ['native.android.ts', LIBRARIES[2]]]) expect(readFileSync(join(root, 'src/health', file), 'utf8')).toMatch(new RegExp(`process\\.env\\.EXPO_PUBLIC_HEALTH === '1' \\? \\(await import\\('\\./\\w+'\\)\\)\\.\\w+\\(await import\\('${library}'\\)\\) : null;`));
    for (const file of code.filter((f) => !/native\.(ios|android)\.ts$/.test(f))) expect(readFileSync(join(root, file), 'utf8'), file).not.toMatch(/^import (?!type\b)[^;]*(?:healthkit|health-connect)'/m);
  });

  it('adds nothing to a build made without the flag, as every store build is', async () => {
    const off = await build(undefined);
    expect(off.ios.ios?.entitlements ?? {}).not.toHaveProperty('com.apple.developer.healthkit');
    expect(Object.keys(off.ios.ios?.infoPlist ?? {}).filter((k) => /Health/.test(k))).toEqual([]);
    expect(JSON.stringify([off.ios.plugins, off.android.plugins])).not.toMatch(/health/i);
    expect(off.manifest).toContain('android.permission.INTERNET');
    expect(off.manifest).not.toMatch(/health/i);
    expect(off.minSdk).toBeUndefined();
    for (const platform of ['ios', 'android'] as const) {
      expect(healthOnes(linked(platform, '')), platform).toEqual([]);
      expect((platform === 'ios' ? off.ios : off.android)._internal?.autolinkedModules?.filter((m) => /health|nitro/.test(m)), platform).toEqual([]);
    }
  }, 60_000);

  it('adds, with the flag, what reading three kinds of data takes and no more: nothing written, nothing in the background', async () => {
    const on = await build('1');
    expect(Object.keys(on.ios.ios?.entitlements ?? {})).toEqual(['com.apple.developer.healthkit']);
    expect(Object.keys(on.ios.ios?.infoPlist ?? {}).filter((k) => /Health|Background/.test(k))).toEqual(['NSHealthShareUsageDescription']);
    expect([...health.PERMISSIONS].sort()).toEqual(READS);
    expect([...new Set(on.manifest?.match(/android\.permission\.health\.\w+/g))].sort()).toEqual(READS);
    // The two ways Health Connect opens the app to say why it asks: Android 13 and earlier, and 14 on.
    for (const action of ['androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE', 'android.intent.action.VIEW_PERMISSION_USAGE']) expect(on.manifest).toContain(action);
    expect(on.minSdk).toBe('26');
    expect(healthOnes(linked('ios', '1'))).toEqual([LIBRARIES[0], LIBRARIES[1], LIBRARIES[3]]);
    expect(healthOnes(linked('android', '1'))).toEqual([LIBRARIES[2]]);
  }, 60_000);

  it("says why in each of the app's languages, and leads to the app's own policy", () => {
    const locales = (appJson.expo.ios.infoPlist.CFBundleLocalizations as string[]).map((lang) => JSON.parse(readFileSync(join(root, `locales/${lang}.health.json`), 'utf8')) as { ios: Record<string, string> });
    const why = locales.map((l) => l.ios.NSHealthShareUsageDescription);
    expect(new Set(why).size).toBe(2);
    for (const text of why) {
      expect(text.length).toBeGreaterThan(60);
      expect(text).not.toContain('"'); // Expo writes it into .strings as it is
    }
    // Over the strings of every other build, so one added there is not missed here.
    for (const [i, lang] of ['en', 'es'].entries()) expect(locales[i].ios).toMatchObject((JSON.parse(readFileSync(join(root, `locales/${lang}.json`), 'utf8')) as { ios: Record<string, string> }).ios);
    expect(health.POLICY).toBe(PRIVACY_POLICY_URL);
  });

  it("hands Health Connect the activity as Android makes it, where the template's MainActivity calls super.onCreate", () => {
    const src = 'class MainActivity : ReactActivity() {\n  override fun onCreate(savedInstanceState: Bundle?) {\n    super.onCreate(null)\n  }\n}\n';
    const out = health.mainActivity(src);
    expect(out).toMatch(/super\.onCreate\(null\)\n[^\n]*\n\s+dev\.matinzd\.healthconnect\.permissions\.HealthConnectPermissionDelegate\.setPermissionDelegate\(this\)/);
    expect(out.match(/fun onNewIntent/g)).toHaveLength(1);
    expect(health.mainActivity(out)).toBe(out); // prebuild run again changes nothing
    expect(() => health.mainActivity('class MainActivity {}')).toThrow();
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
  it('submits to App Store Connect under the MORDOBO TECHNOLOGIES LLC team, to the app whose Apple ID it names', () => {
    // ascAppId is the app's Apple ID, the App Store id of https://apps.apple.com/us/app/traceroutine/id6825586710
    // (read with Apple's lookup API on 2026-11-28): with it, eas submit goes to that app and does not ask to sign in to
    // Apple to look it up. It is the appleId of store/app-store/app-store-declarations.json, which that test checks too.
    expect(submit.ios).toEqual({ bundleIdentifier: 'app.traceroutine', appleTeamId: 'CTC5PRH3D3', appName: 'TraceRoutine', ascAppId: '6825586710' });
  });
  it('keeps the Google Play submit profile as it was', () => {
    expect(submit.android).toEqual({ serviceAccountKeyPath: '/Users/angelorivas/.config/eas-keys/mordobo-play-eas-submit.json', track: 'internal' });
  });
  it('names no update channel, and the app carries no expo-updates: no build asks a server for new code', () => {
    // A profile with a "channel" and no expo-updates makes `eas build` offer to install it and set up EAS Update. A yes
    // adds the module, writes updates.url and runtimeVersion into app.json (and the plugins' resolved values with them)
    // and stops the build: it happened on 2026-12-21 and was undone. With it the app asks Expo's servers for new code at
    // each launch, which the store records, the privacy policy and App Privacy would have to say first.
    for (const [name, profile] of Object.entries(build)) expect(profile, `the "${name}" profile of eas.json`).not.toHaveProperty('channel');
    const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    expect(dependencies).not.toHaveProperty('expo-updates');
    expect(appJson.expo).not.toHaveProperty('updates');
    expect(appJson.expo).not.toHaveProperty('runtimeVersion');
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
    const readers = [...code, 'index.ts', 'app.config.js', 'metro.config.js'].filter((file) => readFileSync(join(root, file), 'utf8').includes('EXPO_PUBLIC_QA_BUILD'));
    expect(readers).toEqual([join('src', 'qa.ts')]);
    // Expo replaces `process.env.EXPO_PUBLIC_…` written out in full, and nothing else, with the value of the build.
    expect(readFileSync(join(root, 'src/qa.ts'), 'utf8')).toContain("export const QA_BUILD = process.env.EXPO_PUBLIC_QA_BUILD === '1';");
  });
  it("is in Metro's cache key, as every EXPO_PUBLIC_ value is, so a bundle never takes a file transformed for another build", () => {
    // Expo's Babel preset writes each EXPO_PUBLIC_ value into a release bundle as Metro transforms the file that reads
    // it, and Metro's own key holds no value of the environment. `expo export` keeps that cache unless run with --clear,
    // and with CI set Expo drops the --reset-cache Gradle and Xcode pass: a bundle made without the flag right after a
    // QA one came out a QA build, and one made without analytics keys after one with them kept the keys.
    const metroConfig = require.resolve('../../metro.config.js');
    const cacheVersion = (env: Record<string, string | undefined>): string => {
      try {
        for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
        delete require.cache[metroConfig];
        return (require(metroConfig) as { cacheVersion: string }).cacheVersion;
      } finally {
        vi.unstubAllEnvs();
        delete require.cache[metroConfig];
      }
    };
    const none = { EXPO_PUBLIC_QA_BUILD: undefined, EXPO_PUBLIC_POSTHOG_KEY: undefined };
    const store = cacheVersion(none);
    expect(cacheVersion({ ...none, EXPO_PUBLIC_QA_BUILD: '1' })).not.toBe(store);
    expect(cacheVersion({ ...none, EXPO_PUBLIC_POSTHOG_KEY: 'phc_test' })).not.toBe(store);
    // The same build finds the same key, so the cache still serves it, and a variable Babel never writes in moves nothing.
    expect(cacheVersion(none)).toBe(store);
    expect(cacheVersion({ ...none, CI: '1' })).toBe(store);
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
