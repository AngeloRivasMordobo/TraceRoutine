/**
 * The process docs say what the code and the board do. docs/metrics.md (TR-89) defines every success metric from the
 * events src/analytics really sends, with the properties it lets through, so a renamed event or a dropped property
 * fails here before a dashboard silently counts nothing.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALLOWED_PROPS, type EventName } from '../analytics';
import { analyticsAllowed } from '../analytics/policy';
import { showsPro } from '../store/limits';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string) => readFileSync(join(root, path), 'utf8');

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
  /** Events a metric names before the code has them; the doc says they do not exist yet. */
  const FUTURE = ['share_month'];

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
