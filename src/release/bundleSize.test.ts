/**
 * Bundle size (TR-78). The roots of phosphor-react-native and @expo-google-fonts/inter pull in
 * every icon in every weight and all 18 font files: about 6 MB of bundle and 5.5 MB of fonts per
 * platform that the app never draws. The app imports one icon file and one font weight at a time,
 * and CI fails an export over budget (scripts/bundle-budget.mjs, docs/performance.md).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BUDGET, MB, measure, overBudget } from '../../scripts/bundle-budget.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const ICONS = 'phosphor-react-native';
const INTER = '@expo-google-fonts/inter';

/** Every import, re-export, require() and import() in the code that ships (app/ and src/, tests aside). */
type Use = { file: string; spec: string; typeOnly: boolean; text: string };
const USE = /\b(?:import|export)\s+(type\s+)?([^;]*?)\s*from\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]|\b(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

function shippedUses(): Use[] {
  const uses: Use[] = [];
  for (const dir of ['app', 'src']) {
    for (const rel of readdirSync(join(root, dir), { recursive: true }) as string[]) {
      const file = join(dir, rel);
      if (!/\.(ts|tsx|js|jsx|mjs)$/.test(file) || /\.test\.tsx?$/.test(file) || file.startsWith(join('src', 'test') + sep)) continue;
      for (const m of readFileSync(join(root, file), 'utf8').matchAll(USE)) {
        uses.push({ file, spec: m[3] ?? m[4] ?? m[5], typeOnly: Boolean(m[1]), text: m[0].replace(/\s+/g, ' ') });
      }
    }
  }
  return uses;
}

const uses = shippedUses();

describe('bundle size (TR-78)', () => {
  it('takes nothing but types from the root of phosphor-react-native or @expo-google-fonts/inter', () => {
    // A value import from either root ships the whole package. Types are erased, but only an
    // `import type` is sure to be: `import { type Icon }` may survive as a bare import.
    const offending = uses.filter((u) => (u.spec === ICONS || u.spec === INTER) && !u.typeOnly).map((u) => `${u.file}: ${u.text}`);
    expect(offending, 'Import the icon from phosphor-react-native/src/icons/<Name> and the font from @expo-google-fonts/inter/<weight>').toEqual([]);
    // The scan finds what is there (so an empty list above means something).
    expect(uses.filter((u) => u.spec === ICONS && u.typeOnly).map((u) => u.file)).toEqual([join('src', 'ui', 'icons.tsx')]);
  });

  it('imports each Phosphor icon from its own file, one the installed package publishes', () => {
    const pkg = join(root, 'node_modules', ICONS);
    const exportsMap = (JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')) as { exports: Record<string, Record<string, string>> }).exports;
    // Metro resolves these paths through the package's exports map; tsconfig.json maps them to the .d.ts files.
    expect(exportsMap['./src/icons/*']?.['react-native']).toBe('./src/icons/*.tsx');
    const icons = uses.filter((u) => u.spec.startsWith(`${ICONS}/`));
    expect(icons.length).toBeGreaterThanOrEqual(45);
    for (const u of icons) {
      expect(u.spec, `${u.file}: ${u.text}`).toMatch(/^phosphor-react-native\/src\/icons\/[A-Za-z]+$/);
      expect(existsSync(join(pkg, 'src', 'icons', `${u.spec.split('/').pop()}.tsx`)), `${u.file}: ${u.spec}`).toBe(true);
      expect(existsSync(join(pkg, 'lib', 'typescript', 'icons', `${u.spec.split('/').pop()}.d.ts`)), `${u.file}: ${u.spec}`).toBe(true);
    }
  });

  it('loads Inter one weight at a time, only the 400 and 500 Nocturne sets text in', () => {
    const weights = uses.filter((u) => u.spec.startsWith(`${INTER}/`));
    expect([...new Set(weights.map((u) => u.spec.slice(INTER.length + 1)))].sort()).toEqual(['400Regular', '500Medium']);
    for (const u of weights) expect(existsSync(join(root, 'node_modules', u.spec, 'index.js')), u.spec).toBe(true);
  });
});

describe('bundle budget (scripts/bundle-budget.mjs)', () => {
  const sizes: Record<string, number> = {
    'android.hbc': 6_900_000,
    'ios.hbc': 6_700_000,
    'assets/font': 1_600_000,
    'assets/png': 50_000,
  };
  const exported = {
    fileMetadata: {
      android: { bundle: 'android.hbc', assets: [{ path: 'assets/font' }, { path: 'assets/png' }] },
      ios: { bundle: 'ios.hbc', assets: [{ path: 'assets/png' }] },
    },
  };
  const sizeOf = (path: string) => sizes[path];

  it('measures each platform: its bundle and the sum of its assets, from the export metadata', () => {
    expect(measure(exported, sizeOf)).toEqual([
      { platform: 'android', bundle: 6_900_000, assets: 1_650_000, assetCount: 2 },
      { platform: 'ios', bundle: 6_700_000, assets: 50_000, assetCount: 1 },
    ]);
  });

  it('allows 8 MB of bundle and 2 MB of assets per platform', () => {
    expect(BUDGET).toEqual({ bundle: 8 * MB, assets: 2 * MB });
    expect(overBudget(measure(exported, sizeOf))).toEqual([]);
    expect(overBudget([{ platform: 'ios', bundle: 8 * MB, assets: 2 * MB, assetCount: 1 }])).toEqual([]);
  });

  it('fails a platform over either limit, and an export without Android or iOS', () => {
    expect(overBudget([{ platform: 'android', bundle: 8 * MB + 1, assets: 2 * MB + 1, assetCount: 3 }])).toHaveLength(2);
    expect(overBudget([{ platform: 'android', bundle: 8_500_000, assets: 2_250_000, assetCount: 3 }])).toEqual([
      'android: bundle 8.50 MB is over the 8.00 MB budget',
      'android: assets 2.25 MB are over the 2.00 MB budget',
    ]);
    // A root import comes back: the whole icon set and all of Inter (the sizes before TR-78).
    expect(overBudget([{ platform: 'ios', bundle: 12_792_337, assets: 6_240_732, assetCount: 41 }])).toHaveLength(2);
    const iosOnly = { fileMetadata: { ios: exported.fileMetadata.ios } };
    expect(overBudget(measure(iosOnly, sizeOf))).toEqual(['android: not in the export (run expo export with --platform android)']);
    expect(overBudget(measure({}, sizeOf))).toHaveLength(2);
  });

  it('runs in CI after the tests, on an export of both platforms, and the doc quotes the same limits', () => {
    // In the job every pull request runs, after the tests; not in the manual EAS build job below it.
    const ci = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
    const testsAt = ci.indexOf('- run: npm test');
    const exportAt = ci.indexOf('- run: EXPO_NO_TELEMETRY=1 npx expo export --platform android --platform ios --output-dir dist');
    const budgetAt = ci.indexOf('- run: node scripts/bundle-budget.mjs dist');
    expect(testsAt).toBeGreaterThan(0);
    expect(exportAt).toBeGreaterThan(testsAt);
    expect(budgetAt).toBeGreaterThan(exportAt);
    expect(budgetAt).toBeLessThan(ci.indexOf('preview-build:'));
    const doc = readFileSync(join(root, 'docs', 'performance.md'), 'utf8');
    expect(doc).toContain(`${BUDGET.bundle / MB} MB of bundle`);
    expect(doc).toContain(`${BUDGET.assets / MB} MB of assets`);
  });
});
