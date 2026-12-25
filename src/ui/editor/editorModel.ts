/**
 * Pure editor logic (TR-31 … TR-38): drafts, validation, anchor examples,
 * duration shortcuts and the preview summary. No React here so it is testable.
 */
import { addDays, cycleLetters, cycleStep, daysBetween, inWindow, isBefore, isDue, isValidKey, monthRange, nextDue, NO_LOGS, projectedLookup, type Activity, type CycleStep, type DateKey, type FrequencyRule, type FrequencyType, type LogLookup } from '../../engine';
import { DEFAULT_CYCLE_STEPS, defaultRule, validateRule } from '../../engine/presets';
import type { HabitLink } from '../../family/links';
import { readTime } from '../../reminders/planner';

/** `endDate`: the end is not a real date (2026-02-30); `end`: it is one, but before the start. */
export type DraftError = 'name' | 'days' | 'cycle' | 'end' | 'endDate' | 'start' | 'unit' | 'time' | 'everyN' | 'perWeek';

/**
 * The message for each error. An impossible end date used to say "can't be before the start", and an
 * invalid start showed the raw key "editor.errStart", which no dictionary has.
 */
export const DRAFT_ERROR_TEXT: Record<DraftError, string> = {
  name: 'editor.errName',
  days: 'editor.errDays',
  cycle: 'editor.errCycle',
  end: 'editor.errEnd',
  endDate: 'editor.errDate',
  start: 'editor.errDate',
  unit: 'editor.errUnit',
  time: 'editor.errTime',
  everyN: 'editor.errEveryN',
  perWeek: 'editor.errPerWeek',
};

/**
 * Every error in the order its field comes down the editor: the name, the unit, the parameters of the frequency type
 * (one of every N, the weekdays, times a week or the cycle's steps is on screen), the dates, the reminder.
 */
export const ERROR_ORDER: readonly DraftError[] = ['name', 'unit', 'everyN', 'days', 'perWeek', 'cycle', 'start', 'endDate', 'end', 'time'];

/**
 * The error highest on the screen, where Create scrolls to (TR-132, TR-37): with the button at the foot of the form,
 * an error under the weekdays or the cycle's steps was off screen and the tap seemed to do nothing.
 */
export function firstError(errors: readonly DraftError[]): DraftError | null {
  return ERROR_ORDER.find((e) => errors.includes(e)) ?? null;
}

export function newDraft(id: string, today: DateKey): Activity {
  return {
    id, name: '', icon: 'paint', color: 'sky', record: 'check', unit: '', minimal: '',
    start: today, end: null, reminder: '08:00', archived: false,
    freq: { ...defaultRule(), type: 'everyN', n: 2, anchor: 'calendar' },
  };
}

/**
 * A new activity's draft with what a traceroutine://new link brings (TR-144, docs/trace-family-v1.md §2): the name,
 * the weekdays it is due on, its reminder's time, and the Trace app that asked for it. Whatever the link did not
 * bring, or brought out of range (`readHabitLink` dropped it), stays as a new activity has it: every other day, the
 * reminder at 08:00. Nothing is saved: the person creates it or not.
 */
export function applyHabitLink(d: Activity, link: HabitLink): Activity {
  let next = d;
  if (link.name) next = { ...next, name: link.name };
  if (link.days) next = { ...next, freq: { ...next.freq, type: 'weekdays', days: link.days } };
  if (link.time) next = { ...next, reminder: link.time };
  if (link.origin) next = { ...next, family: link.origin };
  return next;
}

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isValidTime = (s: string): boolean => TIME_RE.test(s);

/**
 * The Date a time picker opens on for "HH:MM" (anything invalid opens on 08:00). It is
 * a fixed UTC day and the pickers are given timeZoneName "UTC", so no daylight-saving
 * gap or device time-zone change can shift the wall time on the way in or out.
 */
/**
 * The cycle legend the canvas writes beside the preview ("P=Push · U=Pull · L=Legs").
 * Rest steps carry no letter, so they never appear in it.
 */
export function cycleLegend(steps: CycleStep[]): string {
  return cycleLetters(steps)
    .map((letter, i) => ({ letter, label: steps[i]?.label ?? '' }))
    .filter((x) => !!x.letter)
    .map((x) => `${x.letter}=${x.label}`)
    .join(' · ');
}

export function timeToDate(time: string): Date {
  // A time not written "HH:MM" ("7:30", "8 pm"), as a hand-edited backup may bring, opens on the time it says, not on 08:00 (readTime).
  const [h, m] = (readTime(time) ?? '08:00').split(':').map(Number);
  return new Date(Date.UTC(2000, 0, 1, h, m));
}

/** The "HH:MM" stored for a Date returned by a picker opened with timeToDate. */
export function dateToTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** A day as a picker given timeZoneName "UTC" opens on it, and the day it gives back (TR-167). */
export const keyToDate = (key: DateKey): Date => new Date(`${key}T00:00:00Z`);
export const dateToKey = (d: Date): DateKey => d.toISOString().slice(0, 10);

export function validateDraft(a: Activity): DraftError[] {
  const errors: DraftError[] = [];
  if (!a.name.trim()) errors.push('name');
  if (a.record === 'amount' && !(a.unit ?? '').trim()) errors.push('unit');
  if (!isValidKey(a.start)) errors.push('start');
  if (a.end && !isValidKey(a.end)) errors.push('endDate');
  else if (a.end && isValidKey(a.start) && isBefore(a.end, a.start)) errors.push('end');
  if (a.reminder && !isValidTime(a.reminder)) errors.push('time');
  for (const e of validateRule(a.freq)) {
    if (e === 'weekdays.empty') errors.push('days');
    else if (e === 'cycle.noActiveStep') errors.push('cycle');
    else if (e === 'everyN.range') errors.push('everyN');
    else if (e === 'perWeek.range') errors.push('perWeek');
  }
  return errors;
}

/**
 * The listener the editor gives the navigator's `beforeRemove` on Android once something has changed (TR-37): the
 * back button (or the back gesture) closed the editor and threw the draft away without the question the editor's own
 * back arrow asks. It now holds the screen and asks, unless the editor is closing on purpose: `leaving` is set by
 * Discard, Save, Archive, Delete and the buttons of the limit alert.
 */
export function holdUnsaved(leaving: { readonly current: boolean }, ask: () => void): (e: { preventDefault: () => void }) => void {
  return (e) => {
    if (leaving.current) return;
    e.preventDefault();
    ask();
  };
}

/**
 * The listener the editor gives Android's back button too, once something has changed (TR-159). With no screen under
 * the editor (the first activity's, or one traceroutine://new opened with the app closed), the navigator has nothing to
 * go back to: back sent the app to the background, changes and all, and beforeRemove (holdUnsaved) never heard of it.
 * There the listener asks and keeps the press (true). With a screen under the editor, or another screen over it, it
 * leaves the press to the navigator (false), whose beforeRemove asks. Where the editor is, it reads as back is pressed.
 */
export function holdBack(editor: { isFocused(): boolean; canGoBack(): boolean }, ask: () => void): () => boolean {
  return () => {
    if (!editor.isFocused() || editor.canGoBack()) return false;
    ask();
    return true;
  };
}

/**
 * The listener the editor gives Android's back button while it shows a step of its own inside the screen: a
 * template's review, or the form of one of its activities (TR-93). Back goes one step back, as the editor's arrow does
 * there, and the press is kept (true), so the screen stays. With another screen over the editor the press is that
 * screen's (false).
 */
export function holdStep(editor: { isFocused(): boolean }, back: () => void): () => boolean {
  return () => {
    if (!editor.isFocused()) return false;
    back();
    return true;
  };
}

/**
 * Where an editor with nothing under it belongs, where Discard leaves it for (TR-159): the first activity's, the
 * screen that opened it; any other, the tabs, which open on Today.
 */
export function editorHome(first: boolean): '/first-activity' | '/(tabs)' {
  return first ? '/first-activity' : '/(tabs)';
}

/** Numbers for the "if you miss a day" cards, recalculated from N. */
export function anchorExamples(n: number): { b: number; c: number; d: number; e: number } {
  return { b: 1 + n, c: 1 + 2 * n, d: 2 + n, e: 2 + 2 * n };
}

export type DurationKind = '21d' | '4w' | '3m';
export function applyDuration(start: DateKey, kind: DurationKind): DateKey {
  const days = kind === '21d' ? 20 : kind === '4w' ? 27 : 89;
  return addDays(start, days);
}

export interface PreviewSummary {
  count: number;
  dueToday: boolean;
  next: DateKey | null;
  flexible: boolean;
  /** The days of the month that are due (none for a number of times a week). */
  dueDays: Set<DateKey>;
  /** A number of times a week: the days of the month still open, the ones Month paints as available. */
  flexDays: Set<DateKey>;
  /** A cycle: the letter of each due day's step, the one Month writes in its cell. */
  letters: Map<DateKey, string>;
}

/**
 * What the mini calendar shows for a month: the activity's own logs up to today, then every due day done from
 * today on. That is the projection Month paints (`projectedLookup`, `buildMonthGrid`), so the preview and the grid
 * agree. It used to assume every day done since the start, so for an activity that counts from the last time a
 * late log moved the days in Month and not here: "Next: Thursday 22" over a Month that said Friday 23 (TR-35).
 * A new activity has no logs yet, and from today on the two are the same.
 */
export function previewSummary(a: Activity, y: number, m: number, today: DateKey, L: LogLookup = NO_LOGS): PreviewSummary {
  const { first, last } = monthRange(y, m);
  const flexible = a.freq.type === 'perWeek';
  const horizon = isBefore(last, addDays(today, 130)) ? addDays(today, 130) : last;
  const PL = projectedLookup(a, today, horizon, L);
  const dueDays = new Set<DateKey>();
  const flexDays = new Set<DateKey>();
  const letters = new Map<DateKey, string>();
  let count = 0;
  if (flexible) {
    // Only the days of the month between the start and the end count: a 3x-a-week activity starting on
    // 19 October has 13 days left that month, about 6 sessions, not the 13 of a whole month. Never more
    // than one a day. A date still being typed (not valid yet) does not narrow the window.
    const from = isValidKey(a.start) && isBefore(first, a.start) ? a.start : first;
    const to = a.end && isValidKey(a.end) && isBefore(a.end, last) ? a.end : last;
    const days = isBefore(to, from) ? 0 : daysBetween(from, to) + 1;
    count = Math.min(days, Math.round((days / 7) * (a.freq.times ?? 1)));
    // Month does not project these: a day is open while its week still has room, by the logs alone.
    for (let d = first; !isBefore(last, d); d = addDays(d, 1)) if (isDue(a, d, L)) flexDays.add(d);
  } else {
    for (let d = first; !isBefore(last, d); d = addDays(d, 1)) if (isDue(a, d, PL)) { dueDays.add(d); count++; }
  }
  if (a.freq.type === 'cycle') {
    const steps = a.freq.steps ?? [];
    const abc = cycleLetters(steps);
    for (const d of dueDays) {
      const step = cycleStep(a, d, PL);
      const i = step ? steps.indexOf(step) : -1;
      letters.set(d, i >= 0 ? abc[i] : '');
    }
  }
  const dueToday = !flexible && isDue(a, today, PL);
  return { count, dueToday, next: flexible ? null : nextDue(a, today, PL), flexible, dueDays, flexDays, letters };
}

/** A day of the activity: a due day, or for a number of times a week any day between its start and its end. */
function onSchedule(a: Activity, d: DateKey, L: LogLookup): boolean {
  return a.freq.type === 'perWeek' ? inWindow(a, d) : isDue(a, d, L);
}

/**
 * The logged days (`dates`) that are days of the activity as saved (`before`) and off days with the edit (`after`),
 * sorted. Changing the frequency keeps every log; the editor says how many end up on off days (TR-131, TR-38).
 * Nothing while a date or the rule is not valid yet: the field's own error says what is wrong.
 */
export function offScheduleDays(before: Activity, after: Activity, dates: DateKey[], L: LogLookup): DateKey[] {
  const datesValid = isValidKey(after.start) && (!after.end || (isValidKey(after.end) && !isBefore(after.end, after.start)));
  if (!datesValid || validateRule(after.freq).length) return [];
  return [...dates].sort().filter((d) => onSchedule(before, d, L) && !onSchedule(after, d, L));
}

/** Words of a name that call for a minimum, written without accents, and the i18n key of the minimum offered. */
const MINIMAL_SUGGESTIONS: { key: string; words: string[] }[] = [
  { key: 'editor.minimalSuggestRun', words: ['run', 'runs', 'running', 'jog', 'jogging', 'correr', 'trotar'] },
  { key: 'editor.minimalSuggestRead', words: ['read', 'reads', 'reading', 'leer', 'lectura'] },
  { key: 'editor.minimalSuggestMeditate', words: ['meditate', 'meditation', 'meditating', 'meditar', 'meditacion'] },
];

/**
 * The minimums the editor offers for an activity's name, as i18n keys: "Run 5 km" → "Walk 10 min", "Leer" →
 * "1 página", "Meditación" → "3 respiraciones" (TR-32, TR-138). Whole words with accents and case set aside, so
 * "Brunch" and "Ready" offer nothing. They are offered, never filled in on their own.
 */
export function minimalSuggestions(name: string): string[] {
  const words = new Set(name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  return MINIMAL_SUGGESTIONS.filter((s) => s.words.some((w) => words.has(w))).map((s) => s.key);
}

/** The English steps every rule starts with (`defaultRule`), as stored: SQLite gives `rest: false` back for a step that is not a rest. */
function hasDefaultSteps(rule: FrequencyRule): boolean {
  const steps = rule.steps;
  if (!steps) return true;
  return steps.length === DEFAULT_CYCLE_STEPS.length && steps.every((s, i) => s.label === DEFAULT_CYCLE_STEPS[i].label && !!s.rest === !!DEFAULT_CYCLE_STEPS[i].rest);
}

/**
 * The rule with another frequency type. Every other parameter stays, so going back loses nothing. A rule that turns
 * into a cycle while it still has the default steps takes `steps`, the ones in the app's language: the defaults are
 * English, so with the app in Spanish "Ciclo" showed Push · Pull · Legs · Rest (fallo 2 of the App Store record,
 * TR-33). Steps someone wrote are kept as they are.
 */
export function withType(rule: FrequencyRule, type: FrequencyType, steps: CycleStep[]): FrequencyRule {
  if (rule.type === type) return rule;
  if (type === 'cycle' && hasDefaultSteps(rule)) return { ...rule, type, steps: steps.map((s) => ({ ...s })) };
  return { ...rule, type };
}

export function addCycleStep(rule: FrequencyRule, label: string, rest = false): FrequencyRule {
  const trimmed = label.trim().slice(0, 14);
  if (!rest && !trimmed) return rule;
  return { ...rule, steps: [...(rule.steps ?? []), { label: rest ? label : trimmed, rest }] };
}

export function removeCycleStep(rule: FrequencyRule, index: number): FrequencyRule {
  return { ...rule, steps: (rule.steps ?? []).filter((_, i) => i !== index) };
}

/**
 * The rule with the step at `from` moved to `to`, the steps in between shifting by one (TR-137, TR-33): Rest
 * dragged to the front of Push · Pull · Legs · Rest gives Rest · Push · Pull · Legs. `to` is kept within the steps;
 * the same rule comes back when nothing moves, or when there is no step at `from`.
 */
export function moveCycleStep(rule: FrequencyRule, from: number, to: number): FrequencyRule {
  const steps = rule.steps ?? [];
  if (!Number.isInteger(from) || from < 0 || from >= steps.length || !Number.isFinite(to)) return rule;
  const at = Math.max(0, Math.min(steps.length - 1, Math.round(to)));
  if (at === from) return rule;
  const next = steps.filter((_, i) => i !== from);
  next.splice(at, 0, steps[from]);
  return { ...rule, steps: next };
}

/** Where a step's chip sits among the others: its frame from onLayout, in the coordinates of the chips' row. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The step a dragged chip would be dropped on when its centre is at (x, y) (TR-137): the chips wrap onto more lines,
 * so the line nearest y first, then the chip on it whose centre is nearest x. -1 while no chip has been laid out.
 */
export function stepDropIndex(boxes: readonly (Box | undefined)[], x: number, y: number): number {
  let best = -1;
  let bestLine = Infinity;
  let bestAcross = Infinity;
  boxes.forEach((b, i) => {
    if (!b) return;
    const line = y < b.y ? b.y - y : y > b.y + b.height ? y - (b.y + b.height) : 0;
    const across = Math.abs(x - (b.x + b.width / 2));
    if (line < bestLine || (line === bestLine && across < bestAcross)) {
      best = i;
      bestLine = line;
      bestAcross = across;
    }
  });
  return best;
}

/** A step being dragged (TR-137): the index it was lifted from, and the one it would be dropped on now. */
export interface StepDrag {
  from: number;
  to: number;
}

/**
 * The drag of a cycle's step as the row of chips plays it (TR-137), with no React in it:
 * - `layout(i, box)`: where chip i sits, as each chip reports it; `count(n)`: how many steps there are now.
 * - `lift(i)`: a hold on chip i has lifted it. The row then takes the touch over from the chip at the first move.
 * - `take()`: the row has the touch. From here on the chip's own end of touch drops nothing.
 * - `move(dx, dy)`: the finger is (dx, dy) from where the row took it, and so is the centre of the lifted chip; the
 *   new drag when the step it would be dropped on has changed, else null.
 * - `end()`: the touch is over (let go, or taken by the system): the drag as it stands, so the step can be dropped
 *   there (`to === from` sends it back to its place), or null when nothing was lifted.
 * - `release()`: the chip's own touch ended. A hold let go without moving: `end()`; with the row in charge: null.
 *   Ask once the row has had its chance to take the touch: the chip's touch ends as the row takes it.
 */
export function stepDrag() {
  const boxes: (Box | undefined)[] = [];
  let steps = 0;
  let drag: (StepDrag & { taken: boolean }) | null = null;
  const end = (): StepDrag | null => {
    const was = drag;
    drag = null;
    return was && { from: was.from, to: was.to };
  };
  return {
    layout: (i: number, box: Box): void => {
      boxes[i] = box;
    },
    count: (n: number): void => {
      steps = n;
    },
    lifted: (): boolean => drag !== null,
    lift: (from: number): StepDrag => {
      drag = { from, to: from, taken: false };
      return { from, to: from };
    },
    take: (): void => {
      if (drag) drag.taken = true;
    },
    move: (dx: number, dy: number): StepDrag | null => {
      const box = drag && boxes[drag.from];
      if (!drag || !box) return null;
      const to = stepDropIndex(boxes.slice(0, steps), box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
      if (to < 0 || to === drag.to) return null;
      drag.to = to;
      return { from: drag.from, to };
    },
    end,
    release: (): StepDrag | null => (drag && !drag.taken ? end() : null),
  };
}

export function toggleWeekday(rule: FrequencyRule, day: number): FrequencyRule {
  const days = rule.days ?? [];
  return { ...rule, days: days.includes(day) ? days.filter((d) => d !== day) : [...days, day] };
}
