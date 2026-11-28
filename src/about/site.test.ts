/**
 * The public site GitHub Pages serves from docs/, next to the privacy policy and the support page: the open-source
 * licenses page (TR-81), which scripts/licenses.mjs writes from the packages the app ships. It is checked against
 * node_modules on its own, so a dependency added, removed or updated fails here until the script runs again.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FONT, licenseOf, licenseTexts, readFont, readPackages, renderPage, splitLicense } from '../../scripts/licenses.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Every colour a page may draw with: the values of src/ui/tokens.ts, the Nocturne tokens the app uses. */
const TOKENS = new Set([...read('src/ui/tokens.ts').matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase()));
/** The colours a page's styles name: its <style> blocks and style="" attributes. */
function colours(html: string): { hex: string[]; functions: string[] } {
  const css = [...html.matchAll(/<style>([\s\S]*?)<\/style>|style="([^"]*)"/g)].map((m) => m[1] ?? m[2]).join('\n');
  return { hex: [...css.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((m) => m[0].toLowerCase()), functions: css.match(/\b(?:rgba?|hsla?|hwb|lab|lch|oklch|color)\(/gi) ?? [] };
}
/** What would make a browser fetch something from another site: scripts, frames, stylesheets, fonts, images. */
function remoteLoads(html: string): string[] {
  return [
    ...(html.match(/<(?:script|iframe|object|embed)\b[^>]*>/gi) ?? []),
    ...(html.match(/<link\b(?![^>]*\bhref="(?!https?:|\/\/)[^"]+")[^>]*>/gi) ?? []),
    ...(html.match(/\bsrc(?:set)?="(?:https?:|\/\/)[^"]*"/gi) ?? []),
    ...(html.match(/@import|url\(\s*['"]?(?:https?:|\/\/)/gi) ?? []),
  ];
}

describe('open-source licenses page (docs/licenses.html, TR-81)', () => {
  const page = read('docs/licenses.html');
  const [es = '', rest = ''] = page.split('<hr id="en">');
  const [en = '', texts = ''] = rest.split('<hr id="texts">');
  const deps = Object.keys((JSON.parse(read('package.json')) as { dependencies: Record<string, string> }).dependencies).sort();
  const entries = (half: string) =>
    [...half.matchAll(/<li data-package="([^"]+)" data-version="([^"]+)" data-license="([^"]+)">([\s\S]*?)<\/li>/g)].map((m) => ({ name: m[1], version: m[2], license: m[3], html: m[4] }));

  it('lists every package the app ships, in the Spanish and the English half, and nothing else', () => {
    expect(es).toContain('<h1 id="es-title">TraceRoutine — Licencias de código abierto</h1>');
    expect(en).toContain('<h1 id="en-title">TraceRoutine — Open-source licenses</h1>');
    for (const half of [es, en]) expect(entries(half).map((e) => e.name)).toEqual(deps);
  });

  it('gives each one the version installed, the license its package.json declares and the copyright line of its license file', () => {
    for (const half of [es, en]) {
      for (const e of entries(half)) {
        const dir = join(root, 'node_modules', e.name);
        const meta = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version: string; license: string };
        expect(e.version, e.name).toBe(meta.version);
        expect(e.license, e.name).toBe(meta.license);
        const file = readdirSync(dir).find((f) => /^licen[cs]e(?:\.(?:md|txt))?$/i.test(f));
        const line = file ? readFileSync(join(dir, file), 'utf8').split('\n').map((l) => l.trim()).find((l) => /^copyright\b/i.test(l)) : undefined;
        if (line) expect(e.html, e.name).toContain(esc(line));
        else expect(e.html, `${e.name} has no copyright line: the page says where its author comes from`).toMatch(/package\.json/);
      }
    }
  });

  it('credits the Inter font under the SIL Open Font License 1.1, with its text', () => {
    const font = readFileSync(join(root, 'node_modules', FONT.from, FONT.file), 'utf8');
    expect(font).toContain('SIL Open Font License, Version 1.1');
    for (const half of [es, en]) {
      expect(half).toContain(`<strong>Inter</strong> · <a href="#${FONT.id}">SIL Open Font License 1.1</a>`);
      expect(half).toContain(esc(font.split('\n')[0].trim()));
    }
    expect(texts).toContain(`<h3 id="${FONT.id}">Inter — SIL Open Font License 1.1</h3>`);
    expect(texts).toContain(esc('This Font Software is licensed under the SIL Open Font License, Version 1.1.'));
  });

  it('links every license to its text, at the end of the page', () => {
    const ids = new Set([...texts.matchAll(/<h3 id="([^"]+)">/g)].map((m) => m[1]));
    for (const half of [es, en]) {
      const anchors = [...half.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]).filter((id) => id !== 'en');
      expect(anchors.length).toBeGreaterThanOrEqual(deps.length);
      expect(anchors.filter((id) => !ids.has(id)), 'links to a text the page does not have').toEqual([]);
    }
    expect(texts).toContain(esc('Permission is hereby granted, free of charge'));
  });

  it('is what scripts/licenses.mjs writes from the installed packages: run `node scripts/licenses.mjs` after a dependency changes', () => {
    expect(page === renderPage(readPackages(root), readFont(root)), 'docs/licenses.html is out of date: run node scripts/licenses.mjs and commit it').toBe(true);
  });

  it('is linked from the support page, in each language', () => {
    const [supportEs = '', supportEn = ''] = read('docs/support.html').split('<hr id="en">');
    expect(supportEs).toContain('<a href="licenses.html">');
    expect(supportEn).toContain('<a href="licenses.html#en">');
  });

  it("draws with Nocturne's colours and loads nothing from another site", () => {
    const { hex, functions } = colours(page);
    expect(hex.length).toBeGreaterThan(0);
    expect(hex.filter((c) => !TOKENS.has(c)), 'colours that are not tokens of src/ui/tokens.ts').toEqual([]);
    expect(functions).toEqual([]);
    expect(remoteLoads(page)).toEqual([]);
  });
});

describe('scripts/licenses.mjs reads a license file', () => {
  const mit = (holder: string) => `MIT License\n\nCopyright (c) 2020 ${holder}\n\nPermission is hereby granted, free of charge, to any person\nobtaining a copy.\n`;

  it('into its copyright lines and the license, whatever the title', () => {
    expect(splitLicense(mit('Expo'))).toEqual({ copyright: ['Copyright (c) 2020 Expo'], body: 'Permission is hereby granted, free of charge, to any person\nobtaining a copy.' });
    const apache = 'Copyright 2020 Posthog / Hiberly, Inc.\n\nCopyright 2015 Mixpanel, Inc.\n\nLicensed under the Apache License, Version 2.0 (the "License");\n';
    expect(splitLicense(apache).copyright).toEqual(['Copyright 2020 Posthog / Hiberly, Inc.', 'Copyright 2015 Mixpanel, Inc.']);
    expect(licenseOf(splitLicense(apache).body)).toBe('Apache-2.0');
    expect(licenseOf(splitLicense(mit('Expo')).body)).toBe('MIT');
  });

  it('shares one text among the packages with the same license, and keeps any other file whole', () => {
    const pkg = (name: string, text: string, license = 'MIT') => ({ name, version: '1.0.0', license, author: '', ...splitLicense(text), text });
    const odd = `Copyright 2020 Someone\n\nLicensed under the Apache License, Version 2.0\n`;
    const result = licenseTexts([pkg('a', mit('A')), pkg('b', mit('B')), pkg('c', odd)]);
    expect(result.map((t) => [t.id, t.packages])).toEqual([
      ['license-mit', ['a', 'b']],
      ['license-c', ['c']],
    ]);
    expect(result[1].text).toBe(odd.trim());
  });
});
