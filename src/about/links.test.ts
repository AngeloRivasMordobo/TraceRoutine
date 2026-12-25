import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { feedbackMailto, PRIVACY_POLICY_URL, privacyPolicyUrl, SUPPORT_EMAIL } from './links';

const root = fileURLToPath(new URL('../..', import.meta.url));

describe('privacy policy link', () => {
  it('points at the published policy over HTTPS', () => {
    expect(PRIVACY_POLICY_URL).toBe('https://angelorivasmordobo.github.io/TraceRoutine/privacy.html');
  });
  it('opens the policy in the reader language', () => {
    expect(privacyPolicyUrl('es')).toBe(PRIVACY_POLICY_URL);
    expect(privacyPolicyUrl('en')).toBe(`${PRIVACY_POLICY_URL}#en`);
  });
});

describe('support contact', () => {
  it('is the public support inbox, not the unregistered traceroutine.app domain', () => {
    expect(SUPPORT_EMAIL).toBe('support@mordobo.com');
    expect(feedbackMailto('x', '1.0.0', 'ios')).not.toContain('traceroutine.app');
  });
  it('builds the feedback mail with the subject, version and platform encoded', () => {
    const url = feedbackMailto('Comentarios sobre TraceRoutine', '1.0.0', 'ios');
    expect(url.startsWith('mailto:support@mordobo.com?subject=')).toBe(true);
    const params = new URLSearchParams(url.slice(url.indexOf('?') + 1));
    expect(params.get('subject')).toBe('Comentarios sobre TraceRoutine');
    expect(params.get('body')).toBe('\n\n— v1.0.0 · ios');
  });
  it('leaves the platform out when it is unknown', () => {
    const url = feedbackMailto('TraceRoutine feedback', '1.0.0', '');
    expect(new URLSearchParams(url.slice(url.indexOf('?') + 1)).get('body')).toBe('\n\n— v1.0.0');
  });
});

describe('contact points in the app', () => {
  /** Code and texts that ship: .ts/.tsx (not tests) and the .json dictionaries and iOS locale files. */
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? sources(path) : /\.(tsx?|json)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });

  it('never links to the unregistered traceroutine.app domain, in code or in any text', () => {
    const shipped = [...sources(join(root, 'app')), ...sources(join(root, 'src')), ...sources(join(root, 'locales')), join(root, 'docs/privacy.html'), join(root, 'docs/support.html')];
    expect(shipped).toContain(join(root, 'src/i18n/en.json'));
    expect(shipped).toContain(join(root, 'src/i18n/es.json'));
    const offenders = shipped.filter((f) => readFileSync(f, 'utf8').includes('traceroutine.app'));
    expect(offenders).toEqual([]);
  });
  it('links the privacy policy from Settings', () => {
    const settings = join(root, 'app/(tabs)/settings.tsx');
    expect(existsSync(settings)).toBe(true);
    expect(readFileSync(settings, 'utf8')).toMatch(/privacyPolicyUrl\(lang\)/);
  });
});

describe('privacy policy text (docs/privacy.html)', () => {
  const policy = readFileSync(join(root, 'docs/privacy.html'), 'utf8');
  // privacyPolicyUrl('en') lands on id="en"; everything before it is the Spanish policy.
  const [es, en] = policy.split('<hr id="en">');

  it('has a Spanish half and an English half', () => {
    expect(es).toBeTruthy();
    expect(en).toBeTruthy();
    expect(policy).not.toContain('angelo.rivas@');
  });
  it('names the legal publisher, the support inbox and the date in each language', () => {
    expect(es).toContain('publicada por MORDOBO TECHNOLOGIES LLC');
    expect(en).toContain('published by MORDOBO TECHNOLOGIES LLC');
    for (const half of [es, en]) {
      expect(half).toContain('mailto:support@mordobo.com');
      expect(half).toContain('© 2026 MORDOBO TECHNOLOGIES LLC');
    }
    // The version with the ads section (TR-165, owner decisions 2026-12-13 and 2026-12-16), which says the banner comes
    // with 1.0.1, so it is true while 1.0.0 is still live. Approved by the owner on 2026-12-16 (docs/backlog.md); a change
    // to its text needs a new approval. GitHub Pages publishes it when it reaches main (pull request 4).
    // On this branch the text has changed since: on 2026-12-24, as the stores' keys went into src/purchases/revenuecat.json
    // (TR-96), it gained "Compras: TraceRoutine Pro" / "Purchases: TraceRoutine Pro", which names RevenueCat and what it
    // receives. The owner approved that text on 2026-12-24 (docs/backlog.md, "Version 1.2"); a change to it needs a new
    // approval. It is public only once this branch reaches main.
    // On 2026-12-25 the owner decided Pro is sold as a month or a year and never as one payment, so one sentence of that
    // section changed ("as a yearly or a monthly subscription") and the date with it. The owner approved that change the
    // same day (APP-STORE-CONNECT.md §8.5, point 7); another change needs a new approval.
    expect(es).toContain('Última actualización: 25 de diciembre de 2026');
    expect(en).toContain('Last updated: December 25, 2026');
    expect(es).toContain('la app ofrece TraceRoutine Pro, como suscripción anual o mensual.');
    expect(en).toContain('the app offers TraceRoutine Pro, as a yearly or a monthly subscription.');
    for (const half of [es, en]) expect(half).not.toMatch(/pago único|one-time purchase/i);
    expect(es).toContain('<h2>Compras: TraceRoutine Pro</h2>');
    expect(en).toContain('<h2>Purchases: TraceRoutine Pro</h2>');
    for (const half of [es, en]) expect(half).toContain('<a href="https://www.revenuecat.com/privacy">');
    expect(es).toContain('Desde la versión 1.0.1, la app muestra un anuncio pequeño');
    expect(en).toContain('From version 1.0.1, the app shows one small ad');
  });
  it('says in each language that a system backup may hold a copy, and that we cannot reach it', () => {
    // expo-sqlite keeps the database in Documents on iOS, which iCloud and computer backups include.
    expect(es).not.toContain('únicamente en tu teléfono');
    expect(en).not.toContain('only on your phone');
    expect(es).toMatch(/copia de seguridad del teléfono \(por ejemplo, iCloud o Google\)[^<]*Nosotros no tenemos acceso a ella\./);
    expect(en).toMatch(/phone's backup is on \(for example iCloud or Google\)[^<]*We have no access to it\./);
  });
  it('makes the same non-medical statement in each language', () => {
    expect(es).toContain('no diagnostica, trata, cura ni previene');
    expect(en).toContain('does not diagnose, treat, cure or prevent');
  });
  it('keeps the two halves parallel: same sections, same links', () => {
    const count = (half: string, re: RegExp) => half.match(re)?.length ?? 0;
    expect(count(es, /<h2>/g)).toBe(count(en, /<h2>/g));
    expect(count(es, /<p>/g)).toBe(count(en, /<p>/g));
    expect(count(es, /<li>/g)).toBe(count(en, /<li>/g));
    expect(count(es, /href="mailto:/g)).toBe(count(en, /href="mailto:/g));
  });
});

describe('support page (docs/support.html, the App Store Support URL)', () => {
  const page = readFileSync(join(root, 'docs/support.html'), 'utf8');
  // Like the policy: Spanish first, English from id="en", which the en-US listing links to.
  const [es, en] = page.split('<hr id="en">');
  const dict = { es: JSON.parse(readFileSync(join(root, 'src/i18n/es.json'), 'utf8')), en: JSON.parse(readFileSync(join(root, 'src/i18n/en.json'), 'utf8')) };
  const label = (lang: 'es' | 'en', key: string): string => key.split('.').reduce((node, part) => node[part], dict[lang]);

  it('has a Spanish half and an English half, with the same sections and links', () => {
    expect(es).toBeTruthy();
    expect(en).toBeTruthy();
    const count = (half: string, re: RegExp) => half.match(re)?.length ?? 0;
    // The Spanish half also has the jump to the English one (href="#en").
    for (const re of [/<h2>/g, /<h3>/g, /<p>/g, /href="(?!#en")/g]) expect(count(es, re)).toBe(count(en, re));
  });
  it('names the publisher, the support inbox and the copyright in each language', () => {
    expect(es).toContain('publicada por MORDOBO TECHNOLOGIES LLC');
    expect(en).toContain('published by MORDOBO TECHNOLOGIES LLC');
    for (const half of [es, en]) {
      expect(half).toContain(`<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`);
      expect(half).toContain('© 2026 MORDOBO TECHNOLOGIES LLC');
    }
    expect(es).toContain('<a href="privacy.html">');
    expect(en).toContain('<a href="privacy.html#en">');
  });
  it('quotes the app\'s own labels, so the steps match what Settings and the editor show', () => {
    const keys = [
      'settings.feedback', 'settings.backupExport', 'settings.backupImport', 'settings.importReplace', 'settings.importMerge',
      'settings.exportCsv', 'settings.deleteAll', 'settings.deleteContinue', 'settings.deleteBackupFirst', 'editor.delete',
      'reminders.permissionUndetermined', 'reminders.enable', 'reminders.permissionDenied', 'reminders.openSystemSettings',
      'editor.reminder', 'settings.morningSummary', 'settings.morningTime', 'reminders.actionDone', 'reminders.actionMin',
      'editor.archive', 'settings.unarchive',
    ];
    for (const key of keys) {
      expect(es, key).toContain(`"${label('es', key)}"`);
      expect(en, key).toContain(`"${label('en', key)}"`);
    }
    expect(es).toContain(`escribe ${label('es', 'settings.deleteWord')}`);
    expect(en).toContain(`type ${label('en', 'settings.deleteWord')}`);
    expect(es).toContain(`"${label('es', 'reminders.summaryTitle').replace('{n}', 'N')}"`);
    expect(en).toContain(`"${label('en', 'reminders.summaryTitle').replace('{n}', 'N')}"`);
  });
});
