/**
 * Routine templates (TR-93): the file the app ships against the validator, with the icons the editor really offers
 * and the four activity hues; what each template creates, in both languages; "Push / Pull / Legs" in Month's grid and
 * in the reminder plan from the day it is created; and how many of a template's activities the limit of 5 active
 * ones has a place for.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { parseBackup, toBackup } from '../data/backup';
import { addDays, cycleStep, NO_LOGS, parseKey, type Activity } from '../engine';
import { freqLabel, LANGS, localizedCycleSteps, t, type Lang } from '../i18n';
import en from '../i18n/en.json';
import { courseDay, planReminders, type PlanOptions } from '../reminders/planner';
import { FREE_ACTIVE_LIMIT } from '../store/limits';
import { newDraft, validateDraft } from '../ui/editor/editorModel';
import { buildMonthGrid } from '../ui/month/gridModel';
import { PURCHASE_WORDS } from '../test/copy';
import { fitNotice, templateActivities, templateById, templateFit, TEMPLATES, validateTemplates, type Template, type TemplateActivity } from './index';
import file from './templates.json';

vi.mock('react-native', () => ({ Platform: { select: (o: Record<string, unknown>) => o.default } }));
const { ACTIVITY_COLOR_KEYS } = await import('../ui/tokens');

/** The editor's icons, read from src/ui/icons.tsx: Node cannot load the icon files themselves. */
const ICONS = (() => {
  const source = readFileSync(fileURLToPath(new URL('../ui/icons.tsx', import.meta.url)), 'utf8');
  const block = /export const ICONS = \{([\s\S]*?)\} as const/.exec(source)?.[1] ?? '';
  return [...block.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
})();
const vocab = { icons: ICONS, colors: ACTIVITY_COLOR_KEYS };

const TODAY = '2026-12-02'; // a Wednesday
const T = (o: number) => addDays(TODAY, o);
let n = 0;
const built = (id: string, lang: Lang, today = TODAY) => templateActivities(templateById(id)!, { today, lang, newId: () => `t${++n}` });
/** The texts src/reminders/service.ts gives the planner, in `lang`. */
const words = (lang: Lang): PlanOptions['texts'] => ({
  dueToday: (name, step, day) => {
    if (day) return step ? t('reminders.dueTodayStepOf', { name, step, ...day }, lang) : t('reminders.dueTodayOf', { name, ...day }, lang);
    return step ? t('reminders.dueTodayStep', { name, step }, lang) : t('reminders.dueToday', { name }, lang);
  },
  dayOf: (day) => t('reminders.dayOf', { ...day }, lang),
  summaryTitle: (count) => t('reminders.summaryTitle', { n: count }, lang),
  summaryBody: (names) => t('reminders.summaryBody', { names: names.join(', ') }, lang),
});

describe('the templates the app ships', () => {
  it("reads the editor's icons from its file, the ones the dictionaries name", () => {
    expect(ICONS).toHaveLength(21);
    expect([...ICONS].sort()).toEqual(Object.keys(en.icons).sort());
    expect(ACTIVITY_COLOR_KEYS).toEqual(['sky', 'amber', 'teal', 'accent']);
  });
  it('are a valid file: every text in both dictionaries, icons and colours the editor offers, frequencies the engine accepts', () => {
    expect(validateTemplates(file, vocab)).toEqual([]);
  });
  it('are five, in the order of the gallery', () => {
    expect(TEMPLATES.map((tpl) => tpl.id)).toEqual(['pushPullLegs', 'skincare', 'treatment', 'morning', 'study']);
    expect(templateById('study')).toBe(TEMPLATES[4]);
    expect(templateById('nope')).toBeUndefined();
  });
  it('each show a different kind of frequency, and between them every type the editor has', () => {
    /** What a template's activities are, as kinds of frequency: the type, what a missed day does, whether it ends. */
    const kinds = (tpl: Template) => [...new Set(tpl.activities.map((a) => [a.freq.type, a.freq.anchor === 'relative' ? 'waits' : '', a.duration ? 'ends' : ''].filter(Boolean).join(' ')))].sort().join(' + ');
    expect(TEMPLATES.map(kinds)).toEqual(['cycle waits', 'daily + everyN', 'everyN ends', 'daily', 'perWeek + weekdays']);
    expect(new Set(TEMPLATES.map(kinds)).size).toBe(TEMPLATES.length);
    expect([...new Set(TEMPLATES.flatMap((tpl) => tpl.activities.map((a) => a.freq.type)))].sort()).toEqual(['cycle', 'daily', 'everyN', 'perWeek', 'weekdays']);
  });
  it('never hold more activities than can be active at once, and name no drug, dose or condition', () => {
    for (const tpl of TEMPLATES) expect(tpl.activities.length, tpl.id).toBeLessThanOrEqual(FREE_ACTIVE_LIMIT);
    // The app is not a medical one: the treatment is named as the first activity's suggestion names it.
    expect(templateById('treatment')!.activities.map((a) => a.name)).toEqual(['firstActivity.names.treatment']);
    for (const lang of LANGS) {
      const said = TEMPLATES.flatMap((tpl) => [t(tpl.name, undefined, lang), t(tpl.about, undefined, lang), ...built(tpl.id, lang).map((a) => a.name)]).join(' ');
      expect(said).not.toMatch(/\b(?:mg|ml|pills?|pastillas?|dos[ie]s|medic\w*|antibi\w*|diabet\w*|insulin\w*)\b/i);
    }
  });
});

describe('what the validator refuses', () => {
  /** The shipped file with one thing changed in a copy of it. */
  const broken = (change: (f: { version: number; templates: (Template & { activities: (TemplateActivity & Record<string, unknown>)[] })[] }) => void) => {
    const copy = JSON.parse(JSON.stringify(file));
    change(copy);
    return validateTemplates(copy, vocab);
  };
  it('anything that is not a templates file of this version', () => {
    for (const data of [null, 'templates', [], {}, { version: 1 }, { version: 1, templates: [] }, { version: 2, templates: file.templates }]) {
      expect(validateTemplates(data, vocab)).toEqual(['not a templates file of version 1 with at least one template']);
    }
  });
  it('an id used twice, or one that is not a short word', () => {
    expect(broken((f) => { f.templates[1].id = 'pushPullLegs'; })).toEqual(['templates[1]: id "pushPullLegs" is used twice']);
    expect(broken((f) => { f.templates[0].id = 'push pull'; })).toEqual(['templates[0]: id must be a word of letters and digits, 24 at most']);
    expect(broken((f) => { f.templates[0].id = 'x'.repeat(25); })).toHaveLength(1);
  });
  it('a text that is no key of the dictionaries, in each language it is missing from', () => {
    expect(broken((f) => { f.templates[0].name = 'Push / Pull / Legs'; })).toEqual([
      'templates[0].name: no text for "Push / Pull / Legs" (es)',
      'templates[0].name: no text for "Push / Pull / Legs" (en)',
    ]);
    expect(broken((f) => { f.templates[4].about = 'templates.items.study'; })).toHaveLength(2); // a group of texts, not a text
    expect(broken((f) => { f.templates[1].activities[0].name = ''; })).toHaveLength(2);
    expect(broken((f) => { delete (f.templates[1].activities[0] as Partial<TemplateActivity>).name; })).toHaveLength(2);
  });
  it("a name, a minimum or a step longer than the editor's field takes", () => {
    expect(broken((f) => { f.templates[3].activities[0].name = 'templates.items.morning.about'; }).map((e) => e.replace(/"[^"]*"/, '"…"'))).toEqual([
      'templates[3].activities[0].name: "…" is over 30 characters (es)',
      'templates[3].activities[0].name: "…" is over 30 characters (en)',
    ]);
    expect(broken((f) => { f.templates[3].activities[0].minimal = 'templates.reviewHelp'; })).toHaveLength(2);
    const longStep = broken((f) => { f.templates[0].activities[0].freq.steps![0].label = 'templates.items.pushPullLegs.name'; });
    expect(longStep).toHaveLength(2);
    expect(longStep.every((e) => e.startsWith('templates[0].activities[0].freq.steps[0]') && e.includes('is over 14 characters'))).toBe(true);
  });
  it('an icon the editor does not have, or a colour that is not one of the four hues', () => {
    expect(broken((f) => { f.templates[0].activities[0].icon = 'dumbbell'; })).toEqual(['templates[0].activities[0]: icon "dumbbell" is not one of the editor\'s']);
    // coral was a colour before the palette moved to the canvas's four: old activities still draw, new ones never take it.
    expect(broken((f) => { f.templates[0].activities[0].color = 'coral'; })).toEqual(['templates[0].activities[0]: color "coral" is not one of the activity hues']);
  });
  it('a log type the app does not have, and an amount with no unit', () => {
    expect(broken((f) => { f.templates[3].activities[2].record = 'pages' as never; })).toEqual(['templates[3].activities[2]: record must be one of check, minutes, amount']);
    expect(broken((f) => { f.templates[3].activities[2].record = 'amount'; })).toEqual(['templates[3].activities[2]: the editor would refuse its unit']);
    expect(broken((f) => { f.templates[3].activities[2].record = 'amount'; f.templates[3].activities[2].unit = 'icons.book'; })).toEqual([]);
    expect(broken((f) => { f.templates[3].activities[2].unit = 'pages'; })).toHaveLength(2); // a unit is a key of the dictionaries too
  });
  it('a reminder not written "HH:MM", and a duration the editor has no chip for', () => {
    expect(broken((f) => { f.templates[2].activities[0].reminder = '8:00'; })).toEqual(['templates[2].activities[0]: the editor would refuse its time']);
    expect(broken((f) => { f.templates[2].activities[0].reminder = 800 as never; })).toEqual(['templates[2].activities[0]: reminder must be "HH:MM" or left out']);
    expect(broken((f) => { f.templates[2].activities[0].reminder = null; })).toEqual([]);
    expect(broken((f) => { delete f.templates[2].activities[0].reminder; })).toEqual([]);
    expect(broken((f) => { f.templates[2].activities[0].duration = '10d' as never; })).toEqual(['templates[2].activities[0]: duration must be one of 21d, 4w, 3m or left out']);
  });
  it('a frequency the engine would not accept', () => {
    const freq = (i: number, j: number, rule: unknown) => broken((f) => { f.templates[i].activities[j].freq = rule as never; });
    expect(freq(0, 0, { type: 'monthly' })).toEqual(['templates[0].activities[0]: freq.type must be one of daily, everyN, weekdays, perWeek, cycle']);
    expect(freq(0, 0, undefined)).toHaveLength(1);
    const lacks = (type: string) => [`templates[0].activities[0]: freq lacks what "${type}" needs (n, times, days 0 to 6 or steps)`];
    expect(freq(0, 0, { type: 'everyN' })).toEqual(lacks('everyN'));
    expect(freq(0, 0, { type: 'everyN', n: 2.5 })).toEqual(lacks('everyN'));
    expect(freq(0, 0, { type: 'perWeek', times: '3' })).toEqual(lacks('perWeek'));
    expect(freq(0, 0, { type: 'weekdays', days: [1, 7] })).toEqual(lacks('weekdays'));
    expect(freq(0, 0, { type: 'weekdays', days: [1, 1] })).toEqual(lacks('weekdays'));
    expect(freq(0, 0, { type: 'cycle' })).toEqual(lacks('cycle'));
    expect(freq(0, 0, { type: 'everyN', n: 31 })).toEqual(['templates[0].activities[0]: freq is refused by the engine (everyN.range)']);
    expect(freq(0, 0, { type: 'perWeek', times: 8 })).toEqual(['templates[0].activities[0]: freq is refused by the engine (perWeek.range)']);
    expect(freq(0, 0, { type: 'weekdays', days: [] })).toEqual(['templates[0].activities[0]: freq is refused by the engine (weekdays.empty)']);
    expect(freq(0, 0, { type: 'cycle', steps: [{ label: 'cycleSteps.rest', rest: true }] })).toEqual(['templates[0].activities[0]: freq is refused by the engine (cycle.noActiveStep)']);
    expect(freq(0, 0, { type: 'everyN', n: 2, anchor: 'anchored' })).toEqual(['templates[0].activities[0]: freq.anchor must be calendar or relative']);
  });
  it('a template with no activity, or with more than can be active at once', () => {
    expect(broken((f) => { f.templates[3].activities = []; })).toEqual(['templates[3]: a template has 1 to 5 activities']);
    expect(broken((f) => { f.templates[3].activities = [...f.templates[3].activities, ...f.templates[3].activities]; })).toEqual(['templates[3]: a template has 1 to 5 activities']);
    expect(broken((f) => { f.templates[3].activities = [...f.templates[3].activities, ...f.templates[4].activities]; })).toEqual([]);
  });
  it('says everything wrong at once, each with where it is', () => {
    const errors = broken((f) => {
      f.templates[0].activities[0].icon = 'x';
      f.templates[1].activities[1].color = 'red';
      f.templates[4].activities[0].reminder = 'noon';
    });
    expect(errors.map((e) => e.split(':')[0])).toEqual(['templates[0].activities[0]', 'templates[1].activities[1]', 'templates[4].activities[0]']);
  });
});

describe('what each template creates', () => {
  /** A created activity as the review shows it: its name, its frequency in words, and what sets it apart. */
  const shown = (a: Activity, lang: Lang) => [a.name, freqLabel(a.freq, lang), a.icon, a.color, a.record, a.reminder].join(' | ');
  const EXPECTED: Record<string, Record<Lang, string[]>> = {
    pushPullLegs: {
      en: ['Train | Cycle: Push › Pull › Legs › rest | barbell | amber | check | 08:00'],
      es: ['Entrenar | Ciclo: Empuje › Jalón › Pierna › descanso | barbell | amber | check | 08:00'],
    },
    skincare: {
      en: ['Retinol | Every other day | star | accent | check | 21:00', 'Cleanse | Every day | water | sky | check | 21:00'],
      es: ['Retinol | Día por medio | star | accent | check | 21:00', 'Limpieza | Todos los días | water | sky | check | 21:00'],
    },
    treatment: {
      en: ['Treatment | Every other day | pill | teal | check | 08:00'],
      es: ['Tratamiento | Día por medio | pill | teal | check | 08:00'],
    },
    morning: {
      en: ['Drink water | Every day | water | sky | check | 07:00', 'Stretch | Every day | meditate | teal | check | 07:00', 'Read 10 minutes | Every day | book | accent | minutes | 07:00'],
      es: ['Tomar agua | Todos los días | water | sky | check | 07:00', 'Estirar | Todos los días | meditate | teal | check | 07:00', 'Leer 10 minutos | Todos los días | book | accent | minutes | 07:00'],
    },
    study: {
      en: ['Study | 3 times a week | study | amber | check | 18:00', 'Review | Mon · Wed · Fri | write | accent | check | 18:00'],
      es: ['Estudiar | 3 veces por semana | study | amber | check | 18:00', 'Repasar | Lun · Mié · Vie | write | accent | check | 18:00'],
    },
  };
  for (const tpl of TEMPLATES) {
    for (const lang of LANGS) {
      it(`${tpl.id}: its activities, named and worded in the app's language (${lang})`, () => {
        const made = built(tpl.id, lang);
        expect(made.map((a) => shown(a, lang))).toEqual(EXPECTED[tpl.id][lang]);
        for (const a of made) {
          expect(a).toMatchObject({ start: TODAY, archived: false, unit: null, minimal: null });
          expect(validateDraft(a), a.name).toEqual([]); // the editor would take it as it is
        }
        expect(new Set(made.map((a) => a.id)).size).toBe(made.length);
      });
    }
  }
  it('says each template in both languages, by its own name and line', () => {
    expect(TEMPLATES.map((tpl) => t(tpl.name, undefined, 'en'))).toEqual(['Push / Pull / Legs', 'Skincare', 'Treatment every other day', 'Morning routine', 'Study']);
    expect(TEMPLATES.map((tpl) => t(tpl.name, undefined, 'es'))).toEqual(['Empuje / Jalón / Pierna', 'Cuidado de la piel', 'Tratamiento día por medio', 'Rutina de la mañana', 'Estudio']);
    for (const lang of LANGS) for (const tpl of TEMPLATES) expect(t(tpl.about, undefined, lang), `${tpl.id} (${lang})`).toMatch(/\.$/);
  });
  it('gives the cycle a rest step that waits until you do it, in the steps the editor lights its P/U/L chip for', () => {
    for (const lang of LANGS) {
      const [train] = built('pushPullLegs', lang);
      expect(train.freq).toMatchObject({ type: 'cycle', anchor: 'relative', steps: localizedCycleSteps(lang) });
      expect(train.end).toBeNull();
    }
  });
  it('follows the calendar for the retinol and the treatment, which ends after 21 days, 11 of them due', () => {
    const [retinol, cleanse] = built('skincare', 'en');
    expect(retinol.freq).toMatchObject({ type: 'everyN', n: 2, anchor: 'calendar' });
    expect([retinol.end, cleanse.end]).toEqual([null, null]);
    const [treatment] = built('treatment', 'es');
    expect(treatment.freq).toMatchObject({ type: 'everyN', n: 2, anchor: 'calendar' });
    expect(treatment.end).toBe(T(20));
    expect(courseDay(treatment, TODAY)).toEqual({ n: 1, total: 11 });
    expect(courseDay(treatment, T(20))).toEqual({ n: 11, total: 11 });
  });
  it("fills in every parameter of the frequency, as the editor's own drafts have them, so a change of type there loses nothing", () => {
    const draft = newDraft('d', TODAY).freq;
    for (const tpl of TEMPLATES) {
      for (const a of built(tpl.id, 'es')) expect(Object.keys(a.freq).sort(), a.name).toEqual(Object.keys(draft).sort());
    }
    const [water] = built('morning', 'es');
    expect(water.freq).toMatchObject({ type: 'daily', n: draft.n, days: draft.days, times: draft.times, steps: draft.steps });
  });
  it('starts each one on the day it is created, whatever day that is', () => {
    expect(built('treatment', 'en', '2027-02-10')[0]).toMatchObject({ start: '2027-02-10', end: '2027-03-02' });
  });
  it('makes plain activities: a backup saves them and takes them back as they are, like any other', () => {
    // Nothing of a template is stored but the activities it created, so there is nothing more to export or to delete.
    const all = TEMPLATES.flatMap((tpl) => built(tpl.id, 'es'));
    const read = parseBackup(toBackup(all, [], {}));
    expect(read.ok && read.backup.activities).toEqual(all);
  });
});

describe('"Push / Pull / Legs" from the day it is created (TR-93)', () => {
  const { y, m, d } = parseKey(TODAY);
  for (const lang of LANGS) {
    const letters = { en: ['P', 'U', 'L'], es: ['E', 'J', 'P'] }[lang];
    const steps = localizedCycleSteps(lang).map((s) => s.label);
    it(`gives Month's grid its three steps and the rest, starting today (${lang})`, () => {
      const [train] = built('pushPullLegs', lang);
      const row = buildMonthGrid([train], y, m, TODAY, NO_LOGS).rows[0];
      const from = (offset: number) => row.cells[d - 1 + offset];
      expect(row.cells.slice(0, d - 1).every((c) => c.state === 'none')).toBe(true); // the days before it existed
      expect(from(0)).toMatchObject({ state: 'pending', letter: letters[0], step: steps[0], isToday: true, editable: true });
      expect(from(1)).toMatchObject({ state: 'future', letter: letters[1], step: steps[1] });
      expect(from(2)).toMatchObject({ state: 'future', letter: letters[2], step: steps[2] });
      expect(from(3)).toMatchObject({ state: 'none', letter: '', step: '' }); // the rest
      expect([4, 5, 6, 7].map((o) => `${from(o).state} ${from(o).letter}`)).toEqual([`future ${letters[0]}`, `future ${letters[1]}`, `future ${letters[2]}`, 'none ']);
    });
    it(`plans a reminder for each step and none for the rest, from today (${lang})`, () => {
      const [train] = built('pushPullLegs', lang);
      const plan = planReminders([train], TODAY, NO_LOGS, { days: 8, morningSummary: true, morningTime: '08:00', texts: words(lang) });
      expect(plan.map((p) => p.date)).toEqual([T(0), T(1), T(2), T(4), T(5), T(6)]);
      expect(plan.map((p) => p.title)).toEqual([0, 1, 2, 0, 1, 2].map((i) => t('reminders.dueTodayStep', { name: train.name, step: steps[i] }, lang)));
      expect(plan.every((p) => p.kind === 'activity' && p.time === '08:00' && p.activityId === train.id)).toBe(true);
    });
  }
  it('waits: a day not done, the next day is still that step', () => {
    const [train] = built('pushPullLegs', 'en');
    expect(cycleStep(train, T(1), NO_LOGS)?.label).toBe('Push');
    expect(cycleStep(train, T(1), (_, date) => (date === TODAY ? 'done' : null))?.label).toBe('Pull');
  });
});

describe("a template's activities and the limit of 5 active ones (TR-93, TR-68)", () => {
  const here = (count: number, extra: Partial<Activity> = {}): Activity[] => Array.from({ length: count }, (_, i) => ({ ...newDraft(`h${i}`, T(-30)), name: `h${i}`, ...extra }));
  const morning = () => built('morning', 'en');
  it('fit when there is a place for each', () => {
    expect(templateFit([], morning(), TODAY)).toBe(3);
    expect(templateFit(here(2), morning(), TODAY)).toBe(3);
  });
  it('fit in part when there are fewer places than activities: as many as there are places', () => {
    expect(templateFit(here(3), morning(), TODAY)).toBe(2);
    expect(templateFit(here(4), morning(), TODAY)).toBe(1);
    expect(templateFit(here(4), morning().slice(0, 1), TODAY)).toBe(1); // one left out twice over: the choice now fits
  });
  it('do not fit at all when 5 are active already, or more', () => {
    expect(templateFit(here(5), morning(), TODAY)).toBe(0);
    expect(templateFit(here(6), built('pushPullLegs', 'es'), TODAY)).toBe(0);
  });
  it('take no place from an archived activity or one that has ended, which are not active', () => {
    expect(templateFit([...here(2), ...here(3, { archived: true })], morning(), TODAY)).toBe(3);
    expect(templateFit([...here(2), ...here(3, { end: T(-1) })], morning(), TODAY)).toBe(3);
    expect(templateFit([...here(4), ...here(1, { end: TODAY })], morning(), TODAY)).toBe(0); // its last day is today: still active
  });
  it('count a chosen activity changed to have ended already as taking no place', () => {
    const [water, stretch, read] = morning();
    expect(templateFit(here(4), [{ ...water, start: T(-9), end: T(-2) }, stretch, read], TODAY)).toBe(2);
  });
});

describe('what the review says when the chosen activities do not all fit (TR-93)', () => {
  it('nothing when they fit', () => {
    expect(fitNotice(3, 3, 'en')).toBeNull();
    expect(fitNotice(1, 1, 'es')).toBeNull();
    expect(fitNotice(0, 0, 'en')).toBeNull();
  });
  it('how many fit and how many can be active at a time, and to leave some out', () => {
    expect(fitNotice(2, 3, 'en')).toBe('Only 2 of these 3 fit: 5 activities can be active at a time. Leave some out to continue.');
    expect(fitNotice(1, 3, 'en')).toBe('Only 1 of these 3 fits: 5 activities can be active at a time. Leave some out to continue.');
    expect(fitNotice(2, 3, 'es')).toBe('Solo caben 2 de estas 3: puede haber 5 actividades activas a la vez. Quita algunas para continuar.');
    expect(fitNotice(1, 2, 'es')).toBe('Solo cabe 1 de estas 2: puede haber 5 actividades activas a la vez. Quita algunas para continuar.');
  });
  it('that none fits, and to archive one first, since leaving some out would not help', () => {
    expect(fitNotice(0, 3, 'en')).toBe('None of these fit: 5 activities can be active at a time. To add them, first archive one you no longer use (its history is kept).');
    expect(fitNotice(0, 1, 'en')).toBe("It doesn't fit: 5 activities can be active at a time. To add it, first archive one you no longer use (its history is kept).");
    expect(fitNotice(0, 2, 'es')).toBe('No cabe ninguna: puede haber 5 actividades activas a la vez. Para añadirlas, archiva primero una que ya no uses (su historial se conserva).');
    expect(fitNotice(0, 1, 'es')).toBe('No cabe: puede haber 5 actividades activas a la vez. Para añadirla, archiva primero una que ya no uses (su historial se conserva).');
  });
  it('with no word about plans or paying, so iOS can show it', () => {
    for (const lang of LANGS) {
      for (const [fit, chosen] of [[2, 3], [1, 3], [0, 3], [0, 1]]) expect(fitNotice(fit, chosen, lang), `${fit}/${chosen} ${lang}`).not.toMatch(PURCHASE_WORDS);
    }
  });
});
