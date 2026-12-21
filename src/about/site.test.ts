/**
 * The public site GitHub Pages serves from docs/, next to the privacy policy and the support page: the product page at
 * its root (TR-84), which App Store Connect can take as the Marketing URL, and the open-source licenses page (TR-81),
 * which scripts/licenses.mjs writes from the packages the app ships. The licenses page is checked against node_modules
 * on its own, so a dependency added, removed or updated fails here until the script runs again.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import appJson from '../../app.json';
import { FONT, licenseOf, licenseTexts, readFont, readPackages, renderPage, splitLicense } from '../../scripts/licenses.mjs';
import record from '../../store/app-store/app-store-declarations.json';
import { PRIVACY_POLICY_URL } from './links';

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
    // A title underlined in Markdown's way, as react-native-google-mobile-ads writes it (TR-165).
    const underlined = 'Apache-2.0 License\n------------------\n\nCopyright (c) 2021-present Invertase Limited <oss@invertase.io>\n\nLicensed under the Apache License, Version 2.0 (the "License");\n';
    expect(splitLicense(underlined).copyright).toEqual(['Copyright (c) 2021-present Invertase Limited <oss@invertase.io>']);
    expect(licenseOf(splitLicense(underlined).body)).toBe('Apache-2.0');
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

/** Width and height of a baseline or progressive JPEG, from its first start-of-frame marker. */
function jpegSize(buf: Buffer): { width: number; height: number } | null {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < buf.length; ) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

describe('product page (docs/index.html, TR-84)', () => {
  const page = read('docs/index.html');
  const [es = '', en = ''] = page.split('<hr id="en">');
  const PLAY = `https://play.google.com/store/apps/details?id=${appJson.expo.android.package}`;
  const appleId = record.declarations.appleId as string | null;
  /**
   * The App Store listing, as Apple's lookup API gives its URL (`trackViewUrl`, without its query): the app's name and
   * its Apple ID, which is the App Store id. Read on 2026-11-28: https://apps.apple.com/us/app/traceroutine/id6825586710.
   */
  const APP_STORE = appleId ? `https://apps.apple.com/us/app/${record.declarations.name.toLowerCase()}/id${appleId}` : null;
  const hrefs = (html: string) => [...html.matchAll(/\bhref="([^"]+)"/g)].map((m) => m[1]);
  const images = (html: string) => [...html.matchAll(/<img\b[^>]*>/g)].map((m) => ({ tag: m[0], src: /\bsrc="([^"]+)"/.exec(m[0])?.[1] ?? '', alt: /\balt="([^"]*)"/.exec(m[0])?.[1] ?? '' }));

  it('is the root of the GitHub Pages site the privacy policy is on', () => {
    expect(PRIVACY_POLICY_URL).toBe('https://angelorivasmordobo.github.io/TraceRoutine/privacy.html');
    expect(existsSync(join(root, 'docs/privacy.html'))).toBe(true);
    expect(page.startsWith('<!doctype html>\n<html lang="es">')).toBe(true);
  });

  it('makes the promise in Spanish and in English, with the same paragraphs, pictures and links', () => {
    expect(es).toContain('<p class="promise">Cualquier actividad. Tu frecuencia real. Sin culpa.</p>');
    expect(en).toContain('<p class="promise">Any activity. Your real frequency. No guilt.</p>');
    expect(es).toContain('<section lang="es"');
    expect(en).toContain('<section lang="en"');
    const count = (half: string, re: RegExp) => half.match(re)?.length ?? 0;
    // The Spanish half also has the jump to the English one.
    const jump = '<p class="muted"><a href="#en">English version below</a></p>';
    expect(es).toContain(jump);
    const esBody = es.slice(es.indexOf('<body>')).replace(jump, '');
    for (const re of [/<p\b/g, /<figure>/g, /<img\b/g, /\bhref="/g]) expect(count(esBody, re), String(re)).toBe(count(en, re));
  });

  it('shows Today, Month and the frequency from the App Store screenshots, at a web size, in each language', () => {
    for (const [half, lang] of [[es, 'es'], [en, 'en']] as const) {
      const shots = images(half);
      expect(shots.map((s) => s.src)).toEqual(['01-today', '05-month', '02-frequency'].map((name) => `img/${name}-${lang}.jpg`));
      for (const { tag, src, alt } of shots) {
        expect(alt.length, `${src}: alt text`).toBeGreaterThan(20);
        const file = join(root, 'docs', src);
        const size = jpegSize(readFileSync(file));
        expect(size, `${src} is a JPEG`).not.toBeNull();
        expect(Math.max(size!.width, size!.height), `${src}: at most 900 px on its long side`).toBeLessThanOrEqual(900);
        expect(tag, src).toContain(`width="${size!.width}" height="${size!.height}"`);
        expect(statSync(file).size, src).toBeLessThan(150_000);
      }
      // the same screen as the store screenshot of that locale
      for (const name of ['01-today', '05-month', '02-frequency']) expect(existsSync(join(root, 'store/app-store/screenshots-6.3', lang === 'es' ? 'es-MX' : 'en-US', `${name}.png`)), name).toBe(true);
    }
  });

  it('links to Google Play, to the support and privacy pages, and to the App Store only once the Apple ID is in the repo', () => {
    for (const [half, hash] of [[es, ''], [en, '#en']] as const) {
      const links = hrefs(half);
      expect(links).toContain(PLAY);
      for (const page of ['support.html', 'privacy.html', 'licenses.html']) expect(links).toContain(`${page}${hash}`);
      const appStore = links.filter((h) => h.includes('apps.apple.com'));
      if (APP_STORE) expect(appStore, 'the Apple ID is known: link the App Store listing').toEqual([APP_STORE]);
      else expect(appStore, 'no App Store link, and never a "coming soon", until appleId is in app-store-declarations.json').toEqual([]);
      const local = links.filter((h) => !/^(?:https?:|mailto:|#)/.test(h));
      expect(local.filter((h) => !existsSync(join(root, 'docs', h.split('#')[0]))), 'links to pages that are not in docs/').toEqual([]);
      expect(links.filter((h) => /^https?:/.test(h) && h !== PLAY && !h.includes('apps.apple.com')), 'links to other sites').toEqual([]);
    }
    expect(existsSync(join(root, 'docs/favicon.svg'))).toBe(true);
  });

  it('takes the brand mark as its favicon: the drawing of brand/trace-icon.svg, whose outline lies inside its cell (TR-72)', () => {
    const drawing = (path: string) => read(path).replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim();
    expect(drawing('docs/favicon.svg'), 'docs/favicon.svg is a copy of brand/trace-icon.svg: copy the mark again').toBe(drawing('brand/trace-icon.svg'));
  });

  it('sells nothing and promises nothing to come: no Pro, prices, purchases, waitlist or "coming soon"', () => {
    const words = page.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ');
    expect(words).not.toMatch(/\bpro\b|premium|[$€]|\bprecios?\b|\bprices?\b|\bpricing\b|\bgratis\b|\bfree\b|\bcompras?\b|purchase|suscrip|subscri|lista de espera|waitlist|wait list|próximamente|coming soon/i);
  });

  it("draws with Nocturne's colours and loads nothing from another site", () => {
    const { hex, functions } = colours(page);
    expect(hex.length).toBeGreaterThan(0);
    expect(hex.filter((c) => !TOKENS.has(c)), 'colours that are not tokens of src/ui/tokens.ts').toEqual([]);
    expect(functions).toEqual([]);
    expect(remoteLoads(page)).toEqual([]);
  });
});

describe('the brand mark on every page of the site (TR-72)', () => {
  // The privacy policy and the support page drew a small mark of their own, in CSS, with build 1.0.0's backwards fade
  // (.38, .65, then solid); the product page and the licenses page drew one in CSS in each half, the fade right but with
  // no glow. Every page draws brand/trace-icon.svg itself now, once at its top, as the favicon does: solid, 75 %, 32 %,
  // then the outline with its glow.
  const squash = (svg: string) => svg.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').replace(/>\s+</g, '><').trim();
  const svgs = (html: string) => [...html.matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g)].map((m) => ({ attrs: m[1], drawing: m[2] }));
  const attr = (attrs: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attrs)?.[1];
  const [brand] = svgs(read('brand/trace-icon.svg'));
  const [, , size] = (attr(brand.attrs, 'viewBox') ?? '').split(' ').map(Number);
  /** The brand's rects, by attribute: the icon's ground first, then the mark. */
  const rects = [...brand.drawing.matchAll(/<rect\b([^>]*?)\/>/g)].map((m) => ({ tag: m[0], ...Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])) }) as Record<string, string>);
  const ground = rects.find((r) => Number(r.width) === size && Number(r.height) === size)!;
  const [cell] = rects.filter((r) => r !== ground && !r.filter && r.fill !== 'none');
  const outline = rects.find((r) => r.stroke && r.stroke !== 'none')!;
  /** The four cells' frame: from the first cell to the outer edge of the outline, whose stroke lies inside its cell. */
  const frame = { x: Number(cell.x), y: Number(cell.y), width: Number(outline.x) + Number(outline.width) + Number(outline['stroke-width']) / 2 - Number(cell.x), height: Number(cell.height) };
  /**
   * Every page of the site, and a cell's height there in CSS pixels: the size its mark was drawn at, 14 on the policy,
   * the support page and the licenses page (scripts/licenses.mjs writes its copy), 18 on the product page's larger title.
   */
  const PAGES: Record<string, number> = { 'docs/privacy.html': 14, 'docs/support.html': 14, 'docs/licenses.html': 14, 'docs/index.html': 18 };

  it('frames the four cells of the brand mark, with its ground left out', () => {
    expect(ground.fill).toBe('#161826');
    expect(frame).toEqual({ x: 184, y: 448, width: 620, height: 128 });
  });
  it('counts every page of the site', () => {
    expect(readdirSync(join(root, 'docs')).filter((file) => file.endsWith('.html')).sort()).toEqual(Object.keys(PAGES).map((path) => path.slice('docs/'.length)).sort());
  });
  for (const [path, CELL_PX] of Object.entries(PAGES)) {
    it(`${path} draws the brand mark itself, once at its top, its cells ${CELL_PX} px, as the favicon is the brand's drawing`, () => {
      const html = read(path);
      const marks = svgs(html);
      expect(marks, 'one mark, at the top of the page').toHaveLength(1);
      const [{ attrs, drawing }] = marks;
      expect(squash(drawing), `${path} draws a copy of brand/trace-icon.svg without its ground: copy the mark again`).toBe(squash(brand.drawing.replace(ground.tag, '')));
      expect(attr(attrs, 'class')).toBe('mark');
      expect(attr(attrs, 'aria-hidden'), 'a picture of the name next to it: screen readers skip it').toBe('true');
      expect(attr(attrs, 'viewBox')).toBe(`${frame.x} ${frame.y} ${frame.width} ${frame.height}`);
      expect(Number(attr(attrs, 'height'))).toBe(CELL_PX);
      expect(Number(attr(attrs, 'width'))).toBe((CELL_PX * frame.width) / frame.height);
      // The glow spreads past the frame, as the in-app logo's does; the old mark's spans and their fade are gone.
      expect(html).toMatch(/\.mark\{[^}]*\boverflow:visible\b/);
      expect(html).not.toMatch(/\.mark span|<div class="mark"/);
      expect(html.indexOf('<svg')).toBeLessThan(html.indexOf('<h1'));
    });
  }
});
