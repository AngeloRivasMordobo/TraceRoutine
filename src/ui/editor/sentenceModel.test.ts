import { describe, expect, it } from 'vitest';
import type { Activity, FrequencyRule } from '../../engine';
import { applyPreset, defaultRule, PRESET_IDS, validateRule } from '../../engine/presets';
import { LANGS, localizedCycleSteps, t, type Lang } from '../../i18n';
import { ERROR_ORDER, newDraft, validateDraft } from './editorModel';
import { anchorPhrase, BLANK_LABEL, BLANKS, blankTexts, EVERY_N_RANGE, frequencyPhrase, offersAnchor, PER_WEEK_RANGE, SENTENCE_ERRORS, SENTENCE_SHORTCUTS, sentencePieces, sentenceText } from './sentenceModel';

const rule = (freq: Partial<FrequencyRule>): FrequencyRule => ({ ...defaultRule(), ...freq });
const draft = (over: Partial<Activity> = {}, freq: Partial<FrequencyRule> = {}): Activity => ({ ...newDraft('a', '2026-08-27'), ...over, freq: rule({ type: 'everyN', n: 2, anchor: 'calendar', ...freq }) });

describe("the conversational editor's sentence (TR-98, canvas 1h)", () => {
  it('reads as the canvas writes it, in both languages', () => {
    expect(sentenceText(draft({ name: 'meditar', minimal: '3 respiraciones' }, { anchor: 'relative' }), 'es')).toBe('Quiero meditar cada 2 días, contando desde la última vez. En un día malo me vale con 3 respiraciones.');
    expect(sentenceText(draft({ name: 'meditate', minimal: '3 breaths' }, { anchor: 'relative' }), 'en')).toBe('I want to meditate every 2 days, counting from the last time. On a bad day, 3 breaths is enough.');
  });
  it('says each frequency in words a sentence takes, with no jargon', () => {
    const say = (freq: Partial<FrequencyRule>, lang: Lang) => frequencyPhrase(rule(freq), lang).text;
    const cases: [Partial<FrequencyRule>, string, string][] = [
      [{ type: 'daily' }, 'every day', 'todos los días'],
      [{ type: 'everyN', n: 1 }, 'every day', 'todos los días'],
      [{ type: 'everyN', n: 2 }, 'every 2 days', 'cada 2 días'],
      [{ type: 'everyN', n: 30 }, 'every 30 days', 'cada 30 días'],
      [{ type: 'weekdays', days: [5, 1, 3] }, 'every Monday, Wednesday and Friday', 'cada lunes, miércoles y viernes'],
      [{ type: 'weekdays', days: [0, 6] }, 'every Saturday and Sunday', 'cada sábado y domingo'],
      [{ type: 'weekdays', days: [2] }, 'every Tuesday', 'cada martes'],
      [{ type: 'perWeek', times: 3 }, '3 times a week', '3 veces por semana'],
      [{ type: 'perWeek', times: 1 }, 'once a week', 'una vez por semana'],
    ];
    for (const [freq, en, es] of cases) expect([say(freq, 'en'), say(freq, 'es')], JSON.stringify(freq)).toEqual([en, es]);
    expect(say({ type: 'cycle', steps: localizedCycleSteps('en') }, 'en')).toBe('in a cycle of Push, Pull, Legs, Rest');
    expect(say({ type: 'cycle', steps: localizedCycleSteps('es') }, 'es')).toBe('en un ciclo de Empuje, Jalón, Pierna, Descanso');
    for (const lang of LANGS) {
      for (const id of PRESET_IDS) {
        const phrase = frequencyPhrase(applyPreset(defaultRule(), id, { cycleSteps: localizedCycleSteps(lang) }), lang);
        expect(phrase.filled, id).toBe(true);
        expect(phrase.text, id).not.toMatch(/\{\w+\}|anchor|relative|anclad|relativ/i);
      }
    }
  });
  it('asks what happens on a missed day only where the form does: every N days and a cycle', () => {
    expect((['daily', 'everyN', 'weekdays', 'perWeek', 'cycle'] as const).filter((type) => offersAnchor(rule({ type })))).toEqual(['everyN', 'cycle']);
    const say = (freq: Partial<FrequencyRule>, lang: Lang) => anchorPhrase(rule(freq), lang)?.text ?? null;
    expect([say({ type: 'everyN', anchor: 'calendar' }, 'en'), say({ type: 'everyN', anchor: 'relative' }, 'en')]).toEqual(['following the calendar', 'counting from the last time']);
    expect([say({ type: 'everyN', anchor: 'calendar' }, 'es'), say({ type: 'everyN', anchor: 'relative' }, 'es')]).toEqual(['siguiendo el calendario', 'contando desde la última vez']);
    expect([say({ type: 'cycle', anchor: 'calendar' }, 'en'), say({ type: 'cycle', anchor: 'relative' }, 'en')]).toEqual(['which moves on anyway', 'which waits until I do it']);
    expect([say({ type: 'cycle', anchor: 'calendar' }, 'es'), say({ type: 'cycle', anchor: 'relative' }, 'es')]).toEqual(['que avanza igual', 'que espera a que lo haga']);
    for (const type of ['daily', 'weekdays', 'perWeek'] as const) expect(say({ type, anchor: 'relative' }, 'en'), type).toBeNull();
    // The sentence then has no such clause.
    expect(sentenceText(draft({ name: 'read', minimal: '1 page' }, { type: 'perWeek', times: 3 }), 'en')).toBe('I want to read 3 times a week. On a bad day, 1 page is enough.');
    expect(sentenceText(draft({ name: 'entrenar', minimal: '' }, { type: 'cycle', anchor: 'relative', steps: localizedCycleSteps('es') }), 'es')).toBe('Quiero entrenar en un ciclo de Empuje, Jalón, Pierna, Descanso, que espera a que lo haga. En un día malo me vale con algo pequeño.');
  });
  it('invites to fill a blank the draft leaves empty, and says so', () => {
    const empty = draft({ name: '  ', minimal: '' }, { type: 'weekdays', days: [] });
    expect(blankTexts(empty, 'en')).toEqual({ name: { text: 'what?', filled: false }, frequency: { text: 'on which days?', filled: false }, anchor: null, minimal: { text: 'something small', filled: false } });
    expect(blankTexts(empty, 'es')).toEqual({ name: { text: '¿qué?', filled: false }, frequency: { text: '¿qué días?', filled: false }, anchor: null, minimal: { text: 'algo pequeño', filled: false } });
    expect(frequencyPhrase(rule({ type: 'cycle', steps: [] }), 'en')).toEqual({ text: 'in a cycle', filled: false });
    // A new activity's draft: every other day, following the calendar, with nothing typed yet.
    expect(sentenceText(newDraft('n', '2026-08-27'), 'en')).toBe('I want to what? every 2 days, following the calendar. On a bad day, something small is enough.');
    expect(blankTexts(draft({ name: ' Walk ', minimal: ' 10 min ' }), 'en')).toMatchObject({ name: { text: 'Walk', filled: true }, minimal: { text: '10 min', filled: true } });
  });
  it('comes in pieces: words, and each blank with the punctuation after it', () => {
    const d = draft({ name: 'meditate', minimal: '3 breaths' }, { anchor: 'relative' });
    expect(sentencePieces(d, 'en')).toEqual([
      { kind: 'words', text: 'I want to' },
      { kind: 'blank', blank: 'name', text: 'meditate', filled: true, tail: '' },
      { kind: 'blank', blank: 'frequency', text: 'every 2 days', filled: true, tail: ',' },
      { kind: 'blank', blank: 'anchor', text: 'counting from the last time', filled: true, tail: '.' },
      { kind: 'words', text: 'On a bad day,' },
      { kind: 'blank', blank: 'minimal', text: '3 breaths', filled: true, tail: '' },
      { kind: 'words', text: 'is enough.' },
    ]);
    expect(sentencePieces(d, 'es').map((p) => (p.kind === 'blank' ? `[${p.blank}]${p.tail}` : p.text))).toEqual(['Quiero', '[name]', '[frequency],', '[anchor].', 'En un día malo me vale con', '[minimal].']);
    expect(sentencePieces(draft({}, { type: 'daily' }), 'en').map((p) => (p.kind === 'blank' ? `[${p.blank}]${p.tail}` : p.text))).toEqual(['I want to', '[name]', '[frequency].', 'On a bad day,', '[minimal]', 'is enough.']);
  });
  it("is the dictionary's sentence with its blanks filled, for every frequency, in both languages", () => {
    for (const lang of LANGS) {
      for (const id of PRESET_IDS) {
        for (const anchor of ['calendar', 'relative'] as const) {
          const d = draft({ name: 'N', minimal: 'M' }, { ...applyPreset(defaultRule(), id, { cycleSteps: localizedCycleSteps(lang) }), anchor });
          const texts = blankTexts(d, lang);
          const filled = t(texts.anchor ? 'conversation.sentenceAnchor' : 'conversation.sentence', { name: 'N', frequency: texts.frequency?.text ?? '', anchor: texts.anchor?.text ?? '', minimal: 'M' }, lang);
          expect(sentenceText(d, lang), `${lang} ${id} ${anchor}`).toBe(filled);
          expect(sentencePieces(d, lang).filter((p) => p.kind === 'blank').map((p) => (p.kind === 'blank' ? p.blank : ''))).toEqual(BLANKS.filter((b) => b !== 'anchor' || !!texts.anchor));
        }
      }
    }
  });
  it("names each blank as the form names its field, and offers the canvas's three shortcuts among the form's presets", () => {
    expect(BLANKS.map((b) => t(BLANK_LABEL[b], undefined, 'en'))).toEqual(['Name', 'Frequency', 'If you miss a day', 'Minimum version']);
    expect(BLANKS.map((b) => t(BLANK_LABEL[b], undefined, 'es'))).toEqual(['Nombre', 'Frecuencia', 'Si un día no lo haces', 'Versión mínima']);
    expect(SENTENCE_SHORTCUTS).toEqual(['everyOtherDay', 'threePerWeek', 'mwf']); // "cada 2 días", "3× semana", "L-M-V"
    for (const id of SENTENCE_SHORTCUTS) expect(PRESET_IDS).toContain(id);
  });
  it("keeps the form's ranges, which are the rule's own: every 1 to 30 days, 1 to 7 times a week", () => {
    const valid = (freq: Partial<FrequencyRule>) => validateRule(rule(freq)).length === 0;
    expect([EVERY_N_RANGE.min - 1, EVERY_N_RANGE.min, EVERY_N_RANGE.max, EVERY_N_RANGE.max + 1].map((n) => valid({ type: 'everyN', n }))).toEqual([false, true, true, false]);
    expect([PER_WEEK_RANGE.min - 1, PER_WEEK_RANGE.min, PER_WEEK_RANGE.max, PER_WEEK_RANGE.max + 1].map((times) => valid({ type: 'perWeek', times }))).toEqual([false, true, true, false]);
  });
  it('has a blank for a missing name and for each error of the frequency, and leaves the rest to the form', () => {
    expect(SENTENCE_ERRORS).toEqual(['name', 'everyN', 'days', 'perWeek', 'cycle']);
    expect(ERROR_ORDER.filter((e) => !SENTENCE_ERRORS.includes(e))).toEqual(['unit', 'start', 'endDate', 'end', 'time']);
    // What the sentence can leave wrong is what validateDraft, the form's own check, says of the draft.
    expect(validateDraft(draft({ name: '' }, { type: 'weekdays', days: [] }))).toEqual(['name', 'days']);
    expect(validateDraft(draft({ name: 'meditate' }))).toEqual([]);
  });
});
