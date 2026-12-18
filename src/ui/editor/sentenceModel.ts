/**
 * The conversational editor's sentence (TR-98, design canvas 1h), an experiment no store build shows yet
 * (src/store/experiments.ts): "I want to meditate every 2 days, counting from the last time. On a bad day, 3 breaths
 * is enough." Each blank is a picker that fills the draft the form fills: the name, the frequency, what happens when
 * a day is missed (for the frequencies that ask) and the minimum version. The words come from the dictionaries; the
 * draft, its rules and its validation stay those of editorModel.ts and the engine's presets, so this file only says
 * how a draft reads. Pure TypeScript.
 */
import { describeFrequency } from '../../engine/presets';
import type { Activity, FrequencyRule } from '../../engine/types';
import { t, weekdayNames, type Lang } from '../../i18n';
import type { DraftError } from './editorModel';

/** The blanks of the sentence, in the order it reads them. */
export const BLANKS = ['name', 'frequency', 'anchor', 'minimal'] as const;
export type Blank = (typeof BLANKS)[number];

/** What each blank is called: the label of the form's field for it, which a screen reader reads before its value. */
export const BLANK_LABEL: Record<Blank, string> = { name: 'editor.name', frequency: 'editor.frequency', anchor: 'anchor.title', minimal: 'editor.minimal' };

/** The canvas's shortcuts under the sentence: "every 2 days", "3× a week", "M-W-F", as the form's presets of those names. */
export const SENTENCE_SHORTCUTS = ['everyOtherDay', 'threePerWeek', 'mwf'] as const;

/** The ranges the form's steppers give "every N days" and "times a week", which validateRule keeps. */
export const EVERY_N_RANGE = { min: 1, max: 30 } as const;
export const PER_WEEK_RANGE = { min: 1, max: 7 } as const;
/** The lengths the form's fields give a name and a minimum. */
export const NAME_MAX = 30;
export const MINIMAL_MAX = 40;

/**
 * The errors the sentence has a blank for: a missing name, and the frequency's own. Any other (a unit, a date, a
 * reminder's time) belongs to a field only the form has, so Create opens the form on it.
 */
export const SENTENCE_ERRORS: readonly DraftError[] = ['name', 'everyN', 'days', 'perWeek', 'cycle'];

/** Whether a rule asks what happens when a day is missed: every N days and a cycle, as in the form. */
export const offersAnchor = (rule: FrequencyRule): boolean => rule.type === 'everyN' || rule.type === 'cycle';

/** A blank as the sentence writes it: its words, and whether they are the draft's or only an invitation to fill it. */
export interface BlankText { text: string; filled: boolean }

/** "Monday, Wednesday and Friday", "lunes, miércoles y viernes". */
function listed(items: string[], lang: Lang): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${t('conversation.and', undefined, lang)} ${items[items.length - 1]}`;
}

/** How often, as the sentence says it: "every 2 days", "every Monday, Wednesday and Friday", "3 times a week". */
export function frequencyPhrase(rule: FrequencyRule, lang: Lang): BlankText {
  const d = describeFrequency(rule);
  const say = (key: string, params?: Record<string, string | number>) => t(`conversation.${key}`, params, lang);
  switch (d.kind) {
    case 'daily':
      return { text: say('freqDaily'), filled: true };
    case 'everyN':
      return { text: say('freqEveryN', { n: d.n }), filled: true };
    case 'weekdays': {
      const names = weekdayNames(lang);
      const days = [1, 2, 3, 4, 5, 6, 0].filter((day) => d.days.includes(day)).map((day) => names[day]);
      return days.length ? { text: say('freqWeekdays', { days: listed(days, lang) }), filled: true } : { text: say('freqNoDays'), filled: false };
    }
    case 'perWeek':
      return { text: d.times === 1 ? say('freqPerWeekOne') : say('freqPerWeek', { times: d.times }), filled: true };
    case 'cycle':
      return d.steps.length ? { text: say('freqCycle', { steps: d.steps.map((s) => s.label).join(', ') }), filled: true } : { text: say('freqNoSteps'), filled: false };
  }
}

/** What happens when a day is missed, as the sentence says it; null for a rule that does not ask. */
export function anchorPhrase(rule: FrequencyRule, lang: Lang): BlankText | null {
  if (!offersAnchor(rule)) return null;
  const relative = rule.anchor === 'relative';
  const key = rule.type === 'cycle' ? (relative ? 'cycleRelative' : 'cycleCalendar') : relative ? 'anchorRelative' : 'anchorCalendar';
  return { text: t(`conversation.${key}`, undefined, lang), filled: true };
}

/** The words of each blank for a draft; the anchor's is null when the frequency does not ask. */
export function blankTexts(draft: Activity, lang: Lang): Record<Blank, BlankText | null> {
  const name = draft.name.trim();
  const minimal = (draft.minimal ?? '').trim();
  return {
    name: name ? { text: name, filled: true } : { text: t('conversation.nameBlank', undefined, lang), filled: false },
    frequency: frequencyPhrase(draft.freq, lang),
    anchor: anchorPhrase(draft.freq, lang),
    minimal: minimal ? { text: minimal, filled: true } : { text: t('conversation.minimalBlank', undefined, lang), filled: false },
  };
}

/** A piece of the sentence: words as they are, or a blank with the punctuation that follows it glued on (`tail`). */
export type SentencePiece = { kind: 'words'; text: string } | ({ kind: 'blank'; blank: Blank; tail: string } & BlankText);

/**
 * The sentence for a draft, piece by piece, in the order it reads: the dictionary's sentence, with the anchor's clause
 * when the frequency asks what happens on a missed day, each `{blank}` filled from the draft.
 */
export function sentencePieces(draft: Activity, lang: Lang): SentencePiece[] {
  const texts = blankTexts(draft, lang);
  const template = t(texts.anchor ? 'conversation.sentenceAnchor' : 'conversation.sentence', undefined, lang);
  const pieces: SentencePiece[] = [];
  template.split(/\{(\w+)\}/).forEach((chunk, i) => {
    if (i % 2) {
      const blank = chunk as Blank;
      const text = texts[blank];
      if (text) pieces.push({ kind: 'blank', blank, tail: '', ...text });
      return;
    }
    // Punctuation right after a blank stays with it, so a line never starts with a comma.
    const [, tail, rest] = /^(\S*)\s*([\s\S]*)$/.exec(chunk) ?? [];
    const before = pieces[pieces.length - 1];
    if (tail && before?.kind === 'blank') before.tail = tail;
    const words = (before?.kind === 'blank' ? rest : chunk).trim();
    if (words) pieces.push({ kind: 'words', text: words });
  });
  return pieces;
}

/** The whole sentence as one line of text. */
export function sentenceText(draft: Activity, lang: Lang): string {
  return sentencePieces(draft, lang).map((p) => (p.kind === 'blank' ? `${p.text}${p.tail}` : p.text)).join(' ');
}
