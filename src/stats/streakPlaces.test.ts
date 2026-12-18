/**
 * Where a streak may show (TR-97). Streaks are optional, off by default, and shown only in the advanced stats: never on
 * Today, never in a reminder, never as a warning. This reads the sources rather than a screen, so a streak that reaches
 * a new place fails here whatever that place draws.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../i18n/en.json';
import es from '../i18n/es.json';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** Every source file of the app, the tests apart. */
function sources(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}
/** The code of a file without its comments, which may say what the app never does ("never 'streak lost'"). */
const code = (path: string) =>
  readFileSync(join(ROOT, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

/** Every string of a dictionary under its key, "settings.streaks". */
function flat(node: unknown, prefix = ''): [string, string][] {
  if (typeof node === 'string') return [[prefix, node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) => flat(value, prefix ? `${prefix}.${key}` : key));
}

describe('where a streak may show (TR-97)', () => {
  it('is counted by the engine, compared by the advanced stats, kept by the store and drawn by two screens only', () => {
    const files = [...sources('app'), ...sources('src')].filter((path) => /streak/i.test(code(path)));
    expect(files.map((path) => relative('.', path)).sort()).toEqual([
      'app/(tabs)/settings.tsx', // the switch and the grace days
      'app/advanced-stats.tsx', // the only screen that says one
      'src/engine/index.ts',
      'src/engine/streak.ts',
      'src/stats/advancedModel.ts',
      'src/store/appStore.ts', // the two settings
    ]);
  });

  it('is in no reminder, no notification and no part of Today, Month or Stats', () => {
    for (const path of [...sources('src/reminders'), 'app/(tabs)/index.tsx', 'app/(tabs)/month.tsx', 'app/(tabs)/stats.tsx', 'app/_layout.tsx', 'app/editor.tsx']) {
      expect(code(path), path).not.toMatch(/streak/i);
    }
  });

  it('is named by the advanced stats and by Settings alone, and onboarding still says the app does not measure them', () => {
    const named = /in a row|seguidas?\b|streak|racha/i;
    for (const [lang, dictionary] of [['en', en], ['es', es]] as const) {
      const keys = flat(dictionary).filter(([, words]) => named.test(words)).map(([key]) => key);
      expect(keys.sort(), lang).toEqual([
        'advanced.streak',
        'advanced.streakOne',
        'advanced.streakWeeks',
        'advanced.streakWeeksOne',
        'advanced.streaksOff',
        'onboarding.step2Note',
        'settings.streakGraceHelp',
        'settings.streaks',
      ]);
    }
  });

  it('is never a warning: no string says a streak is lost, broken or at risk', () => {
    const drama = /los[te]|broke|at risk|don'?t break|keep it (going|alive)|perd|romp|en riesgo|no la cortes/i;
    for (const dictionary of [en, es]) {
      for (const [key, words] of flat(dictionary)) {
        if (/^(advanced\.streak|settings\.streak)/.test(key)) expect(words, key).not.toMatch(drama);
      }
    }
  });
});
