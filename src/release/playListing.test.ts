/**
 * The Google Play listing (store/google-play/LISTING.md, TR-80): the texts that are live on Google Play, copied from
 * the public page with the date they were read, until Play Console confirms them. The entered listing (es-419) keeps
 * Play's limits, the numbers its description quotes are the ones the code uses, and the English Google Play shows is
 * marked as its automatic translation, not a listing someone entered and has to keep. What goes in with 1.0.1 (the
 * release notes, a Spanish draft without jargon and an English listing of its own) is marked as not entered yet and
 * kept to the same rules.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import record from '../../store/app-store/app-store-declarations.json';
import { t } from '../i18n';
import { FREE_ACTIVE_LIMIT } from '../store/limits';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const LISTING = 'store/google-play/LISTING.md';
const md = read(LISTING);

/** The ```text block under the "### <field>" heading of the "## <locale> · …" section ('' when there is none). */
function block(locale: string, field: string): string {
  const section = md.split(/^## /m).find((s) => s.startsWith(`${locale} · `)) ?? '';
  const at = section.search(new RegExp(`^### ${field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: \\([^)]*\\))?$`, 'm'));
  return at < 0 ? '' : (/```text\n([\s\S]*?)\n```/.exec(section.slice(at))?.[1] ?? '');
}
const chars = (s: string) => [...s].length;
/** Play Console's limits, in characters. */
const LIMITS: [string, number][] = [
  ['Nombre de la app', 30],
  ['Descripción breve', 80],
  ['Descripción completa', 4000],
  ['Notas de la versión 1.0.0', 500],
];
const PLAY_CONSOLE = 'change it in Play Console → Store presence → Main store listing (it goes through review), then copy it here the same day';

describe('Google Play listing (store/google-play/LISTING.md, TR-80)', () => {
  it('says where and when it was read, and that Play Console has the last word', () => {
    expect(md).toContain('https://play.google.com/store/apps/details?id=app.traceroutine&hl=es_419');
    expect(md).toContain('https://play.google.com/store/apps/details?id=app.traceroutine&hl=en_US');
    expect(md).toContain('el **27 de noviembre de 2026**');
    expect(md.match(/\(verificar en Play Console\)/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(read('store/google-play/GOOGLE-PLAY-CONSOLE.md'), 'the Play record points at the listing').toContain('[`LISTING.md`](LISTING.md)');
  });

  it("keeps the es-419 listing, the one entered, within Play's limits", () => {
    for (const [field, limit] of LIMITS) {
      const text = block('es-419', field);
      expect(text, field).toBeTruthy();
      expect(text, `${field} starts or ends with blank space`).toBe(text.trim());
      expect(chars(text), field).toBeLessThanOrEqual(limit);
    }
    expect(block('es-419', 'Nombre de la app'), 'the same name as on the App Store').toBe(record.declarations.name);
  });

  it("marks the English as Google Play's automatic translation, not a listing someone entered", () => {
    expect(md).toMatch(/^## en-US · English \(United States\) · traducción automática de Google Play, no introducida$/m);
    expect(block('en-US', 'Descripción completa (traducción automática)')).toContain('Not everything is daily.');
    expect(block('en-US', 'Nombre de la app'), 'no entered field for en-US').toBe('');
  });

  it('quotes the free limit and the weeks of the trend the code uses', () => {
    const es = block('es-419', 'Descripción completa');
    const en = block('en-US', 'Descripción completa (traducción automática)');
    expect(es, `the free limit is ${FREE_ACTIVE_LIMIT} (FREE_ACTIVE_LIMIT): ${PLAY_CONSOLE}`).toContain(`Gratis hasta ${FREE_ACTIVE_LIMIT} actividades activas.`);
    expect(en, 'the automatic translation follows the es-419 text').toContain(`Free for up to ${FREE_ACTIVE_LIMIT} active activities.`);
    expect(es, `the trend shows ${record.declarations.trendWeeks} weeks (trendWeeks): ${PLAY_CONSOLE}`).toContain(`Tendencia de ${record.declarations.trendWeeks} semanas`);
    expect(en).toContain(`${record.declarations.trendWeeks}-week trend`);
  });

  it('makes the non-medical statement of the privacy policy', () => {
    expect(block('es-419', 'Descripción completa')).toContain('TraceRoutine no es un dispositivo médico y no diagnostica, trata ni previene ninguna condición.');
    expect(block('en-US', 'Descripción completa (traducción automática)')).toContain('TraceRoutine is not a medical device');
  });
});

/** The ```text block under "### <field>" in the section whose "## " heading starts with `heading` ('' when there is none). */
function blockUnder(heading: string, field: string): string {
  const section = md.split(/^## /m).find((s) => s.startsWith(heading)) ?? '';
  const at = section.search(new RegExp(`^### ${field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: \\([^)]*\\))?$`, 'm'));
  return at < 0 ? '' : (/```text\n([\s\S]*?)\n```/.exec(section.slice(at))?.[1] ?? '');
}
/** The drafts for 1.0.1, each with the words its numbers and its non-medical line are written in. */
const DRAFTS = [
  {
    heading: 'Borrador es-419 · ficha sin jerga · por introducir',
    lang: 'es' as const,
    free: `Gratis hasta ${FREE_ACTIVE_LIMIT} actividades activas.`,
    trend: `Tendencia de ${record.declarations.trendWeeks} semanas`,
    everyN: `de ${record.declarations.everyNMin} a ${record.declarations.everyNMax}`,
    medical: 'TraceRoutine no es un dispositivo médico y no diagnostica, trata ni previene ninguna condición.',
    /** The words the app avoids on screen (CLAUDE.md, "No jargon on screen"). */
    jargon: /relativ|anclad|ancla\b/i,
  },
  {
    heading: 'Borrador en-US · ficha en inglés propia · por introducir',
    lang: 'en' as const,
    free: `Free for up to ${FREE_ACTIVE_LIMIT} active activities.`,
    trend: `the trend over the last ${record.declarations.trendWeeks} weeks`,
    everyN: `from ${record.declarations.everyNMin} to ${record.declarations.everyNMax}`,
    medical: 'TraceRoutine is not a medical device and does not diagnose, treat, cure or prevent any condition.',
    jargon: /relative|anchored/i,
  },
];
/** The end-date shortcuts as each draft writes them, from the editor's chips (durationShortcuts, checked against the code by appStoreDeclarations.test.ts). */
const SHORTCUTS = {
  es: `con atajos de ${['editor.duration21', 'editor.duration4w', 'editor.duration3m'].map((key) => t(key, undefined, 'es')).join(', ').replace(/, ([^,]+)$/, ' o $1')}`,
  en: `with ${record.declarations.durationShortcuts.map((label) => label.replace(/^(\d+) (\w+?)s?$/, '$1-$2')).join(', ').replace(/, ([^,]+)$/, ' and $1')} shortcuts`,
};

describe('Google Play: what goes in with 1.0.1 (store/google-play/LISTING.md)', () => {
  it('marks it as not entered yet and points at the record', () => {
    expect(md).toMatch(/^## Para la 1\.0\.1 · por introducir$/m);
    for (const { heading } of DRAFTS) expect(md, heading).toMatch(new RegExp(`^## ${heading}$`, 'm'));
    expect(read('store/google-play/GOOGLE-PLAY-CONSOLE.md'), 'the Play record lists what to enter with 1.0.1').toContain('## 4. Versión 1.0.1 (por introducir)');
  });

  it('keeps the release notes of 1.0.1 under 500 characters in es-419 and en-US', () => {
    for (const lang of ['es-419', 'en-US']) {
      const text = blockUnder('Para la 1.0.1', `Notas de la versión 1.0.1 · ${lang}`);
      expect(text, lang).toBeTruthy();
      expect(text, `${lang} starts or ends with blank space`).toBe(text.trim());
      expect(chars(text), lang).toBeLessThanOrEqual(500);
      expect(text, `${lang}: no Pro, plans or prices in the release notes`).not.toMatch(/\bpro\b|premium|[$€]|\bprecios?\b|\bprices?\b/i);
    }
  });

  it("fixes nothing Play's 1.0.0 did not do: it never vibrated, so the vibration of 1.0.1 is no fix (TR-40)", () => {
    // Play's only build, 1.0.0 (versionCode 2), had no haptics: expo-haptics comes with 1.0.1 (the Play record, §2).
    // Vibrating with Android's touch feedback off happened only in unreleased code, which TR-40 then fixed.
    expect(read('store/google-play/GOOGLE-PLAY-CONSOLE.md'), 'the Play record says 1.0.1 brings the vibration').toContain('TR-40 añade `expo-haptics`');
    for (const [lang, fixes, vibration] of [['es-419', 'Arreglos:', /vibra|háptic|táctil/i], ['en-US', 'Fixes:', /vibrat|haptic/i]] as const) {
      const text = blockUnder('Para la 1.0.1', `Notas de la versión 1.0.1 · ${lang}`);
      expect(text, `${lang}: what 1.0.1 fixes comes after "${fixes}"`).toContain(fixes);
      expect(text.slice(text.indexOf(fixes)), `${lang}: the users of Play's 1.0.0 never had a vibration to fix`).not.toMatch(vibration);
    }
  });

  it("keeps each draft within Play's limits, with the numbers the code uses, the non-medical line and no jargon", () => {
    for (const draft of DRAFTS) {
      const short = blockUnder(draft.heading, 'Descripción breve');
      const full = blockUnder(draft.heading, 'Descripción completa');
      for (const [field, text, limit] of [['short', short, 80], ['full', full, 4000]] as const) {
        expect(text, `${draft.lang} ${field}`).toBeTruthy();
        expect(text, `${draft.lang} ${field} starts or ends with blank space`).toBe(text.trim());
        expect(chars(text), `${draft.lang} ${field}`).toBeLessThanOrEqual(limit);
        expect(text, `${draft.lang} ${field}: the words the app avoids`).not.toMatch(draft.jargon);
        // Of Pro, only what the live listing already says: free up to the limit, frequencies never paid.
        expect(text, `${draft.lang} ${field}: no Pro, plans or prices`).not.toMatch(/\bpro\b|premium|[$€]|\bprecios?\b|\bprices?\b/i);
      }
      for (const phrase of [draft.free, draft.trend, draft.everyN, draft.medical, SHORTCUTS[draft.lang]]) expect(full, `${draft.lang}: ${PLAY_CONSOLE}`).toContain(phrase);
    }
  });
});
