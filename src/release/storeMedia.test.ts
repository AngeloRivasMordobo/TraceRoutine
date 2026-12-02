/**
 * The store media drafts (TR-80), in store/media/: the five main screens with a caption above each, in both themes and
 * both languages, at the App Store's two sizes and at Google Play's, and the 20-second video of Month filling up day
 * by day, as an App Preview and as an MP4 for YouTube. scripts/store-media.mjs makes them from the app's own screens
 * (store/media/README.md). None of it is entered in a store.
 *
 * This reads the files back: each image at its store's size with no alpha, each video in the format App Store Connect
 * gives for an App Preview, the captions and subtitles in both languages and in the product's voice, the frames'
 * colours against the tokens, and the Maestro flow that takes the video's stills against the month it fills, run on
 * Month's own grid. It does not look at the pictures: a caption cut off or a subtitle over a cell is seen by opening
 * the files, and the subtitle's place is checked only as a band of each still that holds nothing but the ground.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { decodePng } from '../../scripts/export-icons.mjs';
import {
  backups,
  COPY_FILE,
  fillFlow,
  fillPlan,
  filesName,
  FLOW_FILE,
  FPS,
  frameLayout,
  LANGS,
  MEDIA,
  MONTH,
  PALETTE,
  RAW,
  rawScreen,
  readCopy,
  readSample,
  SCREENSHOT_SETS,
  screenshotFiles,
  startBackup,
  stillFiles,
  stillTimes,
  THEMES,
  TODAY,
  VIDEO_NAME,
  VIDEO_PLANTS,
  VIDEO_SETS,
  videoFiles,
  videoLayout,
  videoMonth,
  WORDS,
} from '../../scripts/store-media.mjs';
import type { Activity, Log, LogLookup } from '../engine';
import en from '../i18n/en.json';
import es from '../i18n/es.json';
import { buildMonthGrid } from '../ui/month/gridModel';

// The tokens pick their fonts by platform; nothing else of React Native is needed here.
vi.mock('react-native', () => ({ Platform: { select: (o: Record<string, unknown>) => o.default } }));
const { accentRamp, dark, light } = await import('../ui/tokens');

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const copy = readCopy();
const STRINGS = { en, es };

/** A PNG's header: its pixel size, its colour type (2 is RGB, 6 is RGB with alpha) and its chunks. */
function pngHeader(file: string) {
  const buf = readFileSync(join(root, file));
  expect(buf.toString('latin1', 1, 4), `${file} is a PNG`).toBe('PNG');
  const chunks: string[] = [];
  for (let at = 8; at + 8 <= buf.length; at += 12 + buf.readUInt32BE(at)) chunks.push(buf.toString('latin1', at + 4, at + 8));
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), depth: buf[24], colorType: buf[25], chunks, bytes: buf.length };
}
/** No alpha channel and no transparent colour: what App Store Connect and Google Play both ask of a screenshot. */
function expectOpaque(file: string, header: ReturnType<typeof pngHeader>) {
  expect(header.colorType, `${file} is RGB, with no alpha channel`).toBe(2);
  expect(header.depth, `${file} has 8 bits a channel (a 24-bit PNG)`).toBe(8);
  expect(header.chunks, `${file} has no transparent colour`).not.toContain('tRNS');
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** A PNG's pixels, read once. */
const images = new Map<string, ReturnType<typeof decodePng>>();
function pixels(file: string) {
  if (!images.has(file)) images.set(file, decodePng(readFileSync(join(root, file))));
  return images.get(file)!;
}

describe('the store media captions and subtitles (store/media/copy.json)', () => {
  /** The three lines TR-80 gives, word for word. */
  const TICKET = ['Not everything is daily', 'Bad days count too', 'Your month at a glance'];

  it('captions five screens: Today, the frequency, the minimum, Month and Stats', () => {
    expect(copy.screens.map((s) => s.id)).toEqual(['01-today', '02-frequency', '03-minimum', '04-month', '05-stats']);
    // Each is drawn from a screenshot of the App Store set, by that set's file name.
    expect(copy.screens.map((s) => s.raw)).toEqual(['01-today', '02-frequency', '04-minimum', '05-month', '06-stats']);
  });

  it("carries the ticket's three lines word for word, and the listing's own captions for the other two screens", () => {
    expect(copy.screens.filter((s) => s.from === 'ticket').map((s) => s.caption.en)).toEqual(TICKET);
    const listing = read('store/app-store/LISTING.md');
    for (const screen of copy.screens.filter((s) => s.from === 'listing')) {
      for (const lang of LANGS) expect(listing, `LISTING.md has the caption "${screen.caption[lang]}"`).toMatch(new RegExp(`^\\d\\. ${screen.caption[lang]}$`, 'm'));
    }
  });

  it("says the ticket's lines in Spanish as the app does, where the app says them", () => {
    const caption = (line: string) => copy.screens.find((s) => s.caption.en === line)!.caption;
    // The onboarding's own titles.
    expect(en.onboarding.step1Title).toBe(TICKET[0]);
    expect(caption(TICKET[0]).es).toBe(es.onboarding.step1Title);
    expect(en.onboarding.step2Title).toBe(TICKET[1]);
    expect(caption(TICKET[1]).es).toBe(es.onboarding.step2Title);
    // The third has no string in the app; Google Play's listing says "Todo tu mes de un vistazo".
    expect(caption(TICKET[2]).es).toBe('Tu mes de un vistazo');
    expect(read('store/google-play/LISTING.md')).toContain(`Todo ${caption(TICKET[2]).es.toLowerCase()}`);
  });

  it('keeps every line short and in the product voice: no number, no emoji, nothing about Pro, prices, ads or the other platform, no jargon', () => {
    const lines = [...copy.screens.flatMap((s) => LANGS.map((lang) => s.caption[lang])), ...copy.video.subtitles.flatMap((s) => LANGS.map((lang) => s[lang]))];
    for (const line of lines) {
      expect(line.length, `"${line}" is short`).toBeLessThanOrEqual(32);
      expect(line, `"${line}" quotes no number`).not.toMatch(/\d/);
      expect(line, `"${line}" has only letters, spaces, an apostrophe or a comma`).toMatch(/^[\p{L} ',]+$/u);
      expect(line, `"${line}" sells nothing and names no platform`).not.toMatch(/\b(pro|premium|free|gratis|price|precio|plan|plans|planes|ads?|anuncios?|android|iphone|ios|google|apple)\b/i);
      expect(line, `"${line}" has no jargon`).not.toMatch(/anchor|relative|ancla|relativ/i);
    }
  });

  it('subtitles the video with captions of the set only, one after another, to the end', () => {
    const { subtitles, seconds, fade } = copy.video;
    for (const sub of subtitles) {
      const screen = copy.screens.find((s) => s.caption.en === sub.en);
      expect(screen, `"${sub.en}" is a caption of the set`).toBeDefined();
      expect(sub.es).toBe(screen!.caption.es);
      expect(sub.to - sub.from, `"${sub.en}" stays long enough to read`).toBeGreaterThanOrEqual(3 + 2 * fade);
    }
    for (let i = 1; i < subtitles.length; i++) expect(subtitles[i].from, 'one subtitle at a time').toBeGreaterThanOrEqual(subtitles[i - 1].to);
    expect(subtitles[0].from).toBeGreaterThanOrEqual(0);
    expect(subtitles.at(-1)!.to).toBe(seconds);
  });
});

describe('the captioned screenshots (store/media/app-store, store/media/google-play)', () => {
  const files = screenshotFiles(copy);

  it('are five screens in each theme and each language, at 1320 × 2868, 1206 × 2622 and 1080 × 1920', () => {
    expect(SCREENSHOT_SETS.map((set) => [set.store, set.width, set.height])).toEqual([
      ['app-store', 1320, 2868],
      ['app-store', 1206, 2622],
      ['google-play', 1080, 1920],
    ]);
    expect(files).toHaveLength(SCREENSHOT_SETS.length * LANGS.length * THEMES.length * 5);
    for (const set of SCREENSHOT_SETS) {
      // The locales' folders, a folder a theme, and in each the five files and nothing else.
      expect(readdirSync(join(root, set.dir)).sort()).toEqual(Object.values(set.locales).sort());
      for (const locale of Object.values(set.locales)) {
        expect(readdirSync(join(root, set.dir, locale)).sort()).toEqual([...THEMES].sort());
        for (const theme of THEMES) expect(readdirSync(join(root, set.dir, locale, theme)).sort()).toEqual(copy.screens.map((s) => `${s.id}.png`));
      }
    }
  });

  it('each have their set’s pixel size and no alpha', () => {
    for (const { file, set } of files) {
      const header = pngHeader(file);
      expect([header.width, header.height], file).toEqual([set.width, set.height]);
      expectOpaque(file, header);
    }
  });

  it('fit what each store takes: 1 to 10 a size on the App Store; 2 to 8 on Google Play, under 8 MB, 9:16 at 1080 pixels or more', () => {
    // App Store Connect, "Screenshot specifications" (read 2026-12-02): 1320 × 2868 for the 6.9-inch display,
    // 1206 × 2622 for the 6.3-inch one, 1 to 10 screenshots, no alpha.
    // Google Play, "Add preview assets" (read 2026-12-02): 2 to 8 phone screenshots, JPEG or 24-bit PNG with no alpha,
    // each side from 320 to 3,840 pixels, the long side at most 2.3 times the short one, up to 8 MB; and, to be
    // featured, four or more at 1080 pixels or more, 9:16 when in portrait.
    for (const set of SCREENSHOT_SETS) {
      const perFolder = copy.screens.length;
      if (set.store === 'app-store') {
        expect(perFolder).toBeGreaterThanOrEqual(1);
        expect(perFolder).toBeLessThanOrEqual(10);
        continue;
      }
      expect(perFolder).toBeGreaterThanOrEqual(4);
      expect(perFolder).toBeLessThanOrEqual(8);
      expect(Math.min(set.width, set.height)).toBeGreaterThanOrEqual(1080);
      expect(Math.max(set.width, set.height)).toBeLessThanOrEqual(3840);
      expect(set.width * 16).toBe(set.height * 9);
      expect(set.height / set.width).toBeLessThanOrEqual(2.3);
      for (const shot of files.filter((f) => f.set === set)) expect(statSync(join(root, shot.file)).size, shot.file).toBeLessThan(8 * 1024 * 1024);
    }
  });

  it('are drawn from 6.9-inch screenshots of the app: the App Store set’s in the dark theme, store/media/raw/ in the light one', () => {
    for (const lang of LANGS) {
      for (const screen of copy.screens) {
        expect(rawScreen(screen, lang, 'dark')).toBe(`store/app-store/screenshots/${lang === 'en' ? 'en-US' : 'es-MX'}/${screen.raw}.png`);
        expect(rawScreen(screen, lang, 'light')).toBe(`${MEDIA}/raw/screens-light/${lang}/${screen.raw}.png`);
        expect(readdirSync(join(root, MEDIA, 'raw/screens-light', lang)).sort()).toEqual(copy.screens.map((s) => `${s.raw}.png`).sort());
        for (const theme of THEMES) {
          const file = rawScreen(screen, lang, theme);
          const header = pngHeader(file);
          expect([header.width, header.height], file).toEqual([RAW.width, RAW.height]);
          expectOpaque(file, header);
        }
      }
    }
  });

  it('keep the caption above the screenshot, the screenshot whole inside the frame, and on Google Play the caption within a fifth of the image', () => {
    for (const set of SCREENSHOT_SETS) {
      const at = frameLayout(set);
      // The whole screen, at one scale, without the iPhone's status bar where the frame leaves it out.
      expect(at.cut).toBe(set.statusBar ? 0 : RAW.statusBar);
      expect(at.card.height).toBe(Math.round((RAW.height - at.cut) * at.scale));
      expect(at.card.x).toBeGreaterThan(0);
      expect(at.card.x + at.card.width).toBeLessThan(set.width);
      expect(at.card.y + at.card.height).toBeLessThan(set.height);
      // Two lines of the caption, and its mark, fit above the screenshot, clear of the frame's top.
      expect(at.box[0], `${set.dir}: the caption starts inside the frame`).toBeGreaterThan(at.caption.size);
      expect(at.box[1]).toBeLessThan(at.card.y);
      expect(at.caption.x + at.caption.width).toBeLessThanOrEqual(at.card.x + at.card.width);
      // Google Play: "Taglines should not take up more than 20% of the image".
      if (set.store === 'google-play') expect(at.card.y / set.height).toBeLessThanOrEqual(0.2);
    }
  });

  it('are drawn in the tokens’ colours, and the ground of each file is its theme’s', () => {
    expect(PALETTE.dark).toMatchObject({ ground: dark.bg, ink: dark.text, ring: dark.lineMid, mark: accentRamp[500], glow: accentRamp[500] });
    expect(PALETTE.light).toMatchObject({ ground: light.bg, ink: light.text, ring: light.lineMid, mark: light.accent, glow: accentRamp[100] });
    // One file a set and a theme, read whole: the corner the glow does not reach is the ground itself.
    for (const set of SCREENSHOT_SETS) {
      for (const theme of THEMES) {
        const shot = files.find((f) => f.set === set && f.theme === theme && f.lang === 'en' && f.screen.id === '04-month')!;
        const image = pixels(shot.file);
        const at = ((image.height - 3) * image.width + 2) * 4;
        expect([image.rgba[at], image.rgba[at + 1], image.rgba[at + 2]], shot.file).toEqual(rgb(PALETTE[theme].ground));
      }
    }
  });
});

describe('the month the video fills (scripts/store-media.mjs)', () => {
  const grid = (activities: Activity[], logs: Log[]) => {
    const states = new Map(logs.map((l) => [`${l.activityId}|${l.date}`, l.state]));
    const lookup: LogLookup = (id, date) => states.get(`${id}|${date}`) ?? null;
    const [year, month] = MONTH.split('-').map(Number);
    return buildMonthGrid(activities, year, month, TODAY, lookup);
  };

  it('is the sample’s month with Water plants every 5 days counting from the last time, which Month shows whole', () => {
    for (const lang of LANGS) {
      const sample = readSample(lang);
      const month = videoMonth(sample);
      expect(month.activities.map((a) => a.id)).toEqual(sample.activities.map((a) => a.id));
      const plants = month.activities.find((a) => a.id === VIDEO_PLANTS.id)!;
      expect(plants.freq).toEqual({ type: 'everyN', n: 5, anchor: 'relative' });
      // Every other activity as the sample has it, and its logs up to yesterday, with no value: a tap logs none.
      for (const activity of sample.activities.filter((a) => a.id !== VIDEO_PLANTS.id)) {
        expect(month.activities.find((a) => a.id === activity.id)).toEqual(activity);
        const days = (logs: typeof sample.logs) => logs.filter((l) => l.activityId === activity.id && l.date < TODAY).map((l) => `${l.date} ${l.state}`);
        expect(days(month.logs)).toEqual(days(sample.logs));
      }
      expect(month.logs.filter((l) => l.date >= `${MONTH}-01`).every((l) => l.value === null && l.note === null)).toBe(true);
      expect(startBackup(month).logs.every((l) => l.date < `${MONTH}-01`)).toBe(true);
    }
  });

  it('is filled by taps Month takes, a day at a time, and ends as the finished month', () => {
    for (const lang of LANGS) {
      const month = videoMonth(readSample(lang));
      const activities = month.activities as unknown as Activity[];
      const plan = fillPlan(month);
      let logs = startBackup(month).logs as unknown as Log[];
      const finished = grid(activities, month.logs as unknown as Log[]);
      expect(plan.map((day) => day.date)).toEqual([...plan.map((day) => day.date)].sort());
      expect(plan.at(-1)!.date).toBe(TODAY);
      let before = grid(activities, logs).overall.pct ?? 0;
      for (const day of plan) {
        for (const tap of day.taps) {
          const row = grid(activities, logs).rows.find((r) => r.activity.id === tap.id)!;
          const cell = row.cells.find((c) => c.date === tap.date)!;
          expect(cell.editable, `${lang}: ${tap.id} on ${tap.date} takes a tap`).toBe(true);
          // One tap marks an empty day done, a second one the minimum, a third one skipped.
          expect(tap.times).toBe({ done: 1, min: 2, skip: 3 }[tap.state]);
          logs = [...logs, { activityId: tap.id, date: tap.date, state: tap.state, value: null, note: null, reason: null } as unknown as Log];
        }
        // The month's number only goes up, and never past the finished month's: the flow opens Month on the finished
        // month first, so that the bar, which keeps its first width, is cut to each day's (the README's defects).
        const now = grid(activities, logs).overall.pct ?? 0;
        expect(now).toBeGreaterThanOrEqual(before);
        expect(now).toBeLessThanOrEqual(finished.overall.pct ?? 0);
        before = now;
      }
      const states = (g: ReturnType<typeof grid>) => g.rows.map((r) => r.cells.map((c) => c.state));
      expect(states(grid(activities, logs))).toEqual(states(finished));
    }
  });

  it('is tapped by the committed flow, which the script writes, the same in both languages', () => {
    const plan = fillPlan(videoMonth(readSample('en')));
    expect(fillPlan(videoMonth(readSample('es')))).toEqual(plan);
    expect(read(FLOW_FILE), `${FLOW_FILE} is what "node scripts/store-media.mjs flow" writes`).toBe(fillFlow(plan));
    const steps = parse(read(FLOW_FILE).split('\n---\n')[1]) as Record<string, unknown>[];
    const taps = steps.filter((s) => 'tapOn' in s && String((s.tapOn as { id: string }).id).startsWith('cell-'));
    expect(taps).toHaveLength(plan.reduce((n, day) => n + day.taps.reduce((m, tap) => m + tap.times, 0), 0));
    expect(steps.filter((s) => 'takeScreenshot' in s).map((s) => s.takeScreenshot)).toEqual(stillFiles('en', plan.length).map((f) => f.split('/').at(-1)!.replace('.png', '')));
  });

  it('comes from backups a build takes: the sample, the finished month and the month to fill, in each language', () => {
    const all = backups();
    expect(Object.keys(all).sort()).toEqual(LANGS.flatMap((lang) => (['sample', 'month', 'month-start'] as const).map((kind) => filesName(kind, lang))).sort());
    for (const lang of LANGS) {
      expect(all[filesName('sample', lang)]).toBe(read(`store/app-store/sample-data/sample-${lang}.json`));
      expect(JSON.parse(all[filesName('month', lang)])).toEqual(videoMonth(readSample(lang)));
    }
  });
});

describe('the Maestro flows of the store media (store/media/flows)', () => {
  const flows = ['month-fill.yaml', 'screens.yaml', 'common/import.yaml'];
  const steps = (file: string) => parse(read(`${MEDIA}/flows/${file}`).split('\n---\n')[1]) as unknown[];

  it('are kept out of .maestro, whose flows the end-to-end test reads and CI runs', () => {
    expect(readdirSync(join(root, MEDIA, 'flows')).sort()).toEqual(['common', 'month-fill.yaml', 'screens.yaml']);
    expect(readdirSync(join(root, MEDIA, 'flows/common'))).toEqual(['import.yaml']);
    for (const file of flows) expect(existsSync(join(root, '.maestro', file))).toBe(false);
  });

  it('start as the end-to-end flows do, from the QA link, on the day of the App Store set', () => {
    for (const file of ['month-fill.yaml', 'screens.yaml']) {
      const [first] = steps(file) as { runFlow: { file: string; env: Record<string, string> } }[];
      expect(first.runFlow.file).toBe('../../../.maestro/common/start.yaml');
      expect(existsSync(join(root, '.maestro/common/start.yaml'))).toBe(true);
      expect(first.runFlow.env.LINK).toBe(`traceroutine://qa/seed?today=${TODAY}&lang=\${APP_LANG}&data=empty`);
    }
    expect(read('store/app-store/screenshots/README.md')).toContain(`traceroutine://qa/seed?today=${TODAY}&lang=en&data=empty`);
  });

  it('tap controls by ids the app gives them', () => {
    /** Each id a flow uses, as a pattern, with the file that sets it and the text it is set by there. */
    const IDS: [RegExp, string, string][] = [
      [/^tab-(today|month|stats|settings)$/, 'app/(tabs)/_layout.tsx', "tabBarButtonTestID: `tab-${slot === 'index' ? 'today' : slot}`"],
      [/^cell-[a-z]+-\d{4}-\d{2}-\d{2}$/, 'src/ui/month/MonthGrid.tsx', 'testID={`cell-${'],
      [/^check-[a-z]+$/, 'app/(tabs)/index.tsx', 'testID={`check-${a.id}`}'],
      [/^log-confirm$/, 'src/ui/LogSheet.tsx', 'testID="log-confirm"'],
      [/^settings-theme-\$\{THEME\}$/, 'app/(tabs)/settings.tsx', 'testID="settings-theme"'],
      [/^editor-name$/, 'app/editor.tsx', 'testID="editor-name"'],
      // The system's file picker names a file "<name>, json".
      [/^\$\{FILE\}, json$/, 'src/data/files.ts', 'getDocumentAsync'],
    ];
    const ids = (node: unknown): string[] =>
      Array.isArray(node) ? node.flatMap(ids) : node && typeof node === 'object' ? Object.entries(node).flatMap(([key, value]) => (key === 'id' && typeof value === 'string' ? [value] : ids(value))) : [];
    // One id is nobody's, on purpose: screens.yaml waits on it for three seconds, in a step that is allowed to fail.
    const NOBODY = 'nothing-has-this-id';
    const wait = (steps('screens.yaml') as Record<string, { visible?: { id?: string }; optional?: boolean }>[]).find((s) => s.extendedWaitUntil?.visible?.id === NOBODY);
    expect(wait?.extendedWaitUntil.optional).toBe(true);
    for (const file of flows) {
      for (const id of new Set(ids(steps(file)))) {
        if (id === NOBODY) continue;
        const known = IDS.find(([pattern]) => pattern.test(id));
        expect(known, `${file}: "${id}" is an id the app sets`).toBeDefined();
        expect(read(known![1]), `${known![1]} sets "${id}"`).toContain(known![2]);
      }
    }
    // The ids of the sample's activities.
    const sample = readSample('en').activities.map((a) => a.id);
    for (const id of new Set(ids(steps('month-fill.yaml')).concat(ids(steps('screens.yaml'))))) {
      const activity = /^(?:cell|check)-([a-z]+)/.exec(id)?.[1];
      if (activity) expect(sample, `"${id}" names an activity of the sample`).toContain(activity);
    }
  });

  it('look for the app’s own words, in each language', () => {
    for (const lang of LANGS) {
      const s = STRINGS[lang];
      expect(WORDS[lang]).toEqual({
        READY: lang === 'en' ? 'October 20' : '20 de octubre',
        IMPORT: s.settings.backupImport,
        REPLACE: s.settings.importReplace,
        DONE: s.settings.importDone,
        READ: `${readSample(lang).activities.find((a) => a.id === 'read')!.name}, .*`,
        LAST: s.today.lastValue.replace('{value}', '10 min'),
        FREQUENCY: s.editor.frequency,
      });
    }
  });
});

describe('the video of Month filling up (store/media/*/…/month-grid.mp4)', () => {
  const steps = fillPlan(videoMonth(readSample('en'))).length;

  it('is made from a still of Month after each day’s taps, in each language, as the simulator took them', () => {
    for (const lang of LANGS) {
      const stills = stillFiles(lang, steps);
      expect(readdirSync(join(root, MEDIA, 'raw/month-fill', lang)).sort()).toEqual(stills.map((f) => f.split('/').at(-1)));
      for (const file of stills) {
        const header = pngHeader(file);
        expect([header.width, header.height], file).toEqual([RAW.width, RAW.height]);
        expectOpaque(file, header);
      }
    }
  });

  it('lasts 20 seconds, shows the empty month first, then a day at a time without hurry, and holds the finished month', () => {
    const { seconds, firstDayAt, secondsPerDay, dissolve } = copy.video;
    // An App Preview is 15 to 30 seconds long; Google Play plays the first 30 seconds of a video.
    expect(seconds).toBe(20);
    const times = stillTimes(copy.video, steps);
    expect(times).toHaveLength(steps + 1);
    expect(times[0]).toBe(0);
    expect(times[1]).toBe(firstDayAt);
    expect(firstDayAt).toBeGreaterThanOrEqual(1.5);
    // Each day comes in over a dissolve and then stays at least as long again.
    expect(dissolve).toBeGreaterThanOrEqual(0.25);
    expect(secondsPerDay).toBeGreaterThanOrEqual(dissolve * 2);
    for (let i = 2; i < times.length; i++) expect(times[i] - times[i - 1]).toBeCloseTo(secondsPerDay, 5);
    expect(seconds - times.at(-1)! - dissolve, 'the finished month stays').toBeGreaterThanOrEqual(3);
  });

  it('fills the frame with the screen: the whole of it on the App Store, from under the status bar down to the tab bar for Google Play', () => {
    const [appStore, play] = VIDEO_SETS;
    expect(VIDEO_SETS.map((set) => set.store)).toEqual(['app-store', 'google-play']);
    for (const set of VIDEO_SETS) {
      const { crop, dest, scale } = videoLayout(set);
      expect(dest).toEqual([0, 0, set.width, set.height]);
      expect(crop[0]).toBe(0);
      expect(crop[2]).toBe(RAW.width);
      // One scale both ways: nothing is stretched.
      expect(crop[3] * scale).toBeCloseTo(set.height, 6);
      expect(crop[1] + crop[3]).toBeLessThanOrEqual(RAW.height);
    }
    // An App Preview shows the app's screen as it is: 4 rows of 2868 are cut at each end, none with anything on it.
    expect(videoLayout(appStore).crop[1]).toBeLessThan(4);
    // Google Play's 9:16 is shorter. Its frame starts under the iPhone's clock and ends above the tab bar, and both of
    // its edges cross nothing: the rows next to them hold only the ground.
    const { crop } = videoLayout(play);
    const ground = rgb(dark.bg);
    for (const lang of LANGS) {
      for (const file of [stillFiles(lang, steps)[0], stillFiles(lang, steps).at(-1)!]) {
        const image = pixels(file);
        const flat = (from: number, to: number) => {
          for (let y = Math.floor(from); y < to; y++) {
            for (let x = 0; x < image.width; x += 3) {
              const p = (y * image.width + x) * 4;
              if (image.rgba[p] !== ground[0] || image.rgba[p + 1] !== ground[1] || image.rgba[p + 2] !== ground[2]) return false;
            }
          }
          return true;
        };
        expect(flat(crop[1] - 8, crop[1] + 40), `${file}: the frame's top edge crosses nothing`).toBe(true);
        expect(flat(crop[1] + crop[3] - 40, crop[1] + crop[3] + 8), `${file}: the frame's bottom edge crosses nothing`).toBe(true);
        // What is left out is the status bar and the tab bar, and Month's own content is all inside.
        expect(flat(0, crop[1]), `${file}: the status bar is above the frame`).toBe(false);
        expect(flat(crop[1] + crop[3], RAW.height), `${file}: the tab bar is under the frame`).toBe(false);
      }
    }
  });

  it('draws the subtitle where Month is empty, at the app’s left margin, never over a cell', () => {
    const ground = rgb(dark.bg);
    for (const set of VIDEO_SETS) {
      const { box, caption, crop, scale } = videoLayout(set);
      // Large enough to read on a phone, and inside the frame.
      expect(caption.size / set.width).toBeGreaterThanOrEqual(0.06);
      expect(caption.x).toBeGreaterThanOrEqual(Math.floor(50 * scale));
      expect(caption.x + caption.width).toBeLessThanOrEqual(set.width - caption.x);
      expect(box[1]).toBeLessThan(set.height * 0.9);
      // The rows of the still the subtitle is drawn over, two lines and its mark: nothing but the ground, in the
      // empty month and in the finished one, in both languages.
      const top = Math.floor(box[0] / scale + crop[1]) - 12;
      const bottom = Math.ceil(box[1] / scale + crop[1]) + 12;
      expect(bottom - top).toBeGreaterThan(200);
      for (const lang of LANGS) {
        for (const file of [stillFiles(lang, steps)[0], stillFiles(lang, steps).at(-1)!]) {
          const image = pixels(file);
          for (let y = top; y < bottom; y += 5) {
            for (let x = 0; x < image.width; x += 5) {
              const p = (y * image.width + x) * 4;
              if (image.rgba[p] !== ground[0] || image.rgba[p + 1] !== ground[1] || image.rgba[p + 2] !== ground[2]) throw new Error(`${file}: Month draws something at ${x}, ${y}, under the ${set.store} subtitle`);
            }
          }
        }
      }
    }
  });

  /** The boxes of an MP4 between two offsets. */
  type Box = { type: string; body: number; end: number };
  function boxes(buf: Buffer, from: number, to: number): Box[] {
    const out: Box[] = [];
    for (let at = from; at + 8 <= to; ) {
      // A size of 1 says the real one follows the type, in 64 bits: the box of the pictures is written that way.
      const wide = buf.readUInt32BE(at) === 1;
      const size = wide ? Number(buf.readBigUInt64BE(at + 8)) : buf.readUInt32BE(at);
      if (size < 8) throw new Error(`a box of ${size} bytes at ${at}`);
      out.push({ type: buf.toString('latin1', at + 4, at + 8), body: at + (wide ? 16 : 8), end: at + size });
      at += size;
    }
    return out;
  }
  const inside = (buf: Buffer, parent: Box, ...path: string[]): Box => {
    let box = parent;
    for (const type of path) {
      const next = boxes(buf, box.body, box.end).find((b) => b.type === type);
      if (!next) throw new Error(`no ${type} box in ${box.type}`);
      box = next;
    }
    return box;
  };

  it('is an MP4 a store takes: H.264 High Profile up to Level 4.0 at 30 frames a second, BT.709, with a stereo AAC track, 20 seconds, under 10 MB', () => {
    // App Store Connect, "App preview specifications" (read 2026-12-02): 15 to 30 seconds, up to 500 MB, .mov, .m4v
    // or .mp4; H.264 up to High Profile Level 4.0, progressive, at most 30 frames a second; stereo AAC at 256 kbps,
    // 44.1 or 48 kHz; 886 × 1920 in portrait for the 6.9-inch and 6.3-inch iPhones.
    expect(VIDEO_SETS.map((set) => [set.store, set.width, set.height])).toEqual([
      ['app-store', 886, 1920],
      ['google-play', 1080, 1920],
    ]);
    const files = videoFiles();
    expect(files).toHaveLength(VIDEO_SETS.length * LANGS.length);
    // A folder a locale, and in each the one file: the writer's working copies are not kept.
    for (const set of VIDEO_SETS) {
      expect(readdirSync(join(root, set.dir)).sort()).toEqual(Object.values(set.locales).sort());
      for (const locale of Object.values(set.locales)) expect(readdirSync(join(root, set.dir, locale))).toEqual([VIDEO_NAME]);
    }
    for (const { file, set } of files) {
      expect(file.endsWith(`/${VIDEO_NAME}`)).toBe(true);
      const buf = readFileSync(join(root, file));
      // The repo keeps no video over 10 MB.
      expect(buf.length, `${file} is under 10 MB`).toBeLessThan(10 * 1024 * 1024);
      const top = boxes(buf, 0, buf.length);
      expect(top[0].type).toBe('ftyp');
      const moov = top.find((b) => b.type === 'moov')!;
      // The index before the pictures, so a player starts at once.
      expect(top.findIndex((b) => b.type === 'moov')).toBeLessThan(top.findIndex((b) => b.type === 'mdat'));
      const tracks = boxes(buf, moov.body, moov.end).filter((b) => b.type === 'trak');
      const kind = (trak: Box) => buf.toString('latin1', inside(buf, trak, 'mdia', 'hdlr').body + 8, inside(buf, trak, 'mdia', 'hdlr').body + 12);
      expect(tracks.map(kind).sort()).toEqual(['soun', 'vide']);

      const video = tracks.find((t) => kind(t) === 'vide')!;
      const mdhd = inside(buf, video, 'mdia', 'mdhd');
      expect(buf[mdhd.body], 'a 32-bit media header').toBe(0);
      const timescale = buf.readUInt32BE(mdhd.body + 12);
      const duration = buf.readUInt32BE(mdhd.body + 16);
      expect(duration / timescale, `${file} lasts ${copy.video.seconds} s`).toBeCloseTo(copy.video.seconds, 3);
      expect(duration / timescale).toBeGreaterThanOrEqual(15);
      expect(duration / timescale).toBeLessThanOrEqual(30);
      const stbl = inside(buf, video, 'mdia', 'minf', 'stbl');
      // One run of frames, each as long as the next: a constant 30 frames a second.
      const stts = inside(buf, stbl, 'stts');
      expect(buf.readUInt32BE(stts.body + 4), `${file}: one frame duration`).toBe(1);
      expect(buf.readUInt32BE(stts.body + 8)).toBe(copy.video.seconds * FPS);
      expect(timescale / buf.readUInt32BE(stts.body + 12)).toBe(FPS);
      // No frame shown out of the order it is stored in.
      expect(boxes(buf, stbl.body, stbl.end).map((b) => b.type)).not.toContain('ctts');
      const entry = boxes(buf, inside(buf, stbl, 'stsd').body + 8, inside(buf, stbl, 'stsd').end)[0];
      expect(entry.type).toBe('avc1');
      expect([buf.readUInt16BE(entry.body + 24), buf.readUInt16BE(entry.body + 26)], `${file}: pixel size`).toEqual([set.width, set.height]);
      const config = boxes(buf, entry.body + 78, entry.end);
      const avcC = config.find((b) => b.type === 'avcC')!;
      expect(buf[avcC.body + 1], `${file}: High Profile`).toBe(100);
      expect(buf[avcC.body + 3], `${file}: Level 4.0 at most`).toBeLessThanOrEqual(40);
      const colr = config.find((b) => b.type === 'colr')!;
      expect(buf.toString('latin1', colr.body, colr.body + 4)).toMatch(/^ncl[cx]$/);
      expect([buf.readUInt16BE(colr.body + 4), buf.readUInt16BE(colr.body + 6), buf.readUInt16BE(colr.body + 8)], `${file}: BT.709`).toEqual([1, 1, 1]);

      const audio = tracks.find((t) => kind(t) === 'soun')!;
      const sound = boxes(buf, inside(buf, audio, 'mdia', 'minf', 'stbl', 'stsd').body + 8, inside(buf, audio, 'mdia', 'minf', 'stbl', 'stsd').end)[0];
      expect(sound.type).toBe('mp4a');
      expect(buf.readUInt16BE(sound.body + 16), `${file}: stereo`).toBe(2);
      expect(buf.readUInt32BE(sound.body + 24) >>> 16, `${file}: 44.1 kHz`).toBe(44100);
    }
  });
});

describe('store/media/README.md', () => {
  const readme = read(`${MEDIA}/README.md`);

  it('says none of it is entered, and names every folder and file it describes', () => {
    expect(readme).toMatch(/drafts?/i);
    expect(readme).toMatch(/not (?:in|entered in) App Store Connect or (?:in )?Play Console|None of (?:it|this) is entered/i);
    for (const set of [...SCREENSHOT_SETS, ...VIDEO_SETS]) expect(readme, `the README names ${set.dir}`).toContain(`${set.dir.replace(`${MEDIA}/`, '')}/`);
    for (const screen of copy.screens) {
      expect(readme, `the README lists ${screen.id}.png`).toContain(`\`${screen.id}.png\``);
      for (const lang of LANGS) expect(readme, `the README has the caption "${screen.caption[lang]}"`).toContain(screen.caption[lang]);
    }
    expect(readme).toContain(`\`${VIDEO_NAME}\``);
    // Every path it gives from the repo's root exists.
    for (const [, path] of readme.matchAll(/`((?:store|scripts|src|docs|\.maestro)\/[^`*<>{} ]+)`/g)) expect(existsSync(join(root, path)), `${path}, named in the README, exists`).toBe(true);
  });

  it('gives the commands that make each of them again', () => {
    for (const command of ['screenshots', 'video', 'flow', 'files', 'stills', 'screens']) expect(readme, `node scripts/store-media.mjs ${command}`).toContain(`node scripts/store-media.mjs ${command}`);
  });

  it('carries no device identifier, and neither do the flows or the captions', () => {
    for (const file of [`${MEDIA}/README.md`, COPY_FILE, FLOW_FILE, `${MEDIA}/flows/screens.yaml`, `${MEDIA}/flows/common/import.yaml`, 'scripts/store-media.mjs', 'scripts/store-video.swift']) {
      expect(read(file), `${file}: a UUID looks like a simulator's or a device's identifier`).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
      expect(read(file), `${file}: a path into someone's home folder`).not.toMatch(/\/Users\/[a-z]/i);
    }
  });
});
