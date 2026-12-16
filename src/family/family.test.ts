/**
 * TraceRoutine's side of `trace-family/v1` (docs/trace-family-v1.md): the catalogue against the contract's own table,
 * the `new` link TraceObjective and TraceMastery send and its validation, the way back built once, «Abrir en <app>»
 * and the installed check on a fake phone, and the rule that which apps are installed never leaves the phone.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeAdapter } from './adapter';
import { appOfScheme, CALLERS, FAMILY, FAMILY_KEYS, OWN_SCHEME, QUERY_SCHEMES, storeUrl, VARIANTS } from './catalogue';
import { installedAll, installedOf, openInOrigin, resetLinked, sendLinked, showsOpenIn } from './client';
import { createInstallsWatcher, UNKNOWN_INSTALLS } from './installs';
import { CALLER_SCHEMES, cleanName, isContractPath, linkedUrl, NAME_MAX, openUrl, readClockTime, readDays, readHabitLink, readItemLink, readOrigin, type LinkParams } from './links';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** What TraceObjective's createLink sends for a habit (its src/integrations/links.ts, TO-71). */
const FROM_OBJECTIVE = 'traceroutine://new?name=Ensayar%20en%20voz%20alta%2010%20min&ref=to%3Ag1%3Aa1&v=1&days=1%2C3%2C6&time=18%3A00&from=traceobjective';
/** What TraceMastery sends for a skill practised on Monday and Thursday at 7:00, from its QA build (§5). */
const FROM_MASTERY = 'traceroutine://new?name=Escalas%20de%20guitarra&ref=tm%3Ask_7&v=1&days=1%2C4&time=07%3A00&from=tracemastery-qa';

/** A link's query as expo-router hands it to the editor: decoded, a key sent twice as a list. */
function paramsOf(url: string): LinkParams {
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of new URLSearchParams(url.split('?')[1] ?? '')) {
    const was = out[k];
    out[k] = was === undefined ? v : [...(Array.isArray(was) ? was : [was]), v];
  }
  return out;
}

describe('the catalogue (§1)', () => {
  /** The rows of the contract's table, as written in docs/trace-family-v1.md. */
  function contractRows() {
    const doc = readFileSync(join(root, 'docs/trace-family-v1.md'), 'utf8');
    const table = doc.slice(doc.indexOf('| Key | Name |'), doc.indexOf('Checked on 2026-12-16'));
    return table
      .split('\n')
      .filter((line) => /^\| `/.test(line))
      .map((line) => {
        const [key, name, schemes, android, ios] = line.split('|').slice(1, 6).map((c) => c.trim());
        return { key: key.replace(/`/g, ''), name, schemes: [...schemes.matchAll(/`([a-z-]+)`/g)].map((m) => m[1]), android: android.replace(/`/g, ''), ios: /`(\d+)`/.exec(ios)?.[1] ?? null };
      });
  }

  it('holds every app of the contract’s table, with its name, schemes and store ids, in its order', () => {
    const rows = contractRows();
    expect(rows.map((r) => r.key)).toEqual([...FAMILY_KEYS]);
    for (const row of rows) {
      const app = FAMILY[row.key as keyof typeof FAMILY];
      expect(app.key).toBe(row.key);
      expect(app.name, row.key).toBe(row.name);
      expect([...new Set(VARIANTS.map((v) => app.schemes[v]))], row.key).toEqual(row.schemes);
      expect(app.android, row.key).toBe(row.android);
      expect(app.ios, row.key).toBe(row.ios);
    }
  });
  it('is TraceRoutine’s own identity: its scheme in app.json, its package and App Store id in the stores’ config', () => {
    const appJson = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')) as { expo: { scheme: string; android: { package: string } } };
    const eas = JSON.parse(readFileSync(join(root, 'eas.json'), 'utf8')) as { submit: { production: { ios: { ascAppId: string } } } };
    expect(OWN_SCHEME).toBe(appJson.expo.scheme);
    expect(FAMILY.routine.android).toBe(appJson.expo.android.package);
    expect(FAMILY.routine.ios).toBe(eas.submit.production.ios.ascAppId);
  });
  it('asks the system only about its callers, every variant: TraceObjective and TraceMastery (§3, §5)', () => {
    expect(CALLERS).toEqual(['objective', 'mastery']);
    expect(QUERY_SCHEMES).toEqual(['traceobjective', 'traceobjective-qa', 'traceobjective-dev', 'tracemastery', 'tracemastery-qa', 'tracemastery-dev']);
  });
  it('knows an app by any of its schemes, and nothing else', () => {
    expect(appOfScheme('traceobjective-dev')).toBe('objective');
    expect(appOfScheme('tracecosts')).toBe('costs');
    expect(appOfScheme('traceroutine')).toBe('routine');
    for (const other of ['TraceObjective', 'traceobjective-staging', 'https', '', null, 7, 'constructor']) expect(appOfScheme(other), String(other)).toBeNull();
  });
  it('opens the production listing on each system, and nothing on the web or where an app has no store id (§1)', () => {
    expect(storeUrl('objective', 'ios')).toBe('https://apps.apple.com/app/id6846552944');
    expect(storeUrl('objective', 'android')).toBe('https://play.google.com/store/apps/details?id=com.traceobjective.app');
    expect(storeUrl('mastery', 'ios')).toBe('https://apps.apple.com/app/id6846588127');
    expect(storeUrl('agenda', 'ios')).toBeNull();
    expect(storeUrl('agenda', 'android')).toBe('https://play.google.com/store/apps/details?id=com.traceagenda.app');
    expect(storeUrl('objective', 'web')).toBeNull();
  });
});

describe('a habit another Trace app asks for: traceroutine://new (§2)', () => {
  it('reads TraceObjective’s link as it sends it: the name, Monday, Wednesday and Saturday at 18:00, and who asked', () => {
    expect(readHabitLink(paramsOf(FROM_OBJECTIVE))).toEqual({
      name: 'Ensayar en voz alta 10 min',
      days: [1, 3, 6],
      time: '18:00',
      origin: { app: 'objective', ref: 'to:g1:a1', scheme: 'traceobjective' },
    });
  });
  it('reads TraceMastery’s, from the build of the variant that sent it', () => {
    expect(readHabitLink(paramsOf(FROM_MASTERY))).toEqual({ name: 'Escalas de guitarra', days: [1, 4], time: '07:00', origin: { app: 'mastery', ref: 'tm:sk_7', scheme: 'tracemastery-qa' } });
  });
  it('keeps TR-144’s link as it was: the name alone, without the contract', () => {
    expect(readHabitLink(paramsOf('traceroutine://new?name=Read'))).toEqual({ name: 'Read', days: null, time: null, origin: null });
    expect(readHabitLink({})).toEqual({ name: null, days: null, time: null, origin: null });
  });
  it('ignores every contract parameter without v=1, and keeps the name', () => {
    for (const v of ['', '2', '1.0', 'v1']) {
      const url = FROM_OBJECTIVE.replace('v=1', v ? `v=${v}` : 'x=1');
      expect(readHabitLink(paramsOf(url)), url).toEqual({ name: 'Ensayar en voz alta 10 min', days: null, time: null, origin: null });
    }
  });
  it('takes `from` only from the catalogue, in any variant, never TraceRoutine itself; the rest of the link still fills the editor', () => {
    for (const scheme of CALLER_SCHEMES) expect(readHabitLink({ v: '1', ref: 'x:1', from: scheme }).origin?.scheme, scheme).toBe(scheme);
    expect(CALLER_SCHEMES).toHaveLength(19);
    for (const from of ['evil', 'https', 'TraceObjective', 'traceobjective-staging', 'traceroutine', '', undefined]) {
      const link = readHabitLink({ name: 'Leer', v: '1', ref: 'to:g1:a1', days: '2', time: '06:30', from });
      expect(link, String(from)).toEqual({ name: 'Leer', days: [2], time: '06:30', origin: null });
    }
  });
  it('keeps a `ref` only of the contract’s pattern, 256 characters at most', () => {
    const ok = (ref: string) => readHabitLink({ v: '1', ref, from: 'traceobjective' }).origin?.ref ?? null;
    expect(ok('to:g_mj4:a_mj4-2')).toBe('to:g_mj4:a_mj4-2');
    expect(ok('x'.repeat(256))).toBe('x'.repeat(256));
    for (const bad of ['', 'x'.repeat(257), 'to:g1 a1', '<b>bold</b>', 'to/g1', 'to:g1?x=1', 'tö:g1']) expect(ok(bad), bad).toBeNull();
    expect(readHabitLink({ v: '1', from: 'traceobjective' }).origin).toBeNull();
  });
  it('drops weekdays out of range rather than keep part of the list or clamp them', () => {
    expect(readDays('1,3,6')).toEqual([1, 3, 6]);
    expect(readDays('6,0,0,3')).toEqual([0, 3, 6]);
    expect(readDays(' 1, 2 ')).toEqual([1, 2]);
    expect(readDays('0,1,2,3,4,5,6')).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (const bad of ['', ' ', '7', '1,7', '-1', '1.5', 'mon', '1;3', '1,,3', '01', undefined, 3]) expect(readDays(bad), String(bad)).toBeNull();
  });
  it('takes a time only as HH:MM, 24 h', () => {
    for (const ok of ['00:00', '07:00', '18:00', '23:59']) expect(readClockTime(ok)).toBe(ok);
    for (const bad of ['7:30', '24:00', '18:60', '18:00:00', '6pm', '', ' 18:00', undefined]) expect(readClockTime(bad), String(bad)).toBeNull();
  });
  it('takes the name as plain text: trimmed, line breaks as spaces, cut to the field’s 30 characters without splitting one', () => {
    expect(cleanName('  Leer  ')).toBe('Leer');
    expect(cleanName('Leer\n20 páginas\t')).toBe('Leer 20 páginas');
    expect(cleanName('<b>Leer</b>')).toBe('<b>Leer</b>'); // shown as text, never as markup
    expect(cleanName('a'.repeat(40))).toBe('a'.repeat(NAME_MAX));
    const emoji = `${'a'.repeat(29)}💪`; // 29 + 2 UTF-16 units: the emoji does not fit and is not cut in half
    expect(cleanName(emoji)).toBe('a'.repeat(29));
    for (const empty of ['', '   ', '\n', undefined]) expect(cleanName(empty)).toBeNull();
  });
  it('reads a key sent twice as its first value', () => {
    expect(readHabitLink(paramsOf(`${FROM_OBJECTIVE}&from=evil&ref=other&days=0`))).toMatchObject({ days: [1, 3, 6], origin: { ref: 'to:g1:a1', scheme: 'traceobjective' } });
  });
});

describe('the way back: <from>://family/linked (§2)', () => {
  const origin = { app: 'objective', ref: 'to:g1:a1', scheme: 'traceobjective' };
  beforeEach(() => resetLinked());

  it('is the link TraceObjective’s parseCallback takes: app, ref, id and v, in that order, every value encoded', () => {
    expect(linkedUrl(origin, 'a_mj4k2')).toBe('traceobjective://family/linked?app=traceroutine&ref=to%3Ag1%3Aa1&id=a_mj4k2&v=1');
    expect(linkedUrl({ app: 'mastery', ref: 'tm:sk_7', scheme: 'tracemastery-dev' }, 'a_1')).toBe('tracemastery-dev://family/linked?app=traceroutine&ref=tm%3Ask_7&id=a_1&v=1');
  });
  it('goes only to a catalogue scheme, and never with an id outside the contract’s pattern', () => {
    expect(linkedUrl({ ...origin, scheme: 'evil' }, 'a_1')).toBeNull();
    expect(linkedUrl({ ...origin, app: 'mastery' }, 'a_1')).toBeNull(); // the app and the scheme disagree
    expect(linkedUrl(null, 'a_1')).toBeNull();
    for (const id of ['', 'a 1', 'a/1', 'a:1', 'x'.repeat(129), 'ü']) expect(linkedUrl(origin, id), id).toBeNull();
    expect(linkedUrl(origin, 'x'.repeat(128))).not.toBeNull();
  });
  it('is sent once per habit, through the system, and not on the web', async () => {
    const phone = createFakeAdapter({ installed: ['traceobjective'] });
    expect(await sendLinked(phone, origin, 'a_1')).toBe(true);
    expect(await sendLinked(phone, origin, 'a_1')).toBe(false); // a second Create, or a second tap
    expect(await sendLinked(phone, origin, 'a_2')).toBe(true); // another habit from the same link
    expect(phone.opened).toEqual([linkedUrl(origin, 'a_1'), linkedUrl(origin, 'a_2')]);
    const web = createFakeAdapter({ platform: 'web' });
    expect(await sendLinked(web, origin, 'a_3')).toBe(false);
    expect(web.opened).toEqual([]);
  });
  it('sends nothing without an origin or to a scheme outside the catalogue, and nothing breaks when the caller is gone', async () => {
    const phone = createFakeAdapter({ installed: ['evil'] });
    expect(await sendLinked(phone, null, 'a_1')).toBe(false);
    expect(await sendLinked(phone, { ...origin, scheme: 'evil' }, 'a_1')).toBe(false);
    expect(phone.opened).toEqual([]);
    expect(await sendLinked(createFakeAdapter(), origin, 'a_9')).toBe(false); // TraceObjective uninstalled meanwhile
  });
});

describe('«Abrir en <app>»: <scheme>://family/open (§2, §3)', () => {
  const origin = { app: 'objective', ref: 'to:g1:a1', scheme: 'traceobjective-qa' };

  it('opens what the ref names, in the build of the app the habit came from', async () => {
    expect(openUrl(origin)).toBe('traceobjective-qa://family/open?ref=to%3Ag1%3Aa1&v=1');
    const phone = createFakeAdapter({ installed: ['traceobjective-qa'] });
    expect(await openInOrigin(phone, origin)).toBe('opened');
    expect(phone.opened).toEqual(['traceobjective-qa://family/open?ref=to%3Ag1%3Aa1&v=1']);
  });
  it('falls back to the production listing when it does not open, and does nothing where there is none', async () => {
    const android = createFakeAdapter();
    expect(await openInOrigin(android, origin)).toBe('store');
    expect(android.opened).toEqual(['https://play.google.com/store/apps/details?id=com.traceobjective.app']);
    const ios = createFakeAdapter({ platform: 'ios' });
    expect(await openInOrigin(ios, { app: 'mastery', ref: 'tm:s1', scheme: 'tracemastery' })).toBe('store');
    expect(ios.opened).toEqual(['https://apps.apple.com/app/id6846588127']);
    expect(await openInOrigin(createFakeAdapter({ platform: 'ios' }), { app: 'agenda', ref: 'ta:1', scheme: 'traceagenda' })).toBe('none');
    expect(await openInOrigin(createFakeAdapter({ noStore: true }), origin)).toBe('none');
    expect(await openInOrigin(createFakeAdapter({ platform: 'web' }), origin)).toBe('none');
    expect(await openInOrigin(createFakeAdapter({ installed: ['evil'] }), { ...origin, scheme: 'evil' })).toBe('none');
  });
  it('shows while the app is installed or nobody can tell, and hides once it is known to be gone, and on the web', () => {
    expect(showsOpenIn(origin, true, 'ios')).toBe(true);
    expect(showsOpenIn(origin, null, 'android')).toBe(true);
    expect(showsOpenIn(origin, false, 'android')).toBe(false);
    expect(showsOpenIn(origin, true, 'web')).toBe(false);
    expect(showsOpenIn(null, true, 'ios')).toBe(false);
    expect(showsOpenIn({ ...origin, scheme: 'evil' }, true, 'ios')).toBe(false);
  });
  it('reads an origin back only when the catalogue holds it', () => {
    expect(readOrigin(origin)).toEqual(origin);
    expect(readOrigin({ ...origin, extra: 1 })).toEqual(origin);
    for (const bad of [null, 'x', { ...origin, app: 'mastery' }, { ...origin, scheme: 'TraceObjective' }, { ...origin, ref: '' }, { app: 'routine', ref: 'x', scheme: 'traceroutine' }]) expect(readOrigin(bad), JSON.stringify(bad)).toBeNull();
  });
});

describe('whether a caller is installed (§3)', () => {
  it('believes a no only from a build that declared the scheme', async () => {
    const declared = createFakeAdapter({ installed: ['traceobjective'] });
    expect(await installedOf(declared, 'traceobjective')).toBe(true);
    expect(await installedOf(declared, 'tracemastery')).toBe(false);
    expect(await installedOf(declared, 'tracephysique')).toBeNull(); // asked, but not declared: no answer to trust
    expect(declared.asked).toEqual(['traceobjective://', 'tracemastery://', 'tracephysique://']);
    expect(await installedOf(createFakeAdapter({ undeclared: true, installed: ['traceobjective'] }), 'traceobjective')).toBeNull(); // Android, Expo Go
    expect(await installedOf(createFakeAdapter({ undeclared: true, platform: 'ios' }), 'traceobjective')).toBeNull(); // iOS rejects
    const web = createFakeAdapter({ platform: 'web' });
    expect(await installedOf(web, 'traceobjective')).toBeNull();
    expect(web.asked).toEqual([]);
  });
  it('asks about the declared callers only', async () => {
    const phone = createFakeAdapter({ installed: ['tracemastery-qa'] });
    expect(await installedAll(phone)).toEqual({ traceobjective: false, 'traceobjective-qa': false, 'traceobjective-dev': false, tracemastery: false, 'tracemastery-qa': true, 'tracemastery-dev': false });
    expect(phone.asked).toEqual(QUERY_SCHEMES.map((s) => `${s}://`));
  });

  function watcher(first: Record<string, boolean | null>) {
    let next: Record<string, boolean | null> | Error = first;
    const check = vi.fn(async () => {
      if (next instanceof Error) throw next;
      return next;
    });
    let foreground: (() => void) | null = null;
    const stop = vi.fn(() => void (foreground = null));
    const w = createInstallsWatcher(check, (run) => {
      foreground = run;
      return stop;
    });
    return { w, check, stop, comeBack: () => foreground?.(), answer: (a: Record<string, boolean | null> | Error) => void (next = a), watching: () => foreground !== null };
  }

  it('is unknown until a screen listens, asks then, and again each time the app comes back to the foreground', async () => {
    const t = watcher({ traceobjective: false });
    expect(t.w.get()).toBe(UNKNOWN_INSTALLS);
    expect(t.check).not.toHaveBeenCalled();
    const listener = vi.fn();
    const stopListening = t.w.subscribe(listener);
    await t.w.refresh();
    expect(t.w.get()).toEqual({ traceobjective: false });
    t.answer({ traceobjective: true }); // installed from its store page
    t.comeBack();
    await t.w.refresh();
    expect(t.w.get()).toEqual({ traceobjective: true });
    expect(listener).toHaveBeenCalledTimes(2);
    stopListening();
    expect(t.stop).toHaveBeenCalledTimes(1);
    expect(t.watching()).toBe(false);
  });
  it('stays quiet, with the same answers, when nothing changed or the system fails', async () => {
    const t = watcher({ traceobjective: true });
    const listener = vi.fn();
    t.w.subscribe(listener);
    await t.w.refresh();
    const before = t.w.get();
    await t.w.refresh();
    t.answer(new Error('no answer'));
    await t.w.refresh();
    expect(t.w.get()).toBe(before);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('item and family routes (§2)', () => {
  it('reads the habit id of traceroutine://item/<id>?v=1, and nothing else', () => {
    expect(readItemLink('item/a_mj4k2', '?v=1')).toBe('a_mj4k2');
    expect(readItemLink('/item/a_1/', '?x=2&v=1')).toBe('a_1');
    expect(readItemLink('ITEM/a_1', '?v=1#top')).toBe('a_1');
    for (const [path, query] of [['item/a_1', ''], ['item/a_1', '?v=2'], ['item/a_1', '?v=1%'], ['item', '?v=1'], ['item/a/1', '?v=1'], ['item/a%201', '?v=1'], ['item/%E0', '?v=1'], [`item/${'x'.repeat(129)}`, '?v=1'], ['items/a_1', '?v=1']]) {
      expect(readItemLink(path, query), `${path}${query}`).toBeNull();
    }
  });
  it('knows the contract’s paths, valid or not', () => {
    for (const path of ['item/a_1', 'item', 'family/linked', '/family/open/', 'FAMILY/open', 'family']) expect(isContractPath(path), path).toBe(true);
    for (const path of ['', 'new', 'today', 'familyx/open', 'items/a_1']) expect(isContractPath(path), path).toBe(false);
  });
});

describe('which apps are installed never leaves the phone (§3)', () => {
  it('src/family logs nothing and reaches no analytics, crash report, server or ad SDK', () => {
    const dir = join(root, 'src/family');
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))) {
      const code = readFileSync(join(dir, file), 'utf8');
      expect(code, file).not.toMatch(/\bconsole\.|\bfetch\(|XMLHttpRequest|from '\.\.\/analytics|posthog|sentry|mobile-ads/i);
    }
  });
  it('the editor, which shows «Abrir en», tracks nothing about it', () => {
    const editor = readFileSync(join(root, 'app/editor.tsx'), 'utf8');
    const tracked = [...editor.matchAll(/track\(([^)]*)\)/g)].map((m) => m[1]);
    for (const call of tracked) expect(call, call).not.toMatch(/family|installed|origin/i);
  });
});
