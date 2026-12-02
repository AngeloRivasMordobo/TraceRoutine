import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { activePreset, addDays, applyPreset, eachDay, isDue, monthRange, simulatePerfect, type Activity, type DateKey, type FrequencyRule, type LogLookup, type LogState } from '../../engine';
import { DEFAULT_CYCLE_STEPS, defaultRule } from '../../engine/presets';
import { LANGS, localizedCycleSteps, t, tCount } from '../../i18n';
import { buildMonthGrid } from '../month/gridModel';
import { addCycleStep, anchorExamples, applyDuration, cycleLegend, dateToTime, DRAFT_ERROR_TEXT, editorHome, ERROR_ORDER, firstError, holdBack, holdStep, holdUnsaved, isValidTime, minimalSuggestions, moveCycleStep, newDraft, offScheduleDays, previewSummary, removeCycleStep, stepDrag, stepDropIndex, timeToDate, toggleWeekday, validateDraft, withType } from './editorModel';

const TODAY = '2026-08-27';

/** The logs of one activity, as the store's lookup gives them. */
const logsOf = (id: string, logs: Record<DateKey, LogState>): LogLookup => (a, d) => (a === id ? (logs[d] ?? null) : null);
/** The cells Month paints for the activity that month, leaving out the off days. */
const monthCells = (a: Activity, y: number, m: number, today: DateKey, L: LogLookup) => buildMonthGrid([a], y, m, today, L).rows[0].cells.filter((c) => c.state !== 'none');

describe('editor model', () => {
  it('a new draft is "every other day", anchored to the calendar, starting today', () => {
    const d = newDraft('x', TODAY);
    expect(d.freq.type).toBe('everyN');
    expect(d.freq.n).toBe(2);
    expect(d.freq.anchor).toBe('calendar');
    expect(d.start).toBe(TODAY);
    expect(validateDraft(d)).toEqual(['name']);
  });
  it('validates name, unit, dates, time and rule', () => {
    const d = { ...newDraft('x', TODAY), name: 'Read', record: 'amount' as const, unit: '', end: '2026-08-01', reminder: '25:99' };
    expect(validateDraft(d)).toEqual(['unit', 'end', 'time']);
    expect(validateDraft({ ...newDraft('x', TODAY), name: 'A', start: '2026-02-30' })).toEqual(['start']);
    expect(validateDraft({ ...newDraft('x', TODAY), name: 'A', freq: { ...defaultRule(), type: 'weekdays', days: [] } })).toEqual(['days']);
    expect(isValidTime('07:30')).toBe(true);
    expect(isValidTime('7:30')).toBe(false);
  });
  it('the cycle legend names only the steps that carry a letter (TR-90)', () => {
    expect(cycleLegend([{ label: 'Push' }, { label: 'Pull' }, { label: 'Legs' }, { label: 'Rest', rest: true }])).toBe('P=Push · U=Pull · L=Legs');
    expect(cycleLegend([{ label: 'A' }, { label: 'Rest', rest: true }, { label: 'B' }, { label: 'Rest', rest: true }])).toBe('A=A · B=B');
    expect(cycleLegend([])).toBe('');
  });
  it('a reminder time survives the round trip through the time picker, for every minute of the day (TR-107)', () => {
    for (let h = 0; h < 24; h++) {
      for (let m = 0; m < 60; m++) {
        const time = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        expect(dateToTime(timeToDate(time))).toBe(time);
      }
    }
    expect(dateToTime(timeToDate('08:00g'))).toBe('08:00');
    expect(dateToTime(timeToDate(''))).toBe('08:00');
  });
  it('opens on the time a reminder not written "HH:MM" says ("7:30", from a hand-edited backup), not on 08:00 (TR-107)', () => {
    expect(dateToTime(timeToDate('7:30'))).toBe('07:30');
    expect(dateToTime(timeToDate('19.45'))).toBe('19:45');
    expect(dateToTime(timeToDate('8 pm'))).toBe('20:00');
    expect(dateToTime(timeToDate('soon'))).toBe('08:00');
  });
  it('the picker time never depends on the device time zone or a daylight-saving change (TR-107)', () => {
    expect(timeToDate('02:30').toISOString()).toBe('2000-01-01T02:30:00.000Z');
    expect(dateToTime(new Date('2000-01-01T00:00:00Z'))).toBe('00:00');
    expect(dateToTime(new Date('2000-01-01T23:59:00Z'))).toBe('23:59');
  });
  it('anchor examples follow N', () => {
    expect(anchorExamples(2)).toEqual({ b: 3, c: 5, d: 4, e: 6 });
    expect(anchorExamples(3)).toEqual({ b: 4, c: 7, d: 5, e: 8 });
  });
  it('duration shortcuts compute an inclusive end date', () => {
    expect(applyDuration('2026-08-27', '21d')).toBe('2026-09-16');
    expect(applyDuration('2026-08-27', '4w')).toBe('2026-09-23');
    expect(applyDuration('2026-08-27', '3m')).toBe('2026-11-24');
  });
  it('tells an impossible end date apart from one before the start', () => {
    const d = { ...newDraft('x', TODAY), name: 'A' };
    expect(validateDraft({ ...d, end: '2026-02-30' })).toEqual(['endDate']);
    expect(validateDraft({ ...d, end: '2026-8-1' })).toEqual(['endDate']);
    expect(validateDraft({ ...d, end: '2026-08-01' })).toEqual(['end']);
    expect(validateDraft({ ...d, end: TODAY })).toEqual([]);
    expect(t(DRAFT_ERROR_TEXT.endDate, undefined, 'en')).toBe(t('editor.errDate', undefined, 'en'));
    expect(t(DRAFT_ERROR_TEXT.end, undefined, 'en')).toBe("The end date can't be before the start.");
  });
  it('refuses a cycle with only rest steps, with its own message (TR-132)', () => {
    const d = { ...newDraft('x', TODAY), name: 'Gym' };
    expect(validateDraft({ ...d, freq: { ...d.freq, type: 'cycle', steps: [{ label: 'Rest', rest: true }] } })).toEqual(['cycle']);
    expect(validateDraft({ ...d, freq: { ...d.freq, type: 'cycle', steps: [] } })).toEqual(['cycle']);
    expect(validateDraft({ ...d, freq: { ...d.freq, type: 'cycle', steps: [{ label: 'Rest', rest: true }, { label: 'Legs' }] } })).toEqual([]);
    expect(t(DRAFT_ERROR_TEXT.cycle, undefined, 'en')).toBe("The cycle needs at least one step that isn't rest.");
  });
  describe('the first error, where Create scrolls to (TR-132)', () => {
    it('puts every error in the order of the form once', () => {
      expect([...ERROR_ORDER].sort()).toEqual(Object.keys(DRAFT_ERROR_TEXT).sort());
      expect(new Set(ERROR_ORDER).size).toBe(ERROR_ORDER.length);
    });
    it("stops at the Name field first, with the canvas's words, when the name is missing (TR-132, TR-31)", () => {
      // "Create activity" is always active: with no name, the tap lands on the field at the top of the form.
      expect(firstError(validateDraft(newDraft('x', TODAY)))).toBe('name');
      const many = { ...newDraft('x', TODAY), record: 'amount' as const, unit: '', end: '2026-08-01', freq: { ...defaultRule(), type: 'weekdays' as const, days: [] } };
      expect(validateDraft(many)).toEqual(['name', 'unit', 'end', 'days']);
      expect(firstError(validateDraft(many))).toBe('name');
      expect(t(DRAFT_ERROR_TEXT.name, undefined, 'en')).toBe('Give the activity a name.');
      expect(t(DRAFT_ERROR_TEXT.name, undefined, 'es')).toBe('Ponle un nombre a la actividad.');
    });
    it('picks the one highest on the screen, whatever order validation found them in', () => {
      const d = { ...newDraft('x', TODAY), name: 'Read', record: 'amount' as const, unit: '', end: '2026-08-01', reminder: '25:99' };
      expect(validateDraft(d)).toEqual(['unit', 'end', 'time']);
      expect(firstError(validateDraft(d))).toBe('unit');
      expect(firstError(['time', 'end', 'days'])).toBe('days');
      expect(firstError(['time', 'cycle'])).toBe('cycle');
      expect(firstError(['end', 'start'])).toBe('start');
      expect(firstError(['name', 'unit'])).toBe('name');
      expect(firstError([])).toBeNull();
    });
  });
  describe("Android's back with a changed draft (TR-37)", () => {
    const back = () => {
      const e = { prevented: false, preventDefault() { this.prevented = true; } };
      return e;
    };
    it('holds the editor and asks, as its own back arrow does', () => {
      let asked = 0;
      const e = back();
      holdUnsaved({ current: false }, () => { asked += 1; })(e);
      expect(e.prevented).toBe(true);
      expect(asked).toBe(1);
    });
    it('lets the editor go when it closes on purpose (Discard, Save, Archive, Delete)', () => {
      let asked = 0;
      const leaving = { current: false };
      const listener = holdUnsaved(leaving, () => { asked += 1; });
      leaving.current = true; // set after the listener was added, as dismiss() does
      const e = back();
      listener(e);
      expect(e.prevented).toBe(false);
      expect(asked).toBe(0);
    });
  });
  describe("Android's back with nothing under the editor (TR-159)", () => {
    // The first activity's editor, or one traceroutine://new opened with the app closed: the navigator has nothing to go
    // back to, so back sent the app to the background, changes and all, and beforeRemove (above) never heard of it.
    const where = (focused: boolean, canGoBack: boolean) => ({ isFocused: () => focused, canGoBack: () => canGoBack });
    it('asks first, and keeps the press from sending the app to the background', () => {
      let asked = 0;
      expect(holdBack(where(true, false), () => { asked += 1; })()).toBe(true);
      expect(asked).toBe(1);
    });
    it('leaves the press to the navigator with a screen under the editor, where beforeRemove asks', () => {
      let asked = 0;
      expect(holdBack(where(true, true), () => { asked += 1; })()).toBe(false);
      expect(asked).toBe(0);
    });
    it('leaves the press alone while the editor is not the screen on top', () => {
      let asked = 0;
      expect(holdBack(where(false, false), () => { asked += 1; })()).toBe(false);
      expect(asked).toBe(0);
    });
    it('reads where the editor is as back is pressed, not as the listener was added', () => {
      let under = false;
      const listener = holdBack({ isFocused: () => true, canGoBack: () => under }, () => {});
      expect(listener()).toBe(true);
      under = true;
      expect(listener()).toBe(false);
    });
    it('on Discard, leaves for where the editor belongs: the first activity\'s for its screen, any other for Today', () => {
      expect(editorHome(true)).toBe('/first-activity');
      expect(editorHome(false)).toBe('/(tabs)'); // the tabs open on Today: a link that opened the editor chose the screen (TR-146)
    });
    it('is what the editor gives Android\'s back once something has changed', () => {
      const screen = readFileSync(fileURLToPath(new URL('../../../app/editor.tsx', import.meta.url)), 'utf8');
      const why = "app/editor.tsx listens to Android's back once something has changed (TR-159): find where it does now and update this test";
      expect(screen, why).toMatch(/BackHandler\.addEventListener\('hardwareBackPress', holdBack\(navigation, \(\) => askDiscard\(leaveHome\)\)\)/);
      expect(screen, why).toMatch(/const leaveHome = useCallback\(\(\) => \{\s*leaving\.current = true;\s*router\.replace\(editorHome\(firstParam === '1'\)\);\s*\}, \[router, firstParam\]\);/);
    });
    it("is where the editor's back arrow leaves for with nothing under it, after Discard as with no changes", () => {
      // The first activity's arrow landed on Today, where Android's back, after Discard, goes to the first-activity
      // screen. A screen render cannot change the draft, so the Discard half is read from the screen (the half with no
      // changes is pressed in src/release/iosScreens.test.ts).
      const screen = readFileSync(fileURLToPath(new URL('../../../app/editor.tsx', import.meta.url)), 'utf8');
      const why = "app/editor.tsx's back arrow (cancel) leaves as Android's back does (TR-159): find where it does now and update this test";
      expect(screen, why).toMatch(/const close = \(\) => \(router\.canGoBack\(\) \? dismiss\(\) : leaveHome\(\)\);/);
      expect(screen, why).toMatch(/const cancel = \(\) => \(touched \? askDiscard\(close\) : close\(\)\);/);
      expect(screen, why).toMatch(/<Button variant="icon" icon="back" [^>]*label=\{t\('editor\.cancel'\)\} onPress=\{cancel\} \/>/);
    });
  });
  describe("Android's back inside a template's review or the form of one of its activities (TR-93)", () => {
    // Both are steps inside the editor's screen, so the navigator's back would close the whole screen, review and all.
    it('goes one step back and keeps the press, so the screen stays', () => {
      let stepped = 0;
      expect(holdStep({ isFocused: () => true }, () => { stepped += 1; })()).toBe(true);
      expect(stepped).toBe(1);
    });
    it('leaves the press alone while the editor is not the screen on top, read as back is pressed', () => {
      let stepped = 0;
      let focused = false;
      const listener = holdStep({ isFocused: () => focused }, () => { stepped += 1; });
      expect(listener()).toBe(false);
      expect(stepped).toBe(0);
      focused = true;
      expect(listener()).toBe(true);
    });
    it('is what the editor gives Android\'s back there, after the listener for unsaved changes, so it hears the press first', () => {
      const screen = readFileSync(fileURLToPath(new URL('../../../app/editor.tsx', import.meta.url)), 'utf8');
      const why = "app/editor.tsx listens to Android's back while a template is reviewed or one of its activities is in the form (TR-93): find where it does now and update this test";
      expect(screen, why).toMatch(/const stepBack = part \? leavePart : review && pane === 'templates' \? leaveReview : null;/);
      expect(screen, why).toMatch(/if \(Platform\.OS !== 'android' \|\| !stepBack\) return;\s*const back = BackHandler\.addEventListener\('hardwareBackPress', holdStep\(navigation, stepBack\)\);\s*return \(\) => back\.remove\(\);\s*\}, \[navigation, stepBack, touched\]\);/);
      // React Native asks the listener added last first: this one is added after the one that asks about unsaved changes.
      expect(screen.indexOf('holdStep(navigation, stepBack)'), why).toBeGreaterThan(screen.indexOf('holdBack(navigation, () => askDiscard(leaveHome))'));
      // The steps back themselves: each asks first only when it has changes to lose.
      expect(screen, why).toMatch(/const leavePart = useCallback\(\(\) => \(partTouched \? askDiscard\(templatesFlow\.drop\) : templatesFlow\.drop\(\)\), \[partTouched, askDiscard\]\);/);
      expect(screen, why).toMatch(/const leaveReview = useCallback\(\(\) => \(reviewEdited \? askDiscard\(templatesFlow\.close\) : templatesFlow\.close\(\)\), \[reviewEdited, askDiscard\]\);/);
    });
  });
  it('has a message for every error, in both languages (an invalid start showed the key "editor.errStart")', () => {
    for (const key of Object.values(DRAFT_ERROR_TEXT)) {
      for (const lang of LANGS) expect(t(key, undefined, lang), `${key} (${lang})`).not.toBe(key);
    }
    expect(t(DRAFT_ERROR_TEXT.start, undefined, 'es')).toBe('Fecha inválida (AAAA\u2011MM\u2011DD).');
  });
  it('writes the date format with non-breaking hyphens, so "YYYY-" and "MM-DD" never land on two lines', () => {
    for (const lang of LANGS) {
      for (const key of ['editor.dateHelp', 'editor.errDate']) {
        const text = t(key, undefined, lang);
        expect(text).toMatch(/\u2011MM\u2011DD/);
        expect(text).not.toContain('-');
      }
    }
  });
  it('preview summary counts due days in the month with perfect completion', () => {
    const d = { ...newDraft('x', TODAY), name: 'A' }; // every other day from today
    const s = previewSummary(d, 2026, 8, TODAY);
    expect(s.count).toBe(3); // 27, 29, 31
    expect(s.dueToday).toBe(true);
    expect(s.next).toBe('2026-08-29');
    expect([...s.dueDays]).toEqual(['2026-08-27', '2026-08-29', '2026-08-31']);
    const flex = { ...d, freq: { ...defaultRule(), type: 'perWeek' as const, times: 3 } };
    expect(previewSummary(flex, 2026, 9, TODAY)).toMatchObject({ flexible: true, count: 13, next: null });
  });
  it('counts weekly sessions only over the days of the month the activity runs', () => {
    const flex = { ...newDraft('x', '2026-10-19'), name: 'Read', freq: { ...defaultRule(), type: 'perWeek' as const, times: 3 } };
    // 19–31 October is 13 days: about 6 sessions (the preview said "About 13 times in October").
    expect(previewSummary(flex, 2026, 10, '2026-10-19').count).toBe(6);
    expect(previewSummary(flex, 2026, 11, '2026-10-19').count).toBe(13); // a whole month: 30 / 7 × 3
    expect(previewSummary({ ...flex, end: '2026-11-07' }, 2026, 11, '2026-10-19').count).toBe(3); // 1–7 November
    expect(previewSummary({ ...flex, end: '2026-10-25' }, 2026, 11, '2026-10-19').count).toBe(0); // over before November
    expect(previewSummary(flex, 2026, 9, '2026-10-19').count).toBe(0); // not started yet
    expect(previewSummary({ ...flex, freq: { ...flex.freq, times: 7 }, end: '2026-10-20' }, 2026, 10, '2026-10-19').count).toBe(2); // one a day at most
    expect(previewSummary({ ...flex, start: '2026-10-' }, 2026, 10, '2026-10-19').count).toBe(13); // a start still being typed
  });
  describe('the preview of an activity with logs shows what Month paints (TR-35)', () => {
    const today = '2026-10-21'; // a Wednesday
    it('every 2 days counting from the last time: a late log moves the next day, here as in Month', () => {
      // From Sunday 18 October: done that day, then a day late on the 21st. The preview used to assume every
      // due day done since the start and said "Next: Thursday 22"; Month says Friday 23.
      const water: Activity = { ...newDraft('w', '2026-10-18'), name: 'Water', freq: { ...defaultRule(), type: 'everyN', n: 2, anchor: 'relative' } };
      const L = logsOf('w', { '2026-10-18': 'done', '2026-10-21': 'done' });
      const s = previewSummary(water, 2026, 10, today, L);
      expect(s.dueToday).toBe(true);
      expect(s.next).toBe('2026-10-23');
      expect([...s.dueDays]).toEqual(['18', '20', '21', '23', '25', '27', '29', '31'].map((d) => `2026-10-${d}`));
      expect(s.count).toBe(8);
      expect([...s.dueDays]).toEqual(monthCells(water, 2026, 10, today, L).map((c) => c.date));
      expect([...previewSummary(water, 2026, 11, today, L).dueDays]).toEqual(monthCells(water, 2026, 11, today, L).map((c) => c.date));
    });
    it("a cycle that waits until you do it: after a late log, the letters are Month's", () => {
      // Push · Pull · Legs · Rest from 15 October: Push done, Pull a day late on the 17th, Legs pending since.
      const gym: Activity = { ...newDraft('g', '2026-10-15'), name: 'Gym', freq: { ...defaultRule(), type: 'cycle', anchor: 'relative' } };
      const L = logsOf('g', { '2026-10-15': 'done', '2026-10-17': 'done' });
      const s = previewSummary(gym, 2026, 10, today, L);
      const cells = monthCells(gym, 2026, 10, today, L);
      expect([...s.dueDays]).toEqual(cells.map((c) => c.date));
      expect([...s.dueDays].map((d) => s.letters.get(d))).toEqual(cells.map((c) => c.letter));
      expect([...s.dueDays].slice(0, 9).map((d) => `${d.slice(8)}${s.letters.get(d)}`)).toEqual(['15P', '16U', '17U', '18L', '19L', '20L', '21L', '23P', '24U']);
    });
    it('a number of times a week: a full week leaves no day open, as in Month', () => {
      const read: Activity = { ...newDraft('r', '2026-10-01'), name: 'Read', freq: { ...defaultRule(), type: 'perWeek', times: 3 } };
      const L = logsOf('r', { '2026-10-19': 'done', '2026-10-20': 'min', '2026-10-21': 'done' });
      const s = previewSummary(read, 2026, 10, today, L);
      expect([...s.flexDays]).toEqual(monthCells(read, 2026, 10, today, L).map((c) => c.date));
      expect(['2026-10-21', '2026-10-22', '2026-10-25', '2026-10-26'].map((d) => s.flexDays.has(d))).toEqual([true, false, false, true]);
      expect(s.dueDays.size).toBe(0);
    });
    it('a new activity looks as it did: every due day done from its start', () => {
      const rules: Partial<FrequencyRule>[] = [
        { type: 'everyN', n: 3, anchor: 'relative' },
        { type: 'everyN', n: 2, anchor: 'calendar' },
        { type: 'cycle', anchor: 'relative' },
        { type: 'cycle', anchor: 'calendar' },
        { type: 'weekdays', days: [1, 3, 5] },
        { type: 'daily' },
      ];
      for (const freq of rules) {
        for (const start of [today, addDays(today, 5)]) {
          const a: Activity = { ...newDraft('n', start), name: 'New', freq: { ...defaultRule(), ...freq } };
          const perfect = simulatePerfect(a, addDays(today, 160));
          for (const [y, m] of [[2026, 10], [2026, 11]]) {
            const { first, last } = monthRange(y, m);
            expect([...previewSummary(a, y, m, today).dueDays], `${freq.type} ${freq.anchor ?? ''} from ${start}, ${y}-${m}`).toEqual(eachDay(first, last).filter((d) => isDue(a, d, perfect)));
          }
        }
      }
    });
  });
  describe('logged days an edit leaves on off days (TR-131)', () => {
    // Every other day from Thursday 1 October 2026 (due on the odd days), logged on Monday 12, Tuesday 13 and
    // Thursday 15: the 12th is already an off day, logged anyway.
    const before: Activity = { ...newDraft('q', '2026-10-01'), name: 'QAGrid' };
    const L = logsOf('q', { '2026-10-12': 'done', '2026-10-13': 'done', '2026-10-15': 'min' });
    const dates = ['2026-10-15', '2026-10-12', '2026-10-13'];
    const mwf = { ...before, freq: applyPreset(before.freq, 'mwf') };

    it('names the days that were due and are not any more, in date order', () => {
      expect(offScheduleDays(before, mwf, dates, L)).toEqual(['2026-10-13', '2026-10-15']);
      expect(offScheduleDays(before, { ...before, freq: { ...before.freq, n: 3 } }, dates, L)).toEqual(['2026-10-15']);
      expect(offScheduleDays(before, before, dates, L)).toEqual([]);
    });
    it('takes every day of a number of times a week as a day of the activity', () => {
      const weekly = { ...before, freq: applyPreset(before.freq, 'threePerWeek') };
      expect(offScheduleDays(weekly, mwf, dates, L)).toEqual(['2026-10-13', '2026-10-15']);
      expect(offScheduleDays(mwf, weekly, dates, L)).toEqual([]);
    });
    it('reads the logs for a rule that counts from the last time', () => {
      // Due on the 12th (nothing done before), not on the 13th (done the day before), due again on the 15th.
      const relative = { ...before, freq: { ...before.freq, anchor: 'relative' as const } };
      expect(offScheduleDays(relative, mwf, dates, L)).toEqual(['2026-10-15']);
    });
    it('counts a log the start moves past', () => {
      expect(offScheduleDays(before, { ...before, start: '2026-10-15' }, dates, L)).toEqual(['2026-10-13']);
    });
    it('says nothing while a date or the rule is not valid yet', () => {
      expect(offScheduleDays(before, { ...mwf, start: '2026-10-' }, dates, L)).toEqual([]);
      expect(offScheduleDays(before, { ...mwf, end: '2026-1' }, dates, L)).toEqual([]);
      expect(offScheduleDays(before, { ...mwf, end: '2026-09-30' }, dates, L)).toEqual([]);
      expect(offScheduleDays(before, { ...before, freq: { ...before.freq, type: 'weekdays', days: [] } }, dates, L)).toEqual([]);
    });
    it('words the notice for one day and for several, in both languages', () => {
      // "With these changes": the dates move logged days off the schedule too, not the frequency alone (TR-131).
      expect(tCount('editor.offSchedule', 1, {}, 'en')).toBe('With these changes, 1 day you logged is now an off day. It stays in your history.');
      expect(tCount('editor.offSchedule', 2, {}, 'en')).toBe('With these changes, 2 days you logged are now off days. They stay in your history.');
      expect(tCount('editor.offSchedule', 1, {}, 'es')).toBe('Con estos cambios, 1 día que registraste ya no toca. Sigue en tu historial.');
      expect(tCount('editor.offSchedule', 3, {}, 'es')).toBe('Con estos cambios, 3 días que registraste ya no tocan. Siguen en tu historial.');
    });
  });
  it('offers a minimum from whole words of the name, in either language (TR-138)', () => {
    const run = 'editor.minimalSuggestRun';
    const read = 'editor.minimalSuggestRead';
    const meditate = 'editor.minimalSuggestMeditate';
    expect(minimalSuggestions('Run 5 km')).toEqual([run]);
    expect(minimalSuggestions('Correr')).toEqual([run]);
    expect(minimalSuggestions('Lectura 10 min')).toEqual([read]);
    expect(minimalSuggestions('Leer')).toEqual([read]);
    expect(minimalSuggestions('Meditación')).toEqual([meditate]);
    for (const name of ['', 'Brunch', 'Ready', 'Water the plants']) expect(minimalSuggestions(name), name).toEqual([]);
    expect(minimalSuggestions('Read, then run')).toEqual([run, read]);
    for (const key of [run, read, meditate, 'editor.minimalSuggestion']) {
      for (const lang of LANGS) expect(t(key, { text: 'x' }, lang), `${key} (${lang})`).not.toBe(key);
    }
  });
  describe('switching the type to Cycle (TR-33)', () => {
    const es = localizedCycleSteps('es');
    it("starts a new cycle with the steps in the app's language, not the English defaults", () => {
      const draft = newDraft('x', TODAY); // every other day, with the default (English) steps underneath
      const cycle = withType(draft.freq, 'cycle', es);
      expect(cycle.type).toBe('cycle');
      expect(cycle.steps).toEqual([{ label: 'Empuje' }, { label: 'Jalón' }, { label: 'Pierna' }, { label: 'Descanso', rest: true }]);
      expect(cycle.n).toBe(2); // the other parameters stay, so going back loses nothing
      expect(activePreset(cycle, { cycleSteps: [es] })).toBe('pushPullLegs');
      expect(withType(draft.freq, 'cycle', localizedCycleSteps('en')).steps).toEqual(DEFAULT_CYCLE_STEPS);
    });
    it('also when the defaults come back from the database, with rest: false on the other steps', () => {
      const stored = { ...defaultRule(), type: 'daily' as const, steps: DEFAULT_CYCLE_STEPS.map((s) => ({ ...s, rest: !!s.rest })) };
      expect(withType(stored, 'cycle', es).steps?.map((s) => s.label)).toEqual(['Empuje', 'Jalón', 'Pierna', 'Descanso']);
    });
    it('keeps steps someone wrote, and copies the ones it is given', () => {
      const custom = { ...defaultRule(), type: 'daily' as const, steps: [{ label: 'Push' }, { label: 'Legs' }, { label: 'Rest', rest: true }] };
      expect(withType(custom, 'cycle', es).steps).toBe(custom.steps);
      const cycle = withType(defaultRule(), 'cycle', es);
      expect(cycle.steps?.[0]).not.toBe(es[0]);
    });
    it('leaves the steps alone for the other types, and the rule as it is when the type does not change', () => {
      const r = defaultRule();
      for (const type of ['daily', 'weekdays', 'perWeek'] as const) expect(withType(r, type, es)).toEqual({ ...r, type });
      const cycle = { ...r, type: 'cycle' as const };
      expect(withType(cycle, 'cycle', es)).toBe(cycle);
    });
  });
  describe('reordering the steps of a cycle (TR-137, TR-33)', () => {
    const ppl = (): FrequencyRule => ({ type: 'cycle', anchor: 'relative', steps: [{ label: 'Push' }, { label: 'Pull' }, { label: 'Legs' }, { label: 'Rest', rest: true }] });
    const labels = (r: FrequencyRule) => (r.steps ?? []).map((s) => s.label);

    it('moves a step to another place, the ones between shifting by one', () => {
      expect(labels(moveCycleStep(ppl(), 3, 0))).toEqual(['Rest', 'Push', 'Pull', 'Legs']);
      expect(labels(moveCycleStep(ppl(), 0, 2))).toEqual(['Pull', 'Legs', 'Push', 'Rest']);
      expect(moveCycleStep(ppl(), 3, 0).steps?.[0]).toEqual({ label: 'Rest', rest: true });
      expect(moveCycleStep(ppl(), 3, 0).anchor).toBe('relative');
    });
    it('keeps the place within the steps, and gives the same rule back when nothing moves', () => {
      expect(labels(moveCycleStep(ppl(), 0, 9))).toEqual(['Pull', 'Legs', 'Rest', 'Push']);
      expect(labels(moveCycleStep(ppl(), 2, -3))).toEqual(['Legs', 'Push', 'Pull', 'Rest']);
      const r = ppl();
      expect(moveCycleStep(r, 1, 1)).toBe(r);
      expect(moveCycleStep(r, 4, 0)).toBe(r);
      expect(moveCycleStep(r, -1, 0)).toBe(r);
      expect(moveCycleStep(r, 1, Number.NaN)).toBe(r);
      expect(moveCycleStep({ type: 'cycle' }, 0, 1)).toEqual({ type: 'cycle' });
    });
    it('leaves the rule it is given as it was', () => {
      const r = ppl();
      const steps = r.steps;
      moveCycleStep(r, 3, 0);
      expect(r.steps).toBe(steps);
      expect(labels(r)).toEqual(['Push', 'Pull', 'Legs', 'Rest']);
    });
    it('turns the P/U/L cycle preset off when a step moves, Rest still last or not, and on again when it is back', () => {
      // What the editor passes: the preset's steps in every language.
      const preset = (r: FrequencyRule) => activePreset(r, { cycleSteps: LANGS.map((l) => localizedCycleSteps(l)) });
      for (const lang of LANGS) {
        const r = applyPreset(ppl(), 'pushPullLegs', { cycleSteps: localizedCycleSteps(lang) });
        expect(preset(r), lang).toBe('pushPullLegs');
        expect(preset(moveCycleStep(r, 2, 0)), lang).toBeNull(); // Legs · Push · Pull · Rest
        expect(preset(moveCycleStep(r, 1, 0)), lang).toBeNull(); // Pull · Push · Legs · Rest
        expect(preset(moveCycleStep(r, 3, 0)), lang).toBeNull(); // Rest · Push · Pull · Legs
        expect(preset(moveCycleStep(moveCycleStep(r, 2, 0), 0, 2)), lang).toBe('pushPullLegs');
        // As the database gives them back, with rest: false on the steps that are not a rest.
        expect(preset({ ...r, steps: r.steps?.map((s) => ({ ...s, rest: !!s.rest })) }), lang).toBe('pushPullLegs');
      }
    });

    // Two lines of chips, 36 high with 6 between: Push · Pull · Legs on the first, Rest · Cardio on the second.
    const boxes = [
      { x: 0, y: 0, width: 60, height: 36 },
      { x: 65, y: 0, width: 60, height: 36 },
      { x: 130, y: 0, width: 60, height: 36 },
      { x: 0, y: 42, width: 70, height: 36 },
      { x: 75, y: 42, width: 65, height: 36 },
    ];
    it('drops on the line nearest the chip first, then on the chip nearest across it', () => {
      expect(stepDropIndex(boxes, 10, 18)).toBe(0);
      expect(stepDropIndex(boxes, 150, 10)).toBe(2);
      expect(stepDropIndex(boxes, 300, 18)).toBe(2); // past the end of the first line
      expect(stepDropIndex(boxes, 100, 60)).toBe(4);
      expect(stepDropIndex(boxes, 160, 60)).toBe(4); // under Legs, but on the second line
      expect(stepDropIndex(boxes, 5, 38)).toBe(0); // in the gap, nearer the first line
      expect(stepDropIndex(boxes, 5, 41)).toBe(3); // nearer the second
      expect(stepDropIndex(boxes, 40, -50)).toBe(0); // above everything
    });
    it('drops nowhere while no chip has been laid out', () => {
      expect(stepDropIndex([], 10, 10)).toBe(-1);
      expect(stepDropIndex([undefined, boxes[1]], 0, 0)).toBe(1);
    });

    /** The drag with the five chips above laid out. */
    const dragOver = () => {
      const drag = stepDrag();
      boxes.forEach((b, i) => drag.layout(i, b));
      drag.count(boxes.length);
      return drag;
    };
    it('lifts a step, follows it to the step under it, and drops it there', () => {
      const drag = dragOver();
      expect(drag.lifted()).toBe(false);
      expect(drag.lift(3)).toEqual({ from: 3, to: 3 }); // Rest, at the start of the second line
      expect(drag.lifted()).toBe(true);
      drag.take();
      expect(drag.move(0, -42)).toEqual({ from: 3, to: 0 }); // straight up, over Push
      expect(drag.move(5, -40)).toBeNull(); // still over Push: nothing new to draw
      expect(drag.move(170, -42)).toEqual({ from: 3, to: 2 });
      expect(drag.end()).toEqual({ from: 3, to: 2 });
      expect(drag.lifted()).toBe(false);
    });
    it('sends a step back to its place when it is let go where it was', () => {
      const drag = dragOver();
      drag.lift(1);
      drag.take();
      drag.move(80, 0);
      drag.move(0, 0);
      expect(drag.end()).toEqual({ from: 1, to: 1 });
    });
    it('drops a step held and let go without moving where it was, removing nothing', () => {
      const drag = dragOver();
      drag.lift(2);
      expect(drag.release()).toEqual({ from: 2, to: 2 });
      expect(drag.lifted()).toBe(false);
    });
    it("lets the row end the drag once it has the touch, whatever the chip's own touch does", () => {
      const drag = dragOver();
      drag.lift(0);
      drag.take();
      expect(drag.release()).toBeNull(); // the chip lets go of the touch as the row takes it
      expect(drag.lifted()).toBe(true);
      expect(drag.move(140, 0)).toEqual({ from: 0, to: 2 });
      expect(drag.end()).toEqual({ from: 0, to: 2 });
    });
    it('does nothing with nothing lifted', () => {
      const drag = dragOver();
      drag.take();
      expect(drag.move(100, 100)).toBeNull();
      expect(drag.release()).toBeNull();
      expect(drag.end()).toBeNull();
    });
    it('only drops on the steps there are now', () => {
      const drag = dragOver();
      drag.count(3); // Rest and Cardio were removed; their old frames do not count
      drag.lift(0);
      drag.take();
      expect(drag.move(70, 50)).toEqual({ from: 0, to: 1 }); // over where Cardio was, nearest Pull now
    });
  });
  it('edits cycle steps and weekdays immutably', () => {
    const r = defaultRule();
    const added = addCycleStep(r, '  Cardio  ');
    expect(added.steps?.at(-1)).toEqual({ label: 'Cardio', rest: false });
    expect(addCycleStep(r, '   ')).toBe(r);
    expect(removeCycleStep(added, 0).steps?.length).toBe(4);
    expect(toggleWeekday({ ...r, days: [1] }, 1).days).toEqual([]);
    expect(toggleWeekday({ ...r, days: [1] }, 5).days).toEqual([1, 5]);
  });
});
