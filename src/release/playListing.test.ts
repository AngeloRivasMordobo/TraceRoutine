/**
 * The Google Play listing (store/google-play/LISTING.md, TR-80): the texts that are live on Google Play, copied from
 * the public page with the date they were read, until Play Console confirms them. The entered listing (es-419) keeps
 * Play's limits, the numbers its description quotes are the ones the code uses, and the English Google Play shows is
 * marked as its automatic translation, not a listing someone entered and has to keep.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import record from '../../store/app-store/app-store-declarations.json';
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
