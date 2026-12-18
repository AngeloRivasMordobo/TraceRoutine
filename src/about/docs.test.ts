/**
 * The process docs say what the code and the board do. docs/metrics.md (TR-89) defines every success metric from the
 * events src/analytics really sends, with the properties it lets through, so a renamed event or a dropped property
 * fails here before a dashboard silently counts nothing. docs/backlog.md records TR-90's seven design decisions with
 * their owner, date and evidence that still exists, and no doc waits for the interviews TR-85 closed as superseded.
 * docs/how-we-work.md (TR-83) keeps the roles, the Kanban flow, the sizes and the definition of done the owner decided,
 * with commands package.json really has. docs/RELEASE-IOS.md tells device QA what each change of the code does (§0),
 * so where a row states a rule a tester checks by hand, the rule is run here against it. No doc says an import keeps
 * at most 5 activities active, which a Merge onto a phone already over the limit does not do (TR-161).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALLOWED_PROPS, type EventName } from '../analytics';
import { analyticsAllowed } from '../analytics/policy';
import type { Activity, Log, LogLookup } from '../engine';
import { monthStats } from '../stats/statsModel';
import { FREE_ACTIVE_LIMIT, importWithinLimit, isActive, showsPro } from '../store/limits';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string) => readFileSync(join(root, path), 'utf8');
/** A daily activity logged with a check, from Monday 2 November 2026. */
const daily = (id: string, extra: Partial<Activity> = {}): Activity => ({ id, name: id, icon: 'book', color: 'accent', record: 'check', start: '2026-11-02', end: null, freq: { type: 'daily' }, ...extra });

/** The rows of the first Markdown table after `heading`, split into cells. */
function tableAfter(md: string, heading: string): string[][] {
  const at = md.indexOf(`\n${heading}\n`);
  expect(at, `no "${heading}" heading`).toBeGreaterThan(-1);
  const lines = md.slice(at + heading.length + 2).split('\n');
  const start = lines.findIndex((l) => l.startsWith('|'));
  const rows: string[][] = [];
  for (const line of lines.slice(start)) {
    if (!line.startsWith('|')) break;
    rows.push(line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim()));
  }
  return rows.slice(2); // header and separator
}
const ticks = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

describe('success metrics (docs/metrics.md, TR-89)', () => {
  const doc = read('docs/metrics.md');
  const events = Object.keys(ALLOWED_PROPS) as EventName[];
  /** Sent with every event: the snapshot of src/analytics/watch.ts and the platform PostHog registers. */
  const SUPER = ['active_activities', 'frequency_types', 'lang', 'theme', 'reminders_enabled', 'platform'];
  /** Events a metric names before the code has them; the doc says they do not exist yet. None since `share_month` (TR-92). */
  const FUTURE: string[] = [];

  it('lists every event the app defines, with only the properties sanitize() lets through', () => {
    const rows = tableAfter(doc, '## The events');
    const listed = rows.map((row) => ticks(row[0])[0]);
    expect([...listed].sort()).toEqual([...events].sort());
    for (const row of rows) {
      const event = ticks(row[0])[0] as EventName;
      expect(ticks(row[1]).sort(), `${event}: the properties ALLOWED_PROPS lets through`).toEqual([...ALLOWED_PROPS[event]].sort());
      if (!ALLOWED_PROPS[event].length) expect(row[1], event).toBe('none');
    }
  });

  it('reads only events, properties and super properties the code has', () => {
    const props = new Set(Object.values(ALLOWED_PROPS).flat());
    // snake_case names in backticks are events or properties; anything else is a typo or a rename
    const named = [...new Set(ticks(doc).filter((tok) => /^[a-z]+(?:_[a-z]+)+$/.test(tok)))];
    const unknown = named.filter((tok) => !events.includes(tok as EventName) && !props.has(tok) && !SUPER.includes(tok) && !FUTURE.includes(tok));
    expect(unknown, 'names docs/metrics.md uses that src/analytics does not send').toEqual([]);
    for (const future of FUTURE) {
      expect(events, `${future} exists now: say so in docs/metrics.md and drop it from FUTURE`).not.toContain(future);
      expect(doc).toContain(`\`${future}\` does not exist yet`);
    }
    const watch = read('src/analytics/watch.ts');
    for (const key of SUPER.filter((k) => k !== 'platform')) expect(watch, `${key} in the snapshot of watch.ts`).toMatch(new RegExp(`\\b${key}:`));
    expect(read('src/analytics/posthog.ts')).toMatch(/register\(\{ platform: Platform\.OS \}\)/);
    for (const key of SUPER) expect(doc, key).toContain(`\`${key}\``);
  });

  it('defines each metric of the plan, with the targets and the alerts', () => {
    for (const heading of ['### Activation', '### Retention: D1, D7 and D30', '### Average consistency', '### Frequency types created', '### Use of the minimum and the skip', '### The free limit: `free_limit_reached`', '### Interest in Pro: `pro_interest`', '### Crash-free', '### From v1.1: `share_month` and conversion']) {
      expect(doc, heading).toContain(`\n${heading}\n`);
    }
    expect(doc).toContain('**Target**: 40 % or more (plan §12). **Alert**: under 30 %');
    expect(doc).toContain('**Target**: 99 % or more. **Alert**: under 99 %.');
    const alerts = tableAfter(doc, '## Alerts').map((row) => row[0]);
    expect(alerts).toEqual(['Activation', 'Crash-free']);
  });

  it('says analytics is off on iOS and the Pro card is Android only, while the code says so', () => {
    const neverOnIos = '**Never on iOS v1.**';
    if (analyticsAllowed('ios')) expect(doc, 'analytics may run on iOS now: rewrite "Where things stand"').not.toContain(neverOnIos);
    else expect(doc).toContain(neverOnIos);
    const noProOnIos = "iOS has no Pro card (`showsPro('ios')` is `false`)";
    if (showsPro('ios')) expect(doc, 'iOS shows the Pro card now: rewrite "Interest in Pro"').not.toContain(noProOnIos);
    else expect(doc).toContain(noProOnIos);
  });
});

describe('design decisions (TR-90) and the interviews (TR-85)', () => {
  const backlog = read('docs/backlog.md');
  /** What TR-90 asked, in its order, and the tickets it said each answer affects. */
  const ASKED: [string, string[]][] = [
    ['cell style', ['TR-49']],
    ["Today's layout", ['TR-39', 'TR-40']],
    ["grid's orientation", ['TR-48']],
    ['minimum', ['TR-41', 'TR-47']],
    ['editor', ['TR-33', 'TR-98']],
    ["side of Today's check", ['TR-40']],
    ['logo', ['TR-72']],
  ];

  it('records each of the seven decisions with what was decided, its owner, its date and evidence that exists', () => {
    const rows = tableAfter(backlog, '### The design decisions of TR-90 (closed 2026-11-27)');
    expect(rows.map((row) => row[0])).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    rows.forEach(([n, asked, decided, owner, evidence, tickets]) => {
      const [topic, affects] = ASKED[Number(n) - 1];
      expect(asked, `row ${n}`).toContain(topic);
      expect(decided, `row ${n}: the decision, in bold`).toMatch(/^\*\*[^*]+\*\*/);
      expect(owner, `row ${n}: owner, date and the commit that built it`).toMatch(/^Angelo, 2026-11-27\. Built \d{4}-\d{2}-\d{2} \(`[0-9a-f]{7}`\)/);
      for (const key of affects) expect(tickets, `row ${n}`).toContain(key);
      const files = ticks(evidence).filter((tok) => tok.includes('/'));
      expect(files.length, `row ${n}: evidence in the repo`).toBeGreaterThan(0);
      for (const file of files) expect(existsSync(join(root, file)), `row ${n}: ${file}`).toBe(true);
      // a name in the code is in one of the row's files; a screenshot is in both App Store sets
      for (const name of ticks(evidence).filter((tok) => /^[a-z]+[A-Z]\w*$/.test(tok))) {
        expect(files.some((file) => read(file).includes(name)), `row ${n}: ${name}`).toBe(true);
      }
      for (const shot of ticks(evidence).filter((tok) => /^\d\d-[a-z-]+$/.test(tok))) {
        for (const locale of ['en-US', 'es-MX']) expect(existsSync(join(root, 'store/app-store/screenshots', locale, `${shot}.png`)), `row ${n}: ${shot}`).toBe(true);
      }
    });
  });

  it('waits for the interviews nowhere: TR-85 was closed as superseded', () => {
    for (const file of ['docs/backlog.md', 'docs/how-we-work.md', 'README.md']) {
      expect(read(file), file).not.toMatch(/closed with the (?:interview|findings)|interview findings|does not start until TR-90|starts only after TR-90/i);
    }
    expect(backlog).toContain('Angelo closed TR-85 as superseded');
    expect(read('docs/how-we-work.md')).toContain('the interviews (TR-85) were closed as superseded');
  });

  it("records what Today's check and Month's cells show pressed under Reduce Motion, as they draw it (TR-150)", () => {
    // Reduce Motion stops the shrink of a press (pressScale); each then draws a secondary control's pressed tint.
    const tints = (file: string) => /const pressedTint = reduceMotion\b[^;]*\? stateFill\(th, 'secondary'/.test(read(file)) && read(file).includes('backgroundColor: pressedTint');
    const tinted = tints('src/ui/Cell.tsx') && tints('app/(tabs)/index.tsx');
    const bullet = backlog.split('\n').find((line) => line.startsWith('- **Interaction states** (TR-150)')) ?? '';
    expect(bullet, 'the "Interaction states" decision of docs/backlog.md').toBeTruthy();
    const why = tinted ? 'both take the pressed tint under Reduce Motion (src/ui/Cell.tsx, app/(tabs)/index.tsx)' : 'one of them no longer takes the pressed tint under Reduce Motion';
    expect(bullet.includes("they take a secondary control's pressed tint instead"), `${why}: say so in the decision`).toBe(tinted);
    expect(bullet.includes('show nothing pressed under Reduce Motion'), why).toBe(!tinted);
  });
});

describe('how we work (docs/how-we-work.md, TR-83)', () => {
  const doc = read('docs/how-we-work.md');

  it('says who decides product and design, who builds and who tests on a device', () => {
    const roles = tableAfter(doc, '## Roles');
    expect(roles.map((row) => row[0].split(' (')[0])).toEqual(['**Angelo**', '**Claude Code**', '**Device QA**']);
    expect(roles[0][2]).toMatch(/^Product and design/);
    expect(roles[2][1]).toContain('files what fails as a bug');
  });

  it('runs a Kanban board with no sprints, sized S, M or L', () => {
    expect(doc).toContain('A Kanban board, with no sprints');
    expect(doc, 'sprint names or lengths are gone').not.toMatch(/\bS[1-7]\b|2 weeks|two weeks|end-of-sprint/i);
    for (const size of ['S', 'M', 'L']) expect(doc).toMatch(new RegExp(`\\n  - \\*\\*${size}\\*\\*: `));
    expect(doc).toContain('with no points');
  });

  it('moves tickets To Do, In Progress, Ready QA, QA and Done, and epics through In Review', () => {
    const flow = tableAfter(doc, '### How a ticket moves').map((row) => row[0]);
    expect(flow).toEqual(['**To Do**', '**In Progress**', '**Ready QA**', '**QA**', '**Done**']);
    expect(doc).toContain('Epics move through **In Review**');
  });

  it('keeps the definition of done, with commands package.json has', () => {
    expect(doc).toContain('Acceptance criteria met · `npm run lint`, `npm run typecheck`, `npm test` green · reviewed on a real device (iOS and Android) · every visible string in `es.json` and `en.json`.');
    const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;
    for (const script of ['lint', 'typecheck', 'test']) expect(scripts[script], script).toBeTruthy();
    for (const dict of ['src/i18n/es.json', 'src/i18n/en.json']) expect(existsSync(join(root, dict)), dict).toBe(true);
  });
});

describe("the iOS runbook's changes of the code (docs/RELEASE-IOS.md §0)", () => {
  const runbook = read('docs/RELEASE-IOS.md');
  /** The §0 row of `ticket` that is about `topic`. */
  const change = (ticket: string, topic: string) => runbook.split('\n').find((line) => line.startsWith('| **') && line.includes(`(${ticket})`) && line.includes(topic)) ?? '';

  it("says a Stats row averages the values of the days its times count, a number of times a week's whole weeks (TR-44, TR-157)", () => {
    // Pages read 3 times a week from Monday 28 September 2026. October starts on a Thursday, so its first whole week
    // starts on that Monday: Stats' October row counts its value, and the month's own days hold only the 10 pages of the 7th.
    const read3: Activity = { id: 'read', name: 'Read', icon: 'book', color: 'accent', record: 'amount', unit: 'pages', start: '2026-09-28', end: null, freq: { type: 'perWeek', times: 3 } };
    const logs: Log[] = [
      { activityId: 'read', date: '2026-09-28', state: 'done', value: 30 },
      { activityId: 'read', date: '2026-10-07', state: 'done', value: 10 },
    ];
    const L: LogLookup = (id, date) => logs.find((l) => l.activityId === id && l.date === date)?.state ?? null;
    const october = monthStats([read3], 2026, 10, '2026-11-28', L, logs).rows[0]?.average;
    const wholeWeeks = october === 20;
    expect([20, 10], 'monthStats averages October either over its whole weeks or over its own days').toContain(october);
    const row = change('TR-44', 'promedio del mes');
    expect(row, 'the TR-44 row of §0, on the month\'s average').toBeTruthy();
    expect(
      row.includes('en una de "N veces por semana", los de las semanas enteras del mes'),
      wholeWeeks ? 'October averages 28 September, a day of its first whole week: the row has to tell QA so' : 'October no longer averages the days of its whole weeks: rewrite the row',
    ).toBe(wholeWeeks);
  });

  it('says only a Merge keeps the day an activity the phone had archived was archived, and a Replace dates it the import day (TR-161)', () => {
    // On the phone 'old' was archived on 1 March 2026; the backup has five others active and 'old' active, so the limit
    // leaves it no place. importSnapshot hands importWithinLimit the phone's activities on a Merge and none on a Replace,
    // which replaces the phone's data, the day 'old' was archived with it.
    const wired = read('src/store/appStore.ts').includes("return importWithinLimit(mode === 'merge' ? state.activities : [], snap.activities, state.today);");
    expect(wired, "importSnapshot no longer hands importWithinLimit the phone's activities on a Merge only: update this check and the rows").toBe(true);
    const today = '2026-11-28';
    const backup = [...['b1', 'b2', 'b3', 'b4', 'b5'].map((id) => daily(id)), daily('old')];
    const archivedOn = (here: Activity[]) => importWithinLimit(here, backup, today).activities.find((a) => a.id === 'old')?.archivedOn;
    expect(archivedOn([daily('old', { archived: true, archivedOn: '2026-03-01' })]), 'a Merge keeps the phone\'s day: rewrite the rows').toBe('2026-03-01');
    expect(archivedOn([]), 'a Replace dates it the import day: rewrite the rows').toBe(today);
    const row = change('TR-161', 'Importar respaldo');
    expect(row, 'the TR-161 row of §0, on the import').toBeTruthy();
    expect(row, 'the row tells QA that only "Combinar" keeps the day').toContain('con "Combinar", una de ellas que el teléfono ya tenía archivada conserva la fecha en que se archivó');
    expect(row, 'and what "Reemplazar todo" does').toContain('(con "Reemplazar todo" llega con la fecha de la importación, como las demás)');
    const decision = read('docs/backlog.md').split('\n').find((line) => line.startsWith('- **An import over the limit** (TR-161)')) ?? '';
    expect(decision, 'the "An import over the limit" decision of docs/backlog.md').toContain('on a Merge, one the phone already had archived keeps the day it was archived');
    expect(decision, 'the same decision, on a Replace').toContain('a Replace dates it the import day, like the rest');
  });
});

describe('the limit on an import, in the docs (TR-161)', () => {
  /** The repo's own docs: every Markdown file of docs/, CLAUDE.md and README.md. */
  const docs = [...readdirSync(join(root, 'docs')).filter((file) => file.endsWith('.md')).map((file) => `docs/${file}`), 'CLAUDE.md', 'README.md'];

  it('never says an import keeps at most 5 activities active, which a Merge onto a phone over the limit does not', () => {
    // A phone a backup merged in by build 1.0.0 left over the limit (that build applied none) keeps what it has active
    // on a Merge, merged as importSnapshot merges (src/store/appStore.ts), and the backup's new one comes in archived:
    // an import brings in no more active activities than the limit allows, yet can leave more than it active.
    const today = '2026-11-28';
    const here = Array.from({ length: FREE_ACTIVE_LIMIT + 2 }, (_, i) => daily(`h${i}`));
    const merged = new Map(here.map((a) => [a.id, a] as const));
    for (const a of importWithinLimit(here, [daily('b')], today).activities) merged.set(a.id, a);
    expect([...merged.values()].filter((a) => isActive(a, today)), 'a Merge onto a phone over the limit').toHaveLength(FREE_ACTIVE_LIMIT + 2);
    const atMost = new RegExp(`\\b(?:at most|no more than|como mucho|como máximo|a lo sumo) ${FREE_ACTIVE_LIMIT}\\b`, 'i');
    const promised = docs.flatMap((file) =>
      read(file)
        .split(/(?<=[.;:!?])\s+|\n/)
        .filter((sentence) => /\bimport(?!an)/i.test(sentence) && atMost.test(sentence))
        .map((sentence) => `${file}: "${sentence.trim()}"`),
    );
    expect(promised, `say that an import brings in no more active activities than the limit of ${FREE_ACTIVE_LIMIT} allows`).toEqual([]);
  });
});
