/**
 * TR-81: docs/licenses.html, the open-source licenses of what the app ships, served by GitHub Pages next to the
 * privacy policy and linked from the support page. It lists every package of package.json's `dependencies` (the dev
 * tools do not ship) with the version installed, the license its package.json declares and the copyright lines of
 * its license file, all read from node_modules, and the Inter font, under the SIL Open Font License 1.1. Spanish
 * first, English from id="en", like docs/privacy.html and docs/support.html; the license texts follow both halves,
 * as the packages ship them. Nocturne's colours (src/ui/tokens.ts), no scripts and nothing loaded from another site.
 *
 * Rerun it after any change to the dependencies; src/about/site.test.ts fails until the page is what it writes:
 *
 *   node scripts/licenses.mjs
 */
import { readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const OUTPUT = 'docs/licenses.html';

/** The font every word of the app is set in. Its files and its license ship in @expo-google-fonts/inter. */
export const FONT = { name: 'Inter', from: '@expo-google-fonts/inter', file: 'LICENSE_FONT', license: 'SIL Open Font License 1.1', id: 'license-inter' };

const LICENSE_FILE = /^(?:licen[cs]e|copying)(?:\.(?:md|txt))?$/i;
const COPYRIGHT = /^(?:copyright\b|\(c\)|©)/i;

/** How the licenses this page may meet begin, to tell the license a file holds from the one package.json declares. */
const OPENINGS = [
  ['MIT', /^Permission is hereby granted, free of charge/],
  ['Apache-2.0', /^(?:Licensed under the Apache License, Version 2\.0|Apache License\s+Version 2\.0)/],
  ['OFL-1.1', /^This Font Software is licensed under the SIL Open Font License, Version 1\.1/],
  ['ISC', /^Permission to use, copy, modify, and\/?or distribute this software for any purpose/],
  ['BSD', /^Redistribution and use in source and binary forms/],
];

/**
 * A license file split into the copyright lines at its head (after a title such as "MIT License", if any, and its
 * underline) and the license itself, from the first line that is none of these.
 * @param {string} text
 * @returns {{ copyright: string[]; body: string }}
 */
export function splitLicense(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const copyright = [];
  let titled = false;
  let i = 0;
  for (; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (COPYRIGHT.test(line)) copyright.push(line);
    else if (!titled && !copyright.length && line.length <= 40 && /licen[cs]e/i.test(line)) titled = true;
    else if (titled && !copyright.length && /^[-=_*]{3,}$/.test(line)) continue; // the title's underline (react-native-google-mobile-ads)
    else break;
  }
  return { copyright, body: lines.slice(i).join('\n').trim() };
}

/** @param {string | null} body */
export function licenseOf(body) {
  return (body && OPENINGS.find(([, re]) => re.test(body))?.[0]) || null;
}

/** @param {{ license?: unknown; licenses?: unknown }} meta */
function declared(meta) {
  if (typeof meta.license === 'string') return meta.license;
  if (meta.license && typeof meta.license === 'object' && 'type' in meta.license) return String(meta.license.type);
  if (Array.isArray(meta.licenses)) return meta.licenses.map((l) => (typeof l === 'string' ? l : l.type)).join(' OR ');
  return 'UNKNOWN';
}

/** The author's name, without an e-mail address or a URL. @param {unknown} author */
function authorOf(author) {
  const name = typeof author === 'string' ? author : author && typeof author === 'object' && 'name' in author ? String(author.name) : '';
  return name.replace(/<[^>]*>/g, '').replace(/\([^)]*\)/g, '').trim();
}

/**
 * @typedef {{ name: string; version: string; license: string; author: string; copyright: string[]; body: string | null; text: string | null }} Package
 */

/**
 * The packages the app ships: package.json's `dependencies`, each read from node_modules.
 * @param {string} root
 * @returns {Package[]}
 */
export function readPackages(root) {
  const { dependencies = {} } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  return Object.keys(dependencies)
    .sort()
    .map((name) => {
      const dir = join(root, 'node_modules', name);
      const meta = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      const file = readdirSync(dir).filter((f) => LICENSE_FILE.test(f)).sort()[0];
      const text = file ? readFileSync(join(dir, file), 'utf8') : null;
      const { copyright, body } = text ? splitLicense(text) : { copyright: [], body: null };
      return { name, version: meta.version, license: declared(meta), author: authorOf(meta.author), copyright, body, text };
    });
}

/** @param {string} root */
export function readFont(root) {
  const text = readFileSync(join(root, 'node_modules', FONT.from, FONT.file), 'utf8');
  return { ...FONT, copyright: splitLicense(text).copyright, text };
}

const slug = (/** @type {string} */ s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * @typedef {{ id: string; title: string; packages: string[]; text: string }} LicenseText
 */

/**
 * The license texts the page carries. Packages whose files hold the same license apart from their copyright lines
 * share one text, named after that license (the 30 MIT files here are one text); any other file is reproduced whole
 * under its package's name, as posthog-react-native's is (Apache 2.0, with MIT sections for code it took from other
 * projects).
 * @param {Package[]} packages
 * @returns {LicenseText[]}
 */
export function licenseTexts(packages) {
  /** @type {Map<string, Package[]>} */
  const groups = new Map();
  for (const p of packages) {
    if (!p.body) continue;
    const key = p.body.replace(/\s+/g, ' ');
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  /** @type {LicenseText[]} */
  const shared = [];
  /** @type {LicenseText[]} */
  const own = [];
  const ids = new Set();
  const unique = (/** @type {string} */ id) => {
    let next = id;
    for (let n = 2; ids.has(next); n++) next = `${id}-${n}`;
    ids.add(next);
    return next;
  };
  for (const members of groups.values()) {
    // The license the text is, when it opens as one this script knows; else the one every member declares.
    const declaredAll = new Set(members.map((p) => p.license));
    const license = licenseOf(members[0].body) ?? (declaredAll.size === 1 ? members[0].license : null);
    if (members.length > 1 && license) {
      shared.push({ id: `license-${slug(license)}`, title: `${license} License`, packages: members.map((p) => p.name), text: members[0].body ?? '' });
    } else {
      for (const p of members) own.push({ id: `license-${slug(p.name)}`, title: p.name, packages: [p.name], text: (p.text ?? '').trim() });
    }
  }
  const sorted = [...shared.sort((a, b) => a.title.localeCompare(b.title)), ...own.sort((a, b) => a.title.localeCompare(b.title))];
  return sorted.map((t) => ({ ...t, id: unique(t.id) }));
}

/** Where a package's license links: the text it is in or, with no file of its own, the shared text of its license. */
function textFor(/** @type {Package} */ p, /** @type {LicenseText[]} */ texts) {
  return texts.find((t) => t.packages.includes(p.name)) ?? (p.body ? undefined : texts.find((t) => t.title === `${p.license} License`));
}

const esc = (/** @type {string} */ s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const WORDS = {
  es: {
    title: 'TraceRoutine — Licencias de código abierto',
    jump: '<p class="muted"><a href="#en">English version below</a></p>',
    intro:
      'TraceRoutine, publicada por MORDOBO TECHNOLOGIES LLC, está hecha con software de código abierto. Estos son los paquetes que lleva la app, con la versión, la licencia y el aviso de copyright de cada uno, y la fuente que usa. Los paquetes de los que depende cada uno traen sus propias licencias.',
    packages: 'Paquetes',
    font: 'Fuente',
    fontLine: 'La app usa la fuente',
    texts: 'Textos de las licencias',
    textsLine: 'Los textos completos de las licencias están al final de la página, en inglés, como los publican sus autores.',
    noFile: 'autor según su package.json: el paquete no trae archivo de licencia',
    noCopyright: 'autor según su package.json: su archivo de licencia no tiene línea de copyright',
    fileSays: (/** @type {string} */ declaredLicense, /** @type {string} */ fileLicense) => `${declaredLicense} según su package.json; su archivo de licencia: ${fileLicense}`,
    links: '<a href="support.html">Soporte</a> · <a href="privacy.html">Política de privacidad</a>',
  },
  en: {
    title: 'TraceRoutine — Open-source licenses',
    jump: '',
    intro:
      'TraceRoutine, published by MORDOBO TECHNOLOGIES LLC, is built with open-source software. These are the packages the app includes, with the version, license and copyright notice of each, and the font it uses. The packages each of them depends on come with their own licenses.',
    packages: 'Packages',
    font: 'Font',
    fontLine: 'The app uses the font',
    texts: 'License texts',
    textsLine: 'The full license texts follow at the end of the page, as their authors publish them.',
    noFile: 'author in its package.json: the package ships no license file',
    noCopyright: 'author in its package.json: its license file has no copyright line',
    fileSays: (/** @type {string} */ declaredLicense, /** @type {string} */ fileLicense) => `${declaredLicense} in its package.json; its license file: ${fileLicense}`,
    links: '<a href="support.html#en">Support</a> · <a href="privacy.html#en">Privacy policy</a>',
  },
};

const STYLE = `
  :root{color-scheme:dark light;--bg:#161826;--surface:#232532;--line:#3f424d;--text:#e9e9ed;--muted:#9397ab;--link:#d2cefd;--accent:#9184d9}
  @media (prefers-color-scheme: light){:root{--bg:#e4e7f5;--surface:#f3f5fe;--line:#b2b6ca;--text:#292b31;--muted:#3f424d;--link:#5d5294;--accent:#5d5294}}
  *{box-sizing:border-box}
  body{max-width:720px;margin:0 auto;padding:32px 16px 48px;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-weight:400;line-height:1.6;color:var(--text);background:var(--bg)}
  h1{font-size:1.6rem;font-weight:500;line-height:1.25} h2{font-size:1.15rem;font-weight:500;margin-top:2.2rem} h3{font-size:1rem;font-weight:500;margin-top:2rem} strong{font-weight:500}
  a{color:var(--link);text-underline-offset:2px} a:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:2px}
  .mark{display:block;overflow:visible;margin-bottom:14px}
  .muted,.note{color:var(--muted);font-size:.9rem}
  .note{overflow-wrap:anywhere}
  ul.pkgs{list-style:none;padding:0;margin:0}
  ul.pkgs li{padding:10px 0;border-top:1px solid var(--line)}
  hr{border:none;border-top:1px solid var(--line);margin:3rem 0}
  pre{white-space:pre-wrap;overflow-wrap:anywhere;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.78rem;line-height:1.5;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:12px}
`;

/**
 * The brand mark, once at the top of the page as on the site's other pages: brand/trace-icon.svg's own shapes without
 * its ground, the glow included, framed on the four cells at 14 px a cell. src/about/site.test.ts compares it with the
 * brand's drawing: copy the shapes again when the mark changes, then rerun this script.
 */
const MARK = [
  '<!-- The brand mark: the drawing of brand/trace-icon.svg without its ground, a cell 14 px tall (src/about/site.test.ts compares them). -->',
  '<svg class="mark" viewBox="184 448 620 128" width="67.8125" height="14" aria-hidden="true">',
  '  <defs>',
  '    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="36"/></filter>',
  '  </defs>',
  '  <g>',
  '    <rect x="184" y="448" width="128" height="128" rx="33" fill="#968ae0"/>',
  '    <rect x="348" y="448" width="128" height="128" rx="33" fill="#968ae0" fill-opacity="0.75"/>',
  '    <rect x="512" y="448" width="128" height="128" rx="33" fill="#968ae0" fill-opacity="0.32"/>',
  '    <rect x="648" y="420" width="184" height="184" rx="60" fill="#968ae0" fill-opacity="0.55" filter="url(#glow)"/>',
  '    <rect x="682" y="454" width="116" height="116" rx="27" fill="none" stroke="#796cbf" stroke-width="12"/>',
  '  </g>',
  '</svg>',
].join('\n');

/**
 * One half of the page, in `lang`.
 * @param {'es' | 'en'} lang
 * @param {Package[]} packages
 * @param {LicenseText[]} texts
 * @param {ReturnType<typeof readFont>} font
 */
function half(lang, packages, texts, font) {
  const w = WORDS[lang];
  const items = packages.map((p) => {
    const text = textFor(p, texts);
    const inFile = licenseOf(p.body);
    const license = text ? `<a href="#${text.id}">${esc(p.license)}</a>` : esc(p.license);
    // A note only when the file holds a license the package does not declare: "MIT AND OFL-1.1" includes MIT.
    const differs = inFile && !p.license.split(/[\s()]+/).includes(inFile) ? ` <span class="note">(${esc(w.fileSays(p.license, inFile))})</span>` : '';
    const notice = p.copyright.length ? p.copyright.map(esc).join('<br>') : esc(`${p.author || p.name} (${p.text ? w.noCopyright : w.noFile})`);
    return (
      `<li data-package="${esc(p.name)}" data-version="${esc(p.version)}" data-license="${esc(p.license)}">` +
      `<a href="https://www.npmjs.com/package/${esc(p.name)}"><strong>${esc(p.name)}</strong></a> ${esc(p.version)} · ${license}${differs}` +
      `<br><span class="note">${notice}</span></li>`
    );
  });
  return [
    `<section lang="${lang}" aria-labelledby="${lang}-title">`,
    `<h1 id="${lang}-title">${w.title}</h1>`,
    ...(w.jump ? [w.jump] : []),
    `<p>${w.intro}</p>`,
    `<h2>${w.packages}</h2>`,
    '<ul class="pkgs">',
    ...items,
    '</ul>',
    `<h2>${w.font}</h2>`,
    `<p data-font="${esc(font.name)}">${w.fontLine} <strong>${esc(font.name)}</strong> · <a href="#${font.id}">${esc(font.license)}</a><br><span class="note">${font.copyright.map(esc).join('<br>')}</span></p>`,
    `<h2>${w.texts}</h2>`,
    `<p>${w.textsLine}</p>`,
    `<p class="muted">${w.links}</p>`,
    '<p class="muted">© 2026 MORDOBO TECHNOLOGIES LLC</p>',
    '</section>',
  ].join('\n');
}

/**
 * The whole page.
 * @param {Package[]} packages
 * @param {ReturnType<typeof readFont>} font
 * @returns {string}
 */
export function renderPage(packages, font) {
  const texts = licenseTexts(packages);
  const blocks = [...texts, { id: font.id, title: `${font.name} — ${font.license}`, packages: [font.name], text: font.text.trim() }].map(
    (t) => [`<h3 id="${t.id}">${esc(t.title)}</h3>`, `<p class="note">${t.packages.map(esc).join(', ')}</p>`, `<pre>${esc(t.text)}</pre>`].join('\n'),
  );
  return [
    '<!doctype html>',
    '<html lang="es">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>TraceRoutine · Licencias de código abierto / Open-source licenses</title>',
    `<style>${STYLE}</style>`,
    '</head>',
    '<body>',
    '<!-- Written by scripts/licenses.mjs from package.json and node_modules: rerun it, do not edit by hand. -->',
    MARK,
    half('es', packages, texts, font),
    '<hr id="en">',
    half('en', packages, texts, font),
    '<hr id="texts">',
    '<section lang="en" aria-labelledby="texts-title">',
    '<h2 id="texts-title">License texts · <span lang="es">Textos de las licencias</span></h2>',
    '<p class="note">Each package\'s copyright notice is in the list above. · <span lang="es">El aviso de copyright de cada paquete está en la lista.</span></p>',
    ...blocks,
    '</section>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

function main() {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const packages = readPackages(root);
  writeFileSync(join(root, OUTPUT), renderPage(packages, readFont(root)));
  console.log(`${OUTPUT}: ${packages.length} packages and the ${FONT.name} font`);
}

/** Run as a command, not when a test imports it. */
function isMain() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isMain()) main();
