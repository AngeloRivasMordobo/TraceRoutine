/**
 * Routine templates (TR-93, a Pro feature: src/store/entitlements.ts). A template creates one or more activities at
 * once, each with its frequency, colour and icon set, and each template is a living example of a different kind of
 * frequency. They are data, not code paths: `templates.json` lists them, with every text as a key of the dictionaries
 * (src/i18n/*.json), so a template reads in the app's language as a cycle's steps do (`localizedCycleSteps`). Adding
 * one is adding an entry there and its texts; `validateTemplates` says what is wrong with a file, and
 * templates.test.ts runs it on the one the app ships.
 *
 * Pure TypeScript, no React and no store: "today", the language and the ids are passed in.
 */
import { defaultRule, validateRule } from '../engine/presets';
import type { Activity, Anchor, DateKey, FrequencyRule, FrequencyType, RecordType } from '../engine/types';
import { LANGS, t, tCount, type Lang } from '../i18n';
import { FREE_ACTIVE_LIMIT, passesActiveLimit } from '../store/limits';
import { applyDuration, validateDraft, type DurationKind } from '../ui/editor/editorModel';
import file from './templates.json';

/** The format of templates.json this build reads. */
export const TEMPLATES_VERSION = 1;

/** A cycle's step: `label` is a key of the dictionaries ("cycleSteps.push"). */
export interface TemplateStep {
  label: string;
  rest?: boolean;
}

/** A frequency as the engine's `FrequencyRule` has it, its steps named by keys of the dictionaries. */
export interface TemplateRule {
  type: FrequencyType;
  n?: number;
  days?: number[];
  times?: number;
  steps?: TemplateStep[];
  anchor?: Anchor;
}

/** One activity a template creates. `name`, `unit` and `minimal` are keys of the dictionaries. */
export interface TemplateActivity {
  name: string;
  /** One of the editor's icons (`ICON_KEYS`) and one of the four activity hues (`ACTIVITY_COLOR_KEYS`). */
  icon: string;
  color: string;
  record: RecordType;
  /** The unit of an activity logged as an amount ("pages"). */
  unit?: string;
  minimal?: string;
  /** "HH:MM", or none: no reminder. */
  reminder?: string | null;
  /** How long it lasts, counted from the day it is created, as the editor's end-date chips count; none: no end. */
  duration?: DurationKind | null;
  freq: TemplateRule;
}

/** `id` names the template in the code and in analytics; `name` and `about` are keys of the dictionaries. */
export interface Template {
  id: string;
  name: string;
  about: string;
  activities: TemplateActivity[];
}

/** The templates the app ships, in the gallery's order. templates.test.ts checks the file with `validateTemplates`. */
export const TEMPLATES: readonly Template[] = (file as unknown as { templates: Template[] }).templates;

export const templateById = (id: string): Template | undefined => TEMPLATES.find((tpl) => tpl.id === id);

/** What a template may name: the editor's icons and the activity hues. Passed in, since both live with React Native. */
export interface TemplateVocab {
  icons: readonly string[];
  colors: readonly string[];
}

const FREQUENCY_TYPES: readonly FrequencyType[] = ['daily', 'everyN', 'weekdays', 'perWeek', 'cycle'];
const RECORD_TYPES: readonly RecordType[] = ['check', 'minutes', 'amount'];
const DURATIONS: readonly DurationKind[] = ['21d', '4w', '3m'];
/** The most characters the editor's fields take: a name, a minimum, a cycle's step. A unit has no cap there; 20 is ample. */
const MAX = { name: 30, minimal: 40, step: 14, unit: 20 } as const;
/** An id is a word of letters and digits, short enough for an analytics property (`sanitize`). */
const ID = /^[a-zA-Z][a-zA-Z0-9]{0,23}$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/**
 * Everything wrong with a templates file, one line each; none when the app can use it as it is. It checks the shape,
 * that every text is a key both dictionaries have (and fits the editor's fields), that icons and colours are ones the
 * editor offers, that each frequency is one the engine accepts (`validateRule`), and that a template has between one
 * activity and as many as can be active at once: one with more could never be created whole. Last, each activity
 * is built in each language and put through the editor's own check (`validateDraft`), which is what refuses a reminder
 * not written "HH:MM" and an amount with no unit.
 */
export function validateTemplates(data: unknown, vocab: TemplateVocab): string[] {
  if (!isObject(data) || data.version !== TEMPLATES_VERSION || !Array.isArray(data.templates) || !data.templates.length) {
    return [`not a templates file of version ${TEMPLATES_VERSION} with at least one template`];
  }
  const errors: string[] = [];
  /** A key of the dictionaries with a text of at most `max` characters in every language. */
  const text = (key: unknown, where: string, max = Infinity): boolean => {
    let ok = true;
    for (const lang of LANGS) {
      const said = typeof key === 'string' && key ? t(key, undefined, lang) : null;
      if (said === null || said === key || !said.trim()) errors.push(`${where}: no text for ${JSON.stringify(key)} (${lang})`);
      else if (said.length > max) errors.push(`${where}: "${said}" is over ${max} characters (${lang})`);
      else continue;
      ok = false;
    }
    return ok;
  };
  const ids = new Set<string>();
  data.templates.forEach((tpl: unknown, i: number) => {
    const at = `templates[${i}]`;
    if (!isObject(tpl)) return void errors.push(`${at}: not a template`);
    if (typeof tpl.id !== 'string' || !ID.test(tpl.id)) errors.push(`${at}: id must be a word of letters and digits, 24 at most`);
    else if (ids.has(tpl.id)) errors.push(`${at}: id "${tpl.id}" is used twice`);
    else ids.add(tpl.id);
    text(tpl.name, `${at}.name`);
    text(tpl.about, `${at}.about`);
    if (!Array.isArray(tpl.activities) || !tpl.activities.length || tpl.activities.length > FREE_ACTIVE_LIMIT) {
      return void errors.push(`${at}: a template has 1 to ${FREE_ACTIVE_LIMIT} activities`);
    }
    const before = errors.length;
    tpl.activities.forEach((a: unknown, j: number) => activityErrors(a, `${at}.activities[${j}]`, vocab, text, errors));
    if (errors.length > before) return;
    // What the app will save, checked as the editor checks a form before Create: a reminder that is no "HH:MM", an
    // amount with no unit.
    const built = LANGS.map((lang) => templateActivities(tpl as unknown as Template, { today: '2026-01-01', lang, newId: () => 'check' }));
    tpl.activities.forEach((_: unknown, j: number) => {
      for (const e of new Set(built.flatMap((made) => validateDraft(made[j])))) errors.push(`${at}.activities[${j}]: the editor would refuse its ${e}`);
    });
  });
  return errors;
}

function activityErrors(a: unknown, at: string, vocab: TemplateVocab, text: (key: unknown, where: string, max?: number) => boolean, errors: string[]): void {
  if (!isObject(a)) return void errors.push(`${at}: not an activity`);
  text(a.name, `${at}.name`, MAX.name);
  if (typeof a.icon !== 'string' || !vocab.icons.includes(a.icon)) errors.push(`${at}: icon ${JSON.stringify(a.icon)} is not one of the editor's`);
  if (typeof a.color !== 'string' || !vocab.colors.includes(a.color)) errors.push(`${at}: color ${JSON.stringify(a.color)} is not one of the activity hues`);
  if (!RECORD_TYPES.includes(a.record as RecordType)) errors.push(`${at}: record must be one of ${RECORD_TYPES.join(', ')}`);
  if (a.unit !== undefined) text(a.unit, `${at}.unit`, MAX.unit);
  if (a.minimal !== undefined) text(a.minimal, `${at}.minimal`, MAX.minimal);
  if (a.reminder !== undefined && a.reminder !== null && typeof a.reminder !== 'string') errors.push(`${at}: reminder must be "HH:MM" or left out`);
  if (a.duration !== undefined && a.duration !== null && !DURATIONS.includes(a.duration as DurationKind)) errors.push(`${at}: duration must be one of ${DURATIONS.join(', ')} or left out`);
  const f = a.freq;
  if (!isObject(f) || !FREQUENCY_TYPES.includes(f.type as FrequencyType)) return void errors.push(`${at}: freq.type must be one of ${FREQUENCY_TYPES.join(', ')}`);
  if (f.anchor !== undefined && f.anchor !== 'calendar' && f.anchor !== 'relative') errors.push(`${at}: freq.anchor must be calendar or relative`);
  // Each type's own parameter, of the kind the engine reads; `validateRule` then checks its range.
  let shaped = true;
  if (f.type === 'everyN' && !isInt(f.n, 1, Infinity)) shaped = false;
  if (f.type === 'perWeek' && !isInt(f.times, 1, Infinity)) shaped = false;
  if (f.type === 'weekdays' && !(Array.isArray(f.days) && f.days.every((d) => isInt(d, 0, 6)) && new Set(f.days).size === f.days.length)) shaped = false;
  if (f.type === 'cycle') {
    if (!Array.isArray(f.steps) || !f.steps.every((s) => isObject(s) && (s.rest === undefined || typeof s.rest === 'boolean'))) shaped = false;
    else f.steps.forEach((s: Record<string, unknown>, k: number) => text(s.label, `${at}.freq.steps[${k}]`, MAX.step));
  }
  if (!shaped) return void errors.push(`${at}: freq lacks what "${String(f.type)}" needs (n, times, days 0 to 6 or steps)`);
  for (const e of validateRule(f as unknown as FrequencyRule)) errors.push(`${at}: freq is refused by the engine (${e})`);
}

/** The frequency an activity is saved with: every parameter filled in, as the editor's drafts have them, so changing its type there loses nothing. */
function ruleOf(freq: TemplateRule, say: (key: string) => string): FrequencyRule {
  const { steps, ...rest } = freq;
  return { ...defaultRule(), ...rest, ...(steps ? { steps: steps.map((s) => (s.rest ? { label: say(s.label), rest: true } : { label: say(s.label) })) } : {}) };
}

/**
 * The activities a template creates, in its order, named in `lang`, starting `today` (so a cycle's first step, and a
 * treatment's first day, is the day it is created). Nothing is saved: the review shows them, the editor can change
 * each one, and the store takes the chosen ones (`appStore.createActivities`).
 */
export function templateActivities(tpl: Template, opts: { today: DateKey; lang: Lang; newId: () => string }): Activity[] {
  const say = (key: string) => t(key, undefined, opts.lang);
  return tpl.activities.map((a) => ({
    id: opts.newId(),
    name: say(a.name),
    icon: a.icon,
    color: a.color,
    record: a.record,
    unit: a.unit ? say(a.unit) : null,
    minimal: a.minimal ? say(a.minimal) : null,
    start: opts.today,
    end: a.duration ? applyDuration(opts.today, a.duration) : null,
    reminder: a.reminder ?? null,
    archived: false,
    freq: ruleOf(a.freq, say),
  }));
}

/**
 * How many of `chosen`, taken in their order, the limit of active activities has a place for next to `existing`
 * (`passesActiveLimit`, TR-68). All of them: the template's choice fits and can be created.
 */
export function templateFit(existing: readonly Activity[], chosen: readonly Activity[], today: DateKey): number {
  const all = [...existing];
  let fit = 0;
  for (const a of chosen) {
    if (passesActiveLimit(all, a, today)) continue;
    all.push(a);
    fit += 1;
  }
  return fit;
}

/**
 * What the review says when the chosen activities do not all fit (TR-93): how many of them do, and how many can be
 * active at a time; null when they all fit. It states the limit and nothing else, with no word about plans or paying,
 * so it is the same on iOS and on Android. With some places left the way on is to leave some out; with none, to
 * archive an activity first.
 */
export function fitNotice(fit: number, chosen: number, lang?: Lang): string | null {
  if (fit >= chosen) return null;
  const limit = FREE_ACTIVE_LIMIT;
  return fit > 0 ? tCount('templates.fit', fit, { total: chosen, limit }, lang) : tCount('templates.fitNone', chosen, { limit }, lang);
}
