/**
 * The home-screen widget in the native projects (TR-91). On iOS it is a target of its own, which a build carries only
 * when it is made with IOS_WIDGET=1: a Pro feature cannot be hidden on an iPhone's widget gallery, and iOS sells no Pro
 * yet, so no store build has the flag. The widget draws the sheet the app writes (modules/widget/README.md); what the
 * two sides must agree on to find each other's files, and the sheet's fields, are compared here.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import appJson from '../../app.json';
import easJson from '../../eas.json';
import packageJson from '../../package.json';
import en from '../i18n/en.json';
import es from '../i18n/es.json';
import type { Activity } from '../engine';

vi.mock('react-native', () => ({ Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default } }));
const { dark, light } = await import('../ui/tokens');
const { widgetSheet } = await import('../widget/model');
const { resolveSystemPath } = await import('../navigation/links');

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const read = (file: string) => readFileSync(join(root, file), 'utf8');
/** Swift without its comments: what is quoted there is not code. */
const swift = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
const GROUP = 'group.app.traceroutine';

type Exp = {
  plugins?: (string | [string, unknown])[];
  ios?: { entitlements?: Record<string, unknown> };
  extra?: { eas?: { build?: { experimental?: { ios?: { appExtensions?: { bundleIdentifier: string; targetName: string; entitlements: Record<string, unknown> }[] } } } } };
  _internal?: { autolinkedModules?: string[] };
};
const { getPrebuildConfigAsync } = require('@expo/prebuild-config') as { getPrebuildConfigAsync: (projectRoot: string, options: Record<string, unknown>) => Promise<{ exp: Exp }> };

async function iosBuild(flag: '1' | undefined): Promise<Exp> {
  vi.stubEnv('IOS_WIDGET', flag);
  try {
    return (await getPrebuildConfigAsync(root, { platforms: ['ios'], bundleIdentifier: appJson.expo.ios.bundleIdentifier })).exp;
  } finally {
    vi.unstubAllEnvs();
  }
}

describe("the widget's target on iOS (TR-91)", () => {
  it('is in no build made without IOS_WIDGET=1, as every store build is: no target, no shared group', async () => {
    const off = await iosBuild(undefined);
    expect(off.ios?.entitlements ?? {}).not.toHaveProperty('com.apple.security.application-groups');
    expect(JSON.stringify(off.plugins)).not.toContain('apple-targets');
    expect(off.extra?.eas?.build?.experimental?.ios?.appExtensions ?? []).toEqual([]);
  }, 60_000);
  it('is in no EAS profile, and only app.config.js reads the flag', () => {
    for (const [name, profile] of Object.entries(easJson.build as Record<string, { env?: Record<string, string> }>)) expect(profile.env ?? {}, name).not.toHaveProperty('IOS_WIDGET');
    const code = ['app', 'src', 'plugins', 'scripts', 'targets'].flatMap((dir) => (readdirSync(join(root, dir), { recursive: true }) as string[]).map((rel) => join(dir, rel)).filter((file) => /\.(tsx?|m?js)$/.test(file) && !/\.test\.tsx?$/.test(file)));
    const readers = [...code, 'index.ts', 'app.config.js', 'metro.config.js', 'react-native.config.js'].filter((file) => read(file).includes('process.env.IOS_WIDGET'));
    expect(readers).toEqual(['app.config.js']);
  });
  it('comes with the flag: the widget as an extension of the app, both in the one group they share files in', async () => {
    const on = await iosBuild('1');
    expect(on.ios?.entitlements?.['com.apple.security.application-groups']).toEqual([GROUP]);
    expect(on.extra?.eas?.build?.experimental?.ios?.appExtensions).toEqual([
      { bundleIdentifier: `${appJson.expo.ios.bundleIdentifier}.widget`, targetName: 'TraceRoutineWidget', entitlements: { 'com.apple.security.application-groups': [GROUP] } },
    ]);
    // No Apple team in the repo: the plugin takes it from the environment.
    expect(read('app.config.js')).not.toMatch(/appleTeamId: '/);
  }, 60_000);
  it("asks for iOS 17, whose widgets take a button, and draws the ground in each theme's own before the app has left a sheet", () => {
    const target = (require('../../targets/widget/expo-target.config.js') as (config: object) => Record<string, unknown>)({ ios: { entitlements: { 'com.apple.security.application-groups': [GROUP] } } });
    expect(target).toMatchObject({ type: 'widget', name: 'TraceRoutineWidget', bundleIdentifier: '.widget', deploymentTarget: '17.0' });
    expect(target.entitlements).toEqual({ 'com.apple.security.application-groups': [GROUP] });
    expect(target.colors).toEqual({ $widgetBackground: { light: light.bg, dark: dark.bg }, $accent: dark.accent });
    expect(swift('targets/widget/Widgets.swift')).toContain('Color("$widgetBackground")');
    expect(read('targets/widget/Info.plist')).toContain('<string>com.apple.widgetkit-extension</string>');
  });
  it("leaves the plugin's own storage module out of the app: a development dependency, kept out of iOS's linking", () => {
    expect(packageJson.devDependencies).toHaveProperty('@bacons/apple-targets');
    expect(packageJson.dependencies).not.toHaveProperty('@bacons/apple-targets');
    expect(packageJson.expo.autolinking.ios.exclude).toContain('@bacons/apple-targets');
    const cli = join(root, 'node_modules/expo-modules-autolinking/bin/expo-modules-autolinking.js');
    const out = execFileSync(process.execPath, [cli, 'resolve', '--platform', 'apple', '--json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const linked = (JSON.parse(out) as { modules: { packageName: string }[] }).modules.map((m) => m.packageName);
    expect(linked).toContain('widget');
    expect(linked).not.toContain('@bacons/apple-targets');
  }, 60_000);
});

describe('the two sides of the widget on iOS (TR-91)', () => {
  const app = swift('modules/widget/ios/WidgetFiles.swift');
  const widget = swift('targets/widget/Files.swift');
  const named = (source: string, name: string) => source.match(new RegExp(`static let ${name} = "([^"]+)"`))?.[1];

  it('name the same group, folder, files and note, or neither would find what the other left', () => {
    expect(named(app, 'group')).toBe(GROUP);
    expect(named(widget, 'group')).toBe(GROUP);
    expect(read('app.config.js')).toContain(`const IOS_WIDGET_GROUP = '${GROUP}';`);
    expect(named(app, 'markNote')).toMatch(/^app\.traceroutine\./);
    expect(named(widget, 'markNote')).toBe(named(app, 'markNote'));
    for (const source of [app, widget]) for (const name of ['"Widget"', '"sheet.json"', '"marks"', '".json"']) expect(source).toContain(name);
    // The widget adds marks and the app takes them away; the app writes the sheet and the widget reads it.
    expect(widget).not.toMatch(/removeItem|sheet\.json"\)?, options/);
    expect(app).not.toMatch(/JSONEncoder\(\)\.encode\(mark\)/);
  });
  it("link the app's module on iOS under the name the JavaScript asks for, with everything it calls", async () => {
    const { exp } = await getPrebuildConfigAsync(root, { platforms: ['ios'], bundleIdentifier: appJson.expo.ios.bundleIdentifier });
    expect(exp._internal?.autolinkedModules).toContain('widget');
    expect((JSON.parse(read('modules/widget/expo-module.config.json')) as { apple: unknown }).apple).toEqual({ modules: ['WidgetModule'] });
    const module = swift('modules/widget/ios/WidgetModule.swift');
    expect(module).toContain('Name("TraceWidget")');
    expect(module).toContain('Events("onMark")');
    for (const name of ['write', 'marks', 'drop', 'clear']) expect(module).toContain(`Function("${name}")`);
    expect(read('src/widget/native.ts')).toContain("requireOptionalNativeModule<WidgetNative>('TraceWidget')");
  }, 60_000);
  it('mark a day without opening the app or its database: the check only keeps the mark, draws again and tells the app', () => {
    const intent = swift('targets/widget/MarkIntent.swift');
    expect(intent).toContain('static let isDiscoverable = false');
    expect(intent).not.toMatch(/openAppWhenRun\s*=\s*true/);
    for (const call of ['Files.add(Mark(activityId: activityId, date: date))', 'WidgetCenter.shared.reloadAllTimelines()', 'Files.tellApp()']) expect(intent).toContain(call);
    expect(swift('targets/widget/Widgets.swift')).toContain('Button(intent: MarkOnWidgetIntent(activityId: row.id, date: day.date))');
    for (const file of readdirSync(join(root, 'targets/widget')).filter((f) => f.endsWith('.swift'))) expect(swift(`targets/widget/${file}`), file).not.toMatch(/sqlite|SQLite/);
  });
  it('opens Today from a tap, or Settings, where Pro is, while the sheet says Pro is what is missing', () => {
    const widgets = read('targets/widget/Widgets.swift'); // as written: a link's two slashes are no comment
    expect(widgets).toContain('shown.sheet.access == "locked" ? "traceroutine://settings" : "traceroutine://today"');
    expect([...widgets.matchAll(/traceroutine:\/\/(\w+)/g)].map((m) => m[1]).sort()).toEqual(['settings', 'today', 'today']);
    expect(resolveSystemPath('traceroutine://today')).toBe('/');
    // Left as it came: the router opens the tab of that name.
    expect(resolveSystemPath('traceroutine://settings')).toBe('traceroutine://settings');
    expect(existsSync(join(root, 'app/(tabs)/settings.tsx'))).toBe(true);
  });
});

describe("the sheet as the iOS widget reads it (TR-91)", () => {
  const source = swift('targets/widget/Sheet.swift');
  /** A Swift struct's stored fields, and which of them may be missing. */
  const fields = (name: string) => {
    const body = source.match(new RegExp(`struct ${name}: (?:Decodable|Codable) \\{\\n([\\s\\S]*?)\\n\\}`))?.[1] ?? '';
    return [...body.matchAll(/^  (?:let|var) (\w+): ([\w\[\]: ?]+)$/gm)].map((m) => ({ name: m[1]!, optional: m[2]!.endsWith('?') }));
  };
  const names = (name: string) => fields(name).map((f) => f.name).sort();
  const activity = (id: string, color: string): Activity => ({ id, name: id, icon: 'star', color, record: 'check', start: '2026-11-01', freq: { type: 'daily' } });
  const sheet = widgetSheet({ activities: [activity('a', 'sky')], today: '2026-12-18', lang: 'en', themeMode: 'auto', access: 'open', cellStyle: 'outlined', accentMode: 'activity' }, () => null);
  const dots = widgetSheet({ activities: [activity('a', 'sky')], today: '2026-12-18', lang: 'en', themeMode: 'auto', access: 'open', cellStyle: 'dots', accentMode: 'activity' }, () => null);

  it('has every field the app writes, and no other', () => {
    expect(names('Sheet')).toEqual(Object.keys(sheet).sort());
    expect(names('Words')).toEqual(Object.keys(sheet.texts).sort());
    expect(names('Theme')).toEqual(Object.keys(sheet.themes.dark).sort());
    expect(names('Day')).toEqual(Object.keys(sheet.days[0]!).sort());
    expect(names('Row')).toEqual(Object.keys(sheet.days[0]!.rows[0]!).sort());
    expect(names('Mark')).toEqual(['activityId', 'date']);
  });
  it('reads a look whose marks are left out when a state has none', () => {
    const looks = [sheet, dots].flatMap((s) => Object.values(s.themes).flatMap((th) => Object.values(th.hues).flatMap((hue) => Object.values(hue))));
    const always = Object.keys(looks[0]!).filter((key) => looks.every((look) => key in look));
    const all = [...new Set(looks.flatMap((look) => Object.keys(look)))].sort();
    expect(all).toEqual(['b', 'f', 'h', 'k', 'l', 'r', 'w', 'x']);
    expect(names('Look')).toEqual(all);
    expect(fields('Look').filter((f) => !f.optional).map((f) => f.name).sort()).toEqual(always.sort());
  });
});

describe("the iOS widget's words in the gallery (TR-91)", () => {
  it("are the app's own, in both languages", () => {
    const texts = swift('targets/widget/Texts.swift');
    expect(texts).toContain(`static let name = ["en": ${JSON.stringify(en.widget.name)}, "es": ${JSON.stringify(es.widget.name)}]`);
    expect(texts).toContain(`static let about = ["en": ${JSON.stringify(en.widget.about)}, "es": ${JSON.stringify(es.widget.about)}]`);
    // Nothing else is written in the widget's code: every other word comes from the sheet.
    const drawn = swift('targets/widget/Widgets.swift').match(/Text\("[^"]*[A-Za-z]{3,}[^"]*"\)/g) ?? [];
    expect(drawn).toEqual([]);
  });
});
