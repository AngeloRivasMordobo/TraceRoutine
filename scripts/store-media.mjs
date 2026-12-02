/**
 * TR-80: the store media drafts in store/media/, made from the app's own screens: the five main screens with a caption
 * above each, in both themes and both languages, at the App Store's two sizes and at Google Play's; and the 20-second
 * video of Month filling up day by day, as an App Preview and as an MP4 for YouTube (Google Play takes a link).
 * store/media/README.md says what each file is and how it was made. Nothing here is entered in a store.
 *
 *   node scripts/store-media.mjs screenshots   # the captioned screenshots, from the raw ones
 *   node scripts/store-media.mjs video         # the videos, from the stills in store/media/raw/month-fill/
 *   node scripts/store-media.mjs flow          # store/media/flows/month-fill.yaml, from the month the video fills
 *
 * With a QA build on a booted iOS simulator of the 6.9-inch iPhone and Maestro installed (.maestro/README.md), to take
 * the raw ones again:
 *
 *   node scripts/store-media.mjs files   --device <udid>   # the backups into the simulator's Files, and the 9:41 status bar
 *   node scripts/store-media.mjs stills  --device <udid>   # the video's stills: Month after each day's taps
 *   node scripts/store-media.mjs screens --device <udid>   # the five screens in the light theme
 *
 * (--only en|es runs one language, --theme dark|light one theme; `backups <folder>` writes the backups to a folder.
 * CHROME=/path/to/chrome when Chrome is not in /Applications.) The captions and the subtitles are in
 * store/media/copy.json. Chrome, headless, draws each image from a page at its exact pixel size, the way
 * scripts/export-icons.mjs draws the icons, and this script writes the PNG itself, with no alpha. The video is put
 * together by scripts/store-video.swift (AVFoundation), which this script compiles with swiftc and runs.
 * src/release/storeMedia.test.ts reads the files back.
 */
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { decodePng, encodePng } from './export-icons.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export const MEDIA = 'store/media';
export const COPY_FILE = `${MEDIA}/copy.json`;
export const FLOW_FILE = `${MEDIA}/flows/month-fill.yaml`;
/** Inter at the weight Nocturne sets a heading in, from the package the app loads it from (app/_layout.tsx). */
export const FONT_FILE = 'node_modules/@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf';

export const LANGS = /** @type {const} */ (['en', 'es']);
export const THEMES = /** @type {const} */ (['dark', 'light']);
/** @typedef {(typeof LANGS)[number]} Lang */
/** @typedef {(typeof THEMES)[number]} ThemeName */

/** A simulator screenshot of the 6.9-inch iPhone, and the rows its status bar takes (62 points at 3×). */
export const RAW = { width: 1320, height: 2868, statusBar: 186 };

/** The day the app is pinned to, and the month Month shows: those of the App Store set (store/app-store/screenshots/README.md). */
export const TODAY = '2026-10-20';
export const MONTH = '2026-10';

/**
 * The colours the frames are drawn in, each a token of src/ui/tokens.ts in that theme (the test compares them):
 * the ground, the caption's ink, the ring round the screenshot (the middle elevation step's), the accent of the short
 * mark and of the glow, and how strong that glow is.
 */
export const PALETTE = {
  dark: { ground: '#161826', ink: '#e9e9ed', ring: '#595d6c', mark: '#968ae0', glow: '#968ae0', glowAlpha: 0.14, shade: 0.5 },
  light: { ground: '#e4e7f5', ink: '#292b31', ring: '#9397ab', mark: '#5d5294', glow: '#f5f4ff', glowAlpha: 0.9, shade: 0.12 },
};

/**
 * @typedef {{
 *   store: 'app-store' | 'google-play';
 *   dir: string;
 *   width: number;
 *   height: number;
 *   locales: Record<Lang, string>;
 *   statusBar: boolean;
 *   margin: number;
 *   bottom: number;
 *   type: number;
 * }} ScreenshotSet
 * `statusBar`: the screenshot keeps the iPhone's status bar. `margin` and `bottom`: the ground left at each side of the
 * screenshot and under it. `type`: the caption's size. All in pixels of the file.
 */

/** @type {ScreenshotSet[]} */
export const SCREENSHOT_SETS = [
  // The App Store's 6.9-inch size, and the 6.3-inch one App Store Connect asks for: the same picture, drawn at each size.
  { store: 'app-store', dir: `${MEDIA}/app-store/screenshots-6.9`, width: 1320, height: 2868, locales: { en: 'en-US', es: 'es-MX' }, statusBar: true, margin: 144, bottom: 144, type: 104 },
  { store: 'app-store', dir: `${MEDIA}/app-store/screenshots-6.3`, width: 1206, height: 2622, locales: { en: 'en-US', es: 'es-MX' }, statusBar: true, margin: 132, bottom: 132, type: 95 },
  // Google Play: 9:16 at 1080 × 1920, without the iPhone's status bar.
  { store: 'google-play', dir: `${MEDIA}/google-play/screenshots`, width: 1080, height: 1920, locales: { en: 'en-US', es: 'es-419' }, statusBar: false, margin: 180, bottom: 110, type: 78 },
];

/**
 * @typedef {{
 *   store: 'app-store' | 'google-play';
 *   dir: string;
 *   width: number;
 *   height: number;
 *   locales: Record<Lang, string>;
 *   top: number | null;
 *   subtitleTop: number;
 *   bitrate: number;
 * }} VideoSet
 * The screen fills the frame's width. `top`: the first row of the still the frame shows, in the still's pixels; null
 * centres the frame on the still. `subtitleTop`: the row of the frame the subtitle starts at, in Month's empty lower
 * half. `bitrate`: the most the encoder may spend, in bits a second; stills that barely change take about a tenth.
 */

/** @type {VideoSet[]} */
export const VIDEO_SETS = [
  // An App Preview for the 6.9-inch iPhone: 886 × 1920, the whole screen but for 4 rows at each end.
  { store: 'app-store', dir: `${MEDIA}/app-store/preview`, width: 886, height: 1920, locales: { en: 'en-US', es: 'es-MX' }, top: null, subtitleTop: 1216, bitrate: 10_000_000 },
  // For YouTube, whose link Google Play takes: 9:16 at 1080 × 1920, the screen from under the iPhone's status bar down
  // to the tab bar, neither of them in the frame.
  { store: 'google-play', dir: `${MEDIA}/google-play/video`, width: 1080, height: 1920, locales: { en: 'en-US', es: 'es-419' }, top: 131, subtitleTop: 1373, bitrate: 10_000_000 },
];
export const VIDEO_NAME = 'month-grid.mp4';
export const FPS = 30;

/**
 * @typedef {{ id: string; raw: string; from: 'ticket' | 'listing'; caption: Record<Lang, string> }} Screen
 * @typedef {{ from: number; to: number } & Record<Lang, string>} Subtitle
 * @typedef {{ seconds: number; firstDayAt: number; secondsPerDay: number; dissolve: number; fade: number; subtitles: Subtitle[] }} VideoCopy
 * @typedef {{ screens: Screen[]; video: VideoCopy }} Copy
 */

/** @returns {Copy} */
export function readCopy() {
  return JSON.parse(readFileSync(join(ROOT, COPY_FILE), 'utf8'));
}

/** Where a screen's raw screenshot is: the App Store set's in the dark theme, this folder's in the light one. */
export function rawScreen(/** @type {Screen} */ screen, /** @type {Lang} */ lang, /** @type {ThemeName} */ theme) {
  return theme === 'dark' ? `store/app-store/screenshots/${lang === 'en' ? 'en-US' : 'es-MX'}/${screen.raw}.png` : `${MEDIA}/raw/screens-light/${lang}/${screen.raw}.png`;
}

/** Every captioned screenshot: the file, and what it is drawn from. */
export function screenshotFiles(copy = readCopy()) {
  return SCREENSHOT_SETS.flatMap((set) =>
    LANGS.flatMap((lang) => THEMES.flatMap((theme) => copy.screens.map((screen) => ({ set, lang, theme, screen, file: `${set.dir}/${set.locales[lang]}/${theme}/${screen.id}.png`, raw: rawScreen(screen, lang, theme) })))),
  );
}

/** Every video file. */
export function videoFiles() {
  return VIDEO_SETS.flatMap((set) => LANGS.map((lang) => ({ set, lang, file: `${set.dir}/${set.locales[lang]}/${VIDEO_NAME}` })));
}

/* ------------------------------------------------------------------------------------------------------------------
 * The month the video fills: the sample data's October, tapped in day by day.
 * ---------------------------------------------------------------------------------------------------------------- */

/**
 * @typedef {{ activityId: string; date: string; state: 'done' | 'min' | 'skip'; value: number | null; note: string | null; reason: string | null }} Log
 * @typedef {{ version: number; exportedAt: string; activities: { id: string; name: string; freq: Record<string, unknown> }[]; logs: Log[]; settings: Record<string, string> }} Backup
 */

/** The sample backup the App Store set was taken from, in `lang`. */
export function sampleBackup(/** @type {Lang} */ lang) {
  return `store/app-store/sample-data/sample-${lang}.json`;
}
/** @returns {Backup} */
export function readSample(/** @type {Lang} */ lang) {
  return JSON.parse(readFileSync(join(ROOT, sampleBackup(lang)), 'utf8'));
}

/**
 * Water plants in the video: every 5 days counting from the last time, on the days below, once a day late. The sample
 * has it every 3 days, and Month cuts that row's frequency short ("Every 3 days since last ti…") while the row's
 * percentage has two digits, as it does for most numbers of days; every 5 is one it shows whole in both languages:
 * store/media/README.md, "Defects of the build".
 */
export const VIDEO_PLANTS = { id: 'plants', n: 5, days: ['2026-09-27', '2026-10-02', '2026-10-07', '2026-10-13', '2026-10-18'] };
/**
 * What the App Store set logs on the day itself before it shows Month (its README, step 4): the minimum on the gym
 * and the meditation done. (It also waters the plants, which are not due that day here.)
 */
export const TODAY_LOGS = /** @type {const} */ ([
  { activityId: 'gym', state: 'min' },
  { activityId: 'meditate', state: 'done' },
]);

/**
 * The month the video ends on, as a backup: the sample's activities and logs up to yesterday, with Water plants as
 * `VIDEO_PLANTS` has it, and today's logs. No values: a tap on a day in Month logs none.
 * @param {Backup} sample
 * @returns {Backup}
 */
export function videoMonth(sample) {
  const log = (/** @type {string} */ activityId, /** @type {string} */ date, /** @type {Log['state']} */ state) => ({ activityId, date, state, value: null, note: null, reason: null });
  const logs = [
    ...sample.logs.filter((l) => l.activityId !== VIDEO_PLANTS.id && l.date < TODAY).map((l) => (l.date < `${MONTH}-01` ? l : log(l.activityId, l.date, l.state))),
    ...VIDEO_PLANTS.days.map((date) => log(VIDEO_PLANTS.id, date, 'done')),
    ...TODAY_LOGS.map((l) => log(l.activityId, TODAY, l.state)),
  ];
  const row = (/** @type {string} */ id) => sample.activities.findIndex((a) => a.id === id);
  logs.sort((a, b) => a.date.localeCompare(b.date) || row(a.activityId) - row(b.activityId));
  return { ...sample, activities: sample.activities.map((a) => (a.id === VIDEO_PLANTS.id ? { ...a, freq: { ...a.freq, n: VIDEO_PLANTS.n } } : a)), logs };
}

/** The backup the video starts from: that month with its logs left out, so Month opens on a month to fill. */
export function startBackup(/** @type {Backup} */ month) {
  return { ...month, logs: month.logs.filter((l) => l.date < `${MONTH}-01`) };
}

/** The names the backups carry in the simulator's Files: the sample, the video's finished month and the month it starts from. */
export const filesName = (/** @type {'sample' | 'month' | 'month-start'} */ kind, /** @type {string} */ lang) => `traceroutine-${kind}-${lang}.json`;

/** A tap on an empty day marks it done, a second one the minimum, a third one skipped (`nextLogState`). */
const TAPS = { done: 1, min: 2, skip: 3 };

/**
 * The taps that fill the month, day by day: for each day of it up to today, each log of the finished month on that
 * day, in the order of Month's rows. A day nothing was logged on has no step.
 * @param {Backup} month the finished month (`videoMonth`)
 * @returns {{ date: string; taps: { id: string; date: string; state: Log['state']; times: number }[] }[]}
 */
export function fillPlan(month) {
  const logs = month.logs.filter((l) => l.date >= `${MONTH}-01`);
  const row = (/** @type {string} */ id) => month.activities.findIndex((a) => a.id === id);
  const days = [...new Set(logs.map((l) => l.date))].sort();
  return days.map((date) => ({
    date,
    taps: logs
      .filter((l) => l.date === date)
      .sort((a, b) => row(a.activityId) - row(b.activityId))
      .map((l) => ({ id: l.activityId, date, state: l.state, times: TAPS[l.state] })),
  }));
}

/** A still's name: Month before any tap is day-00, then one a step. */
export const stillName = (/** @type {number} */ step) => `day-${String(step).padStart(2, '0')}`;

/** The Maestro flow that makes the plan's taps on Month and keeps a screenshot after each day's. */
export function fillFlow(/** @type {ReturnType<typeof fillPlan>} */ plan) {
  const importBackup = (/** @type {'month' | 'month-start'} */ kind) => [
    '- runFlow:',
    '    file: common/import.yaml',
    '    env:',
    `      FILE: ${filesName(kind, '${APP_LANG}')}`,
    '      IMPORT: ${IMPORT}',
    '      REPLACE: ${REPLACE}',
    '      DONE: ${DONE}',
  ];
  const openMonth = ['- tapOn:', '    id: tab-month', '- extendedWaitUntil:', '    visible:', `      id: cell-${plan[0].taps[0].id}-${plan[0].date}`, '    timeout: 15000'];
  const lines = [
    '# TR-80 · the stills of the store video: Month filling up day by day. Written by `node scripts/store-media.mjs flow`',
    '# from the month the video fills (`videoMonth` there); change that script, not this file. The app is pinned to',
    '# Tuesday 20 October 2026. Month is opened once on the finished month, then the month is imported again with its',
    '# logs left out and each day\'s cells are tapped in turn: one tap marks a day done, a second one the minimum, a third',
    '# one skipped. A screenshot is kept after each day. (Why the finished month first: store/media/README.md, "Defects',
    '# of the build".)',
    '#   APP_LANG  en or es',
    '#   READY     Today\'s date in that language: "October 20" / "20 de octubre"',
    '#   IMPORT, REPLACE, DONE  see common/import.yaml',
    '# Run it through the script, which passes these and copies the screenshots: node scripts/store-media.mjs stills',
    'appId: app.traceroutine',
    'name: Month fills up day by day',
    '---',
    '- runFlow:',
    '    file: ../../../.maestro/common/start.yaml',
    '    env:',
    `      LINK: traceroutine://qa/seed?today=${TODAY}&lang=\${APP_LANG}&data=empty`,
    '      READY: ${READY}',
    ...importBackup('month'),
    ...openMonth,
    ...importBackup('month-start'),
    ...openMonth,
    `- takeScreenshot: ${stillName(0)}`,
  ];
  plan.forEach((day, i) => {
    lines.push(`# ${day.date}`);
    for (const tap of day.taps) for (let n = 0; n < tap.times; n++) lines.push('- tapOn:', `    id: cell-${tap.id}-${tap.date}`);
    lines.push(`- takeScreenshot: ${stillName(i + 1)}`);
  });
  return `${lines.join('\n')}\n`;
}

/* ------------------------------------------------------------------------------------------------------------------
 * Drawing: a page for Chrome at the file's exact pixel size.
 * ---------------------------------------------------------------------------------------------------------------- */

const rgb = (/** @type {string} */ hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const rgba = (/** @type {string} */ hex, /** @type {number} */ alpha) => `rgba(${rgb(hex).join(',')},${alpha})`;
const escapeHtml = (/** @type {string} */ text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const px = (/** @type {number} */ n) => `${Math.round(n * 100) / 100}px`;

let fontFace = '';
/** Inter, inside the page: Chrome loads no font file from another folder into a page opened from a file. */
function font() {
  fontFace ||= `@font-face{font-family:"Inter";font-weight:500;src:url(data:font/ttf;base64,${readFileSync(join(ROOT, FONT_FILE)).toString('base64')}) format("truetype")}`;
  return fontFace;
}

/** A caption's line height, in its size, and how far above its first line the short accent mark sits. */
const LINE = 1.1;
const MARK_ABOVE = 0.42;

/**
 * Where the screenshot and its caption sit in a frame `width` × `height`: the screenshot (without its status bar, if
 * the frame leaves it out) as wide as the margins leave, above the bottom margin; the caption above it, flush with its
 * left edge, starting two lines up whether it takes one line or two, so the captions of a set start level. The card's
 * corners are rounded like a phone's screen; no device is drawn.
 * @param {{ width: number; height: number; statusBar: boolean; margin: number; bottom: number; type: number }} set
 */
export function frameLayout(set) {
  const cut = set.statusBar ? 0 : RAW.statusBar;
  const cardWidth = set.width - set.margin * 2;
  const scale = cardWidth / RAW.width;
  const cardHeight = Math.round((RAW.height - cut) * scale);
  const cardTop = set.height - set.bottom - cardHeight;
  const captionTop = cardTop - Math.round(set.type * 0.62) - Math.round(set.type * LINE * 2);
  return {
    cut,
    scale,
    card: { x: set.margin, y: cardTop, width: cardWidth, height: cardHeight, radius: Math.round(120 * scale) },
    caption: { x: set.margin, top: captionTop, width: Math.round(cardWidth * 0.86), size: set.type },
    /** The rows the caption takes at most: its mark, and two lines. */
    box: [Math.floor(captionTop - set.type * MARK_ABOVE), captionTop + Math.round(set.type * LINE * 2)],
  };
}

/** The caption's type, from the row its first line starts at, with the short accent mark above that line. */
function captionStyle(/** @type {ThemeName} */ theme, /** @type {{ x: number; top: number; width: number; size: number }} */ caption) {
  const c = PALETTE[theme];
  return [
    font(),
    `body{position:relative;font-family:"Inter";font-weight:500;-webkit-font-smoothing:antialiased}`,
    `.caption{position:absolute;left:${px(caption.x)};top:${px(caption.top)};width:${px(caption.width)};margin:0;color:${c.ink};font-size:${px(caption.size)};line-height:${LINE};letter-spacing:-0.02em;text-wrap:balance}`,
    `.mark{position:absolute;left:0;top:${px(-caption.size * MARK_ABOVE)};width:${px(caption.size * 0.62)};height:${px(Math.max(4, caption.size * 0.075))};border-radius:${px(caption.size)};background:${c.mark}}`,
  ].join('\n');
}
/** A captioned screenshot's style: the ground, with a soft glow of the accent behind the screenshot's top, the caption and the card. */
function frameStyle(/** @type {{ width: number; height: number }} */ size, /** @type {ThemeName} */ theme, /** @type {ReturnType<typeof frameLayout>} */ at) {
  const c = PALETTE[theme];
  const glow = `radial-gradient(ellipse ${px(size.width * 0.9)} ${px(size.width * 0.8)} at 78% ${px(at.card.y + at.card.width * 0.1)}, ${rgba(c.glow, c.glowAlpha)}, ${rgba(c.glow, 0)} 70%)`;
  return [
    `html,body{margin:0;padding:0;width:${px(size.width)};height:${px(size.height)};overflow:hidden;background:${c.ground}}`,
    captionStyle(theme, at.caption),
    `.ground{position:absolute;inset:0;background:${glow},${c.ground}}`,
    `.card{position:absolute;left:${px(at.card.x)};top:${px(at.card.y)};width:${px(at.card.width)};height:${px(at.card.height)};border-radius:${px(at.card.radius)};overflow:hidden;background:${c.ground};box-shadow:0 0 0 ${px(Math.max(1.5, at.scale * 2))} ${c.ring},0 ${px(at.card.width * 0.04)} ${px(at.card.width * 0.12)} rgba(0,0,0,${c.shade})}`,
    `.card img{display:block;width:${px(at.card.width)};height:auto;margin-top:${px(-at.cut * at.scale)}}`,
  ].join('\n');
}

const page = (/** @type {string} */ style, /** @type {string} */ body) => `<!doctype html><html><head><meta charset="utf-8"><style>${style}</style></head><body>${body}</body></html>`;
const captionHtml = (/** @type {string} */ text) => `<p class="caption"><span class="mark"></span>${escapeHtml(text)}</p>`;

/** The page of one captioned screenshot. */
export function screenshotPage(/** @type {ScreenshotSet} */ set, /** @type {ThemeName} */ theme, /** @type {string} */ caption, /** @type {string} */ rawFile) {
  const at = frameLayout(set);
  return page(frameStyle(set, theme, at), `<div class="ground"></div>${captionHtml(caption)}<div class="card"><img src="${pathToFileURL(rawFile).href}"></div>`);
}

/**
 * Has Chrome draw `html` at `width` × `height` pixels and returns the screenshot.
 * @param {string} html @param {number} width @param {number} height @param {string} dir @param {string} name @param {boolean} [clear] on transparency
 */
function render(html, width, height, dir, name, clear = false) {
  const file = join(dir, `${name}.html`);
  const shot = join(dir, `${name}.png`);
  writeFileSync(file, html);
  try {
    execFileSync(
      CHROME,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        `--default-background-color=${clear ? '00000000' : 'ffffffff'}`,
        '--force-device-scale-factor=1',
        '--force-color-profile=srgb',
        `--user-data-dir=${join(dir, 'chrome-profile')}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--allow-file-access-from-files',
        '--virtual-time-budget=4000',
        `--window-size=${width},${height}`,
        `--screenshot=${shot}`,
        pathToFileURL(file).href,
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  } catch (error) {
    const e = /** @type {{ stderr?: unknown; message?: string }} */ (error);
    throw new Error(`Chrome could not draw ${name} (${CHROME}; set CHROME to its path):\n${e.stderr ?? e.message}`);
  }
  const image = decodePng(readFileSync(shot));
  if (image.width !== width || image.height !== height) throw new Error(`${name}: Chrome drew ${image.width} × ${image.height}, not ${width} × ${height}`);
  return image;
}

/** An RGB PNG with no filter on its rows, as scripts/png-opaque.mjs writes one: smaller than a filtered one for a flat screen. */
function flatPng(/** @type {ReturnType<typeof decodePng>} */ { width, height, rgba }) {
  const stride = width * 3 + 1;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rgba.copy(rows, y * stride + 1 + x * 3, (y * width + x) * 4, (y * width + x) * 4 + 3);
  const chunk = (/** @type {string} */ type, /** @type {Buffer} */ data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** Writes an image as an RGB PNG, no alpha: every pixel has to be opaque. Of the two ways to write its rows, the smaller file. */
function writeOpaque(/** @type {string} */ file, /** @type {ReturnType<typeof decodePng>} */ image) {
  for (let i = 3; i < image.rgba.length; i += 4) if (image.rgba[i] !== 255) throw new Error(`${file}: a pixel is not opaque`);
  const filtered = encodePng(image, false);
  const flat = flatPng(image);
  const png = flat.length < filtered.length ? flat : filtered;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, png);
  return png.length;
}

function screenshots(/** @type {readonly Lang[]} */ langs, /** @type {readonly ThemeName[]} */ themes) {
  const copy = readCopy();
  const dir = mkdtempSync(join(tmpdir(), 'traceroutine-media-'));
  try {
    for (const shot of screenshotFiles(copy)) {
      if (!langs.includes(shot.lang) || !themes.includes(shot.theme)) continue;
      const raw = join(ROOT, shot.raw);
      const size = decodePng(readFileSync(raw));
      if (size.width !== RAW.width || size.height !== RAW.height) throw new Error(`${shot.raw}: ${size.width} × ${size.height}, not the ${RAW.width} × ${RAW.height} of a 6.9-inch screenshot`);
      const image = render(screenshotPage(shot.set, shot.theme, shot.screen.caption[shot.lang], raw), shot.set.width, shot.set.height, dir, 'shot');
      const bytes = writeOpaque(join(ROOT, shot.file), image);
      console.log(`${shot.file}: ${image.width} × ${image.height}, RGB, ${bytes} bytes`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/* ------------------------------------------------------------------------------------------------------------------
 * The video: the stills, one a day, dissolving into each other under the subtitles.
 * ---------------------------------------------------------------------------------------------------------------- */

/** The stills of a language, in order: Month before any tap, then after each day's. */
export function stillFiles(/** @type {Lang} */ lang, /** @type {number} */ steps) {
  return Array.from({ length: steps + 1 }, (_, i) => `${MEDIA}/raw/month-fill/${lang}/${stillName(i)}.png`);
}

/** The second each still starts to show at: the first from the start, then one every `secondsPerDay`. */
export function stillTimes(/** @type {VideoCopy} */ video, /** @type {number} */ steps) {
  return Array.from({ length: steps + 1 }, (_, i) => (i === 0 ? 0 : Math.round((video.firstDayAt + (i - 1) * video.secondsPerDay) * 1000) / 1000));
}

/**
 * Where the still goes in a video frame and where the subtitle is drawn: the screen fills the frame's width, and the
 * subtitle sits over Month's empty lower half, under the help line, at the screen's own left margin, so it never
 * covers a cell. It starts at the same row whether it takes one line or two.
 */
export function videoLayout(/** @type {VideoSet} */ set) {
  const scale = set.width / RAW.width;
  const rows = set.height / scale;
  const size = Math.round(set.width * 0.072);
  const captionTop = set.subtitleTop + Math.round(size * MARK_ABOVE);
  return {
    scale,
    crop: [0, set.top ?? (RAW.height - rows) / 2, RAW.width, rows],
    dest: [0, 0, set.width, set.height],
    caption: { x: Math.round(50 * scale), top: captionTop, width: Math.round(set.width * 0.8), size },
    /** The rows of the frame a subtitle takes at most: its mark, and two lines. */
    box: [set.subtitleTop, captionTop + Math.round(size * LINE * 2)],
  };
}

/** A transparent page of the frame's size with the subtitle alone, in the dark theme's ink: the video is of the dark theme. */
function subtitlePage(/** @type {VideoSet} */ set, /** @type {string} */ text) {
  const { caption } = videoLayout(set);
  const style = [`html,body{margin:0;padding:0;width:${px(set.width)};height:${px(set.height)};overflow:hidden;background:transparent}`, captionStyle('dark', caption)].join('\n');
  return page(style, captionHtml(text));
}

function video(/** @type {Lang[]} */ langs) {
  const copy = readCopy();
  const dir = mkdtempSync(join(tmpdir(), 'traceroutine-media-'));
  try {
    const tool = join(dir, 'store-video');
    execFileSync('swiftc', ['-O', join(ROOT, 'scripts/store-video.swift'), '-o', tool], { stdio: 'inherit' });
    for (const lang of langs) {
      const steps = fillPlan(videoMonth(readSample(lang))).length;
      const stills = stillFiles(lang, steps);
      const times = stillTimes(copy.video, steps);
      for (const set of VIDEO_SETS) {
        const { dest, crop } = videoLayout(set);
        /** @type {{ file: string; from: number; to: number; fade: number }[]} */
        const layers = [];
        copy.video.subtitles.forEach((sub, i) => {
          const file = join(dir, `sub-${set.store}-${lang}-${i}.png`);
          writeFileSync(file, encodePng(render(subtitlePage(set, sub[lang]), set.width, set.height, dir, 'sub', true), true));
          layers.push({ file, from: sub.from, to: sub.to, fade: copy.video.fade });
        });
        // The writer keeps a working copy beside the file it writes, and can leave it there: it writes in the
        // temporary folder, and only the finished file is copied into the repo.
        const made = join(dir, VIDEO_NAME);
        const out = join(ROOT, set.dir, set.locales[lang], VIDEO_NAME);
        const spec = {
          out: made,
          width: set.width,
          height: set.height,
          fps: FPS,
          seconds: copy.video.seconds,
          bitrate: set.bitrate,
          ground: rgb(PALETTE.dark.ground),
          dest,
          crop,
          dissolve: copy.video.dissolve,
          stills: stills.map((file, i) => ({ file: join(ROOT, file), at: times[i] })),
          layers,
        };
        const specFile = join(dir, 'spec.json');
        writeFileSync(specFile, JSON.stringify(spec));
        execFileSync(tool, [specFile], { stdio: 'inherit' });
        mkdirSync(dirname(out), { recursive: true });
        copyFileSync(made, out);
        console.log(`${set.dir}/${set.locales[lang]}/${VIDEO_NAME}: ${set.width} × ${set.height}, ${copy.video.seconds} s, ${statSync(out).size} bytes`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/* ------------------------------------------------------------------------------------------------------------------
 * The simulator: the raw screenshots and the stills, taken by Maestro from a QA build.
 * ---------------------------------------------------------------------------------------------------------------- */

/** What the flows look for on screen, in each language: the app's own strings (the test compares them). */
export const WORDS = {
  en: { READY: 'October 20', IMPORT: 'Import backup', REPLACE: 'Replace everything', DONE: 'Backup imported', READ: 'Read, .*', LAST: 'Last time: 10 min', FREQUENCY: 'Frequency' },
  es: { READY: '20 de octubre', IMPORT: 'Importar respaldo', REPLACE: 'Reemplazar todo', DONE: 'Respaldo importado', READ: 'Leer, .*', LAST: 'La última vez: 10 min', FREQUENCY: 'Frecuencia' },
};

/** The simulator's "On My iPhone" folder, which the app's file picker opens. */
function filesFolder(/** @type {string} */ device) {
  const groups = join(homedir(), 'Library/Developer/CoreSimulator/Devices', device, 'data/Containers/Shared/AppGroup');
  for (const group of readdirSync(groups)) {
    const meta = join(groups, group, '.com.apple.mobile_container_manager.metadata.plist');
    if (!existsSync(meta)) continue;
    const id = execFileSync('plutil', ['-extract', 'MCMMetadataIdentifier', 'raw', meta], { encoding: 'utf8' }).trim();
    if (id === 'group.com.apple.FileProvider.LocalStorage') return join(groups, group, 'File Provider Storage');
  }
  throw new Error(`no "On My iPhone" folder on simulator ${device}: open the Files app on it once`);
}

/** The status bar of the App Store set (its README): 9:41, full Wi-Fi and cellular bars, a full battery. */
function statusBar(/** @type {string} */ device) {
  execFileSync('xcrun', ['simctl', 'status_bar', device, 'override', '--time', '9:41', '--dataNetwork', 'wifi', '--wifiMode', 'active', '--wifiBars', '3', '--cellularMode', 'active', '--cellularBars', '4', '--batteryState', 'charged', '--batteryLevel', '100']);
}

/** The backups the flows import, by the name each carries in Files: the sample of each language, the video's finished month and the month it starts from. */
export function backups() {
  /** @type {Record<string, string>} */
  const all = {};
  const json = (/** @type {Backup} */ backup) => `${JSON.stringify(backup, null, 2)}\n`;
  for (const lang of LANGS) {
    const month = videoMonth(readSample(lang));
    all[filesName('sample', lang)] = readFileSync(join(ROOT, sampleBackup(lang)), 'utf8');
    all[filesName('month', lang)] = json(month);
    all[filesName('month-start', lang)] = json(startBackup(month));
  }
  return all;
}

/** Puts those backups into the simulator's Files, and sets its status bar. */
function files(/** @type {string} */ device) {
  const folder = filesFolder(device);
  for (const [name, text] of Object.entries(backups())) writeFileSync(join(folder, name), text);
  statusBar(device);
  console.log(`backups in ${folder}; status bar set to 9:41`);
}

/**
 * Runs a flow of store/media/flows/ on the simulator and returns the folder Maestro kept its screenshots in.
 * @param {string} device @param {string} flow @param {Record<string, string>} env @param {string} dir
 */
function maestro(device, flow, env, dir) {
  statusBar(device);
  const out = join(dir, 'maestro');
  rmSync(out, { recursive: true, force: true });
  const args = ['--device', device, 'test', '--test-output-dir', out, ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]), join(ROOT, MEDIA, 'flows', flow)];
  execFileSync('maestro', args, { stdio: 'inherit', env: { ...process.env, MAESTRO_CLI_NO_ANALYTICS: '1', MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED: 'true' } });
  const find = (/** @type {string} */ at) => {
    for (const name of readdirSync(at)) {
      const path = join(at, name);
      if (name === 'takeScreenshot') return path;
      const inside = statSync(path).isDirectory() ? find(path) : null;
      if (inside) return inside;
    }
    return null;
  };
  const shots = find(out);
  if (!shots) throw new Error(`${flow}: Maestro kept no screenshot under ${out}`);
  return shots;
}

/** Keeps a screenshot Maestro took as an RGB PNG of the 6.9-inch size, without the metadata Maestro writes into it. */
function keep(/** @type {string} */ from, /** @type {string} */ to) {
  const image = decodePng(readFileSync(from));
  if (image.width !== RAW.width || image.height !== RAW.height) throw new Error(`${from}: ${image.width} × ${image.height}; the flows run on a 6.9-inch iPhone simulator (${RAW.width} × ${RAW.height})`);
  console.log(`${to}: ${writeOpaque(join(ROOT, to), image)} bytes`);
}

function stills(/** @type {string} */ device, /** @type {Lang[]} */ langs) {
  const dir = mkdtempSync(join(tmpdir(), 'traceroutine-media-'));
  try {
    for (const lang of langs) {
      const steps = fillPlan(videoMonth(readSample(lang))).length;
      const { READY, IMPORT, REPLACE, DONE } = WORDS[lang];
      const shots = maestro(device, 'month-fill.yaml', { APP_LANG: lang, READY, IMPORT, REPLACE, DONE }, dir);
      stillFiles(lang, steps).forEach((file, i) => keep(join(shots, `${stillName(i)}.png`), file));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function screens(/** @type {string} */ device, /** @type {Lang[]} */ langs, /** @type {ThemeName} */ theme) {
  const copy = readCopy();
  const dir = mkdtempSync(join(tmpdir(), 'traceroutine-media-'));
  try {
    for (const lang of langs) {
      const shots = maestro(device, 'screens.yaml', { APP_LANG: lang, THEME: theme, ...WORDS[lang] }, dir);
      for (const screen of copy.screens) keep(join(shots, `${screen.raw}.png`), `${MEDIA}/raw/screens-${theme}/${lang}/${screen.raw}.png`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Run as a command, not when a test imports it. */
function isMain() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isMain()) {
  const [command, ...rest] = process.argv.slice(2);
  const option = (/** @type {string} */ name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
  const only = option('--only');
  const langs = LANGS.filter((l) => !only || l === only);
  const device = () => option('--device') ?? process.env.SIMULATOR ?? (() => { throw new Error('name the simulator: --device <udid> (xcrun simctl list devices booted)'); })();
  const theme = option('--theme');
  if (command === 'screenshots') screenshots(langs, THEMES.filter((name) => !theme || name === theme));
  else if (command === 'video') video([...langs]);
  else if (command === 'flow') {
    writeFileSync(join(ROOT, FLOW_FILE), fillFlow(fillPlan(videoMonth(readSample('en')))));
    console.log(FLOW_FILE);
  } else if (command === 'files') files(device());
  else if (command === 'stills') stills(device(), [...langs]);
  else if (command === 'screens') screens(device(), [...langs], theme === 'dark' ? 'dark' : 'light');
  else if (command === 'backups') {
    // The backups alone, into a folder, to put in a simulator's or a phone's Files by hand.
    const to = resolve(rest[0] ?? '.');
    mkdirSync(to, { recursive: true });
    for (const [name, text] of Object.entries(backups())) writeFileSync(join(to, name), text);
    console.log(to);
  } else {
    console.error('usage: node scripts/store-media.mjs screenshots | video | flow | files | stills | screens | backups <folder>   [--device <udid>] [--only en|es] [--theme dark|light]');
    process.exit(2);
  }
}
