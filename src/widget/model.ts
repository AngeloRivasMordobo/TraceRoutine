/**
 * What the home-screen widget draws (TR-91): the week in its small size, the month in its medium one. Pure TypeScript:
 * src/widget/service.ts hands the sheet to the app's own native module (modules/widget), which keeps it where the
 * widget can read it.
 *
 * A widget is drawn with the app closed, by code that has no SQLite and no engine, so the app leaves it a sheet: each
 * of the next days as it will look if nothing more is logged, every state already worked out, and every colour
 * already resolved from the tokens. The native side only looks things up and draws: every rule stays here and in the
 * engine, and both platforms draw the same sheet (modules/widget/README.md says how).
 */
import { addDays, cellState, daysBetween, dueToday, futureState, isRelative, parseKey, projectedLookup, startOfWeek, type Activity, type CellState, type DateKey, type Log, type LogLookup } from '../engine';
import { monthNames, t, tCount, weekdayLetters, type Lang } from '../i18n';
import type { ProAccess } from '../store/entitlements';
import { isActive } from '../store/limits';
import { sampleActivities, sampleLogs } from '../store/sample';
import type { Appearance } from '../ui/appearance';
import { buildMonthGrid } from '../ui/month/gridModel';
import { activityColor, cellLook, dark, light, rgba, withAppearance, type CellLook, type Theme } from '../ui/tokens';

/** How many days the sheet holds, today included. Past them the widget asks to open the app rather than guess. */
export const WIDGET_DAYS = 7;
/** How many activities a widget draws: the first ones, in the app's order. */
export const WIDGET_ROWS = 5;

/** A day's state as one letter: a row's `week` and `month` spell one per day. */
export const STATE_CODES: Record<CellState, string> = {
  done: 'd',
  min: 'm',
  skip: 's',
  pending: 'p',
  missed: 'x',
  future: 'f',
  flex: 'a',
  'flex-future': 'b',
  paused: 'z',
  none: '-',
};

/**
 * How a day in one state is drawn, `cellLook` (tokens.ts) with every colour as "#rrggbbaa": its fill `f` and its line
 * `l` (alpha 00 for none), the line's width `w` and whether it is dashed `x`, the colour of the minimum's lower half
 * `h`, of a skipped day's dash `k` and of a paused day's two bars `b`, and whether it is a circle `r`. What a day does
 * not have is left out.
 */
export interface WidgetLook {
  f: string;
  l: string;
  w: number;
  x?: true;
  h?: string;
  k?: string;
  b?: string;
  r?: true;
}

/** A theme's colours: the ground, the words, the fainter words, today's ring, the tick on a done check, and each hue's looks by state letter. */
export interface WidgetTheme {
  bg: string;
  text: string;
  muted: string;
  ring: string;
  onHue: string;
  /** Each hue's own colour, the one a row's check is drawn in: no look holds it in every cell style. */
  inks: Record<string, string>;
  hues: Record<string, Record<string, WidgetLook>>;
}

/** An activity's row: its week from Monday to Sunday and its month from the 1st, a letter a day, and what its check is called. */
export interface WidgetRow {
  id: string;
  name: string;
  /** The key of its looks in each theme's `hues`. */
  hue: string;
  week: string;
  month: string;
  /** "Read: mark as done", for a screen reader. */
  mark: string;
  /**
   * Its days depend on what is logged: it counts from the last time, or it is a number of times a week. A day marked
   * on the widget moves what comes after it, and only the app can work that out (`marked`).
   */
  moves: boolean;
}

/** One day as the widget shows it, if nothing is logged between the day the sheet was written and that day. */
export interface WidgetDay {
  date: DateKey;
  /** "December". */
  month: string;
  /** The week's seven letters, Monday first. */
  weekdays: string[];
  /** Where `date` is in a row's `week` and in its `month`. */
  weekToday: number;
  monthToday: number;
  /** Every activity due that day with nothing logged, not only the rows drawn: a check can be tapped while its row is one of them. */
  due: string[];
  /** What the medium size says by how many of `due` are left: `left[0]` when none is. */
  left: string[];
  rows: WidgetRow[];
}

export interface WidgetSheet {
  v: 1;
  lang: Lang;
  /** The app's theme: `auto` follows the phone. */
  scheme: 'dark' | 'light' | 'auto';
  /** `open`: draw `days`. Otherwise draw `preview`, dimmed, with `texts.locked` when it has words. */
  access: ProAccess;
  themes: { dark: WidgetTheme; light: WidgetTheme };
  texts: {
    /** With no activity to draw. */
    empty: string;
    /** Once the last of `days` is behind. */
    stale: string;
    /** Under the preview, where the app may talk about Pro; '' where it may not. */
    locked: string;
  };
  days: WidgetDay[];
  /** A week and a month of sample activities, for someone without Pro. */
  preview: WidgetDay;
}

const channel = (n: number) => Math.round(n).toString(16).padStart(2, '0');

/** A colour of the tokens ('#rrggbb', 'rgb(r, g, b)', 'rgba(r, g, b, a)' or 'transparent') as '#rrggbbaa'. */
export function hex8(colour: string): string {
  if (colour === 'transparent') return hex8(rgba(dark.bg, 0));
  const fn = colour.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
  if (fn) return `#${channel(Number(fn[1]))}${channel(Number(fn[2]))}${channel(Number(fn[3]))}${channel(Number(fn[4] ?? 1) * 255)}`;
  if (/^#[0-9a-f]{6}$/i.test(colour)) return `${colour.toLowerCase()}ff`;
  throw new Error(`A colour the widget cannot read: ${colour}`);
}

function look(l: CellLook, hue: string): WidgetLook {
  return {
    f: hex8(l.fill),
    l: hex8(l.line),
    w: l.lineWidth,
    ...(l.dashed ? { x: true as const } : {}),
    ...(l.half ? { h: hex8(hue) } : {}),
    ...(l.dash ? { k: hex8(l.dash) } : {}),
    ...(l.bars ? { b: hex8(l.bars) } : {}),
    ...(l.round ? { r: true as const } : {}),
  };
}

function widgetTheme(th: Theme, hues: readonly string[]): WidgetTheme {
  const states = Object.keys(STATE_CODES) as CellState[];
  return {
    bg: hex8(th.bg),
    text: hex8(th.text),
    muted: hex8(th.muted),
    ring: hex8(th.kicker),
    onHue: hex8(th.onAccent),
    inks: Object.fromEntries(hues.map((key) => [key, hex8(activityColor(key, th))])),
    hues: Object.fromEntries(
      hues.map((key) => {
        const hue = activityColor(key, th);
        return [key, Object.fromEntries(states.map((s) => [STATE_CODES[s], look(cellLook(s, hue, th), hue)]))];
      }),
    ),
  };
}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** `day` as the widget shows it: the first `WIDGET_ROWS` activities still active that day. */
function widgetDay(activities: readonly Activity[], day: DateKey, L: LogLookup, lang: Lang): WidgetDay {
  const shown = activities.filter((a) => isActive(a, day));
  const { y, m, d } = parseKey(day);
  const monday = startOfWeek(day);
  const sunday = addDays(monday, 6);
  const drawn = shown.slice(0, WIDGET_ROWS);
  const grid = buildMonthGrid(drawn, y, m, day, L);
  const letters = weekdayLetters(lang);
  const all = dueToday(shown, day, L);
  const due = all.filter((a) => !L(a.id, day));
  return {
    date: day,
    month: capital(monthNames(lang)[m - 1] ?? ''),
    weekdays: [1, 2, 3, 4, 5, 6, 0].map((wd) => letters[wd] ?? ''),
    weekToday: daysBetween(monday, day),
    monthToday: d - 1,
    due: due.map((a) => a.id),
    left: [t(all.length ? 'widget.leftNone' : 'today.freeDay', undefined, lang), ...due.map((_, i) => tCount('widget.left', i + 1, undefined, lang))],
    rows: drawn.map((a, i) => {
      // The week can reach into the next month, so it is worked out as Month works out a day: one to come is projected.
      const PL = a.freq.type !== 'perWeek' ? projectedLookup(a, day, sunday, L) : null;
      let week = '';
      for (let date = monday; daysBetween(date, sunday) >= 0; date = addDays(date, 1)) {
        week += STATE_CODES[daysBetween(day, date) > 0 && PL ? futureState(a, date, PL) : cellState(a, date, day, L)];
      }
      return { id: a.id, name: a.name, hue: a.color, week, month: (grid.rows[i]?.cells ?? []).map((c) => STATE_CODES[c.state]).join(''), mark: t('today.markDone', { name: a.name }, lang), moves: isRelative(a) || a.freq.type === 'perWeek' };
    }),
  };
}

/** The sample week and month someone without Pro sees: the app's sample activities (src/store/sample.ts), as of `today`. */
function previewDay(today: DateKey, lang: Lang): WidgetDay {
  const activities = sampleActivities(today, lang);
  const logs = new Map(sampleLogs(activities, today).map((log: Log) => [`${log.activityId}|${log.date}`, log.state]));
  return widgetDay(activities, today, (id, date) => logs.get(`${id}|${date}`) ?? null, lang);
}

export interface SheetInput extends Pick<Appearance, 'cellStyle' | 'accentMode'> {
  activities: readonly Activity[];
  today: DateKey;
  lang: Lang;
  themeMode: WidgetSheet['scheme'];
  access: ProAccess;
}

/**
 * The sheet for `today` and the days after it. Those days are as they will be if nothing more is logged, which holds
 * for as long as the app does not run: each log rewrites the sheet. A day marked from the widget itself that the app
 * has not taken in yet is drawn as done by the native side, on top of the sheet (`marked`).
 */
export function widgetSheet({ activities, today, lang, themeMode, access, cellStyle, accentMode }: SheetInput, L: LogLookup): WidgetSheet {
  const days = Array.from({ length: WIDGET_DAYS }, (_, i) => widgetDay(activities, addDays(today, i), L, lang));
  const preview = previewDay(today, lang);
  const hues = [...new Set([...days, preview].flatMap((day) => day.rows.map((row) => row.hue)))];
  const theme = (th: Theme) => widgetTheme(withAppearance(th, { cellStyle, accentMode }), hues);
  return {
    v: 1,
    lang,
    scheme: themeMode,
    access,
    themes: { dark: theme(dark), light: theme(light) },
    texts: {
      empty: t('widget.empty', undefined, lang),
      stale: t('widget.stale', undefined, lang),
      locked: access === 'locked' ? t('widget.locked', undefined, lang) : '',
    },
    days,
    preview,
  };
}

/** A day marked as done from the widget, waiting for the store: the activity and the day the widget showed. */
export interface WidgetMark {
  activityId: string;
  date: DateKey;
}

/** A day as the widget draws it, with the marks on it. */
export interface ShownDay extends WidgetDay {
  /** One of its rows waits for the app: the medium size says `texts.stale` where it says how many are left. */
  waits: boolean;
}

/**
 * `day` with the marks the app has not logged yet drawn on it, as the native side draws them: a marked day is done in
 * the week and in the month of every day from the mark's on, and is no longer due on its own day. A day before the
 * mark's is left as it is. `i` is where `day` is in `sheet.days`.
 *
 * A row that `moves` waits for the app once it has a mark on a day before `day`: the sheet's later days were worked
 * out as if that day was not done, so what comes after it is not known. Every cell after the earliest such mark is
 * `-`, the row is not due, so its check takes no tap, and the day `waits`. Without this a day could be marked that
 * was not due: every 2 days counting from the last time, marked on Monday, was still due on Tuesday's sheet.
 *
 * The native side does the same with no dates to work out: the days are in order, one a day, so a mark made on the
 * day `k` places before `day` is `k` places before today in its week and its month.
 */
export function marked(sheet: Pick<WidgetSheet, 'days'>, i: number, marks: readonly WidgetMark[]): ShownDay {
  const day = sheet.days[i]!;
  /** How many days before `day` each mark was made; those of another day's sheet, or after `day`, are left out. */
  const made = marks.map((mark) => ({ id: mark.activityId, back: i - sheet.days.findIndex((d) => d.date === mark.date) })).filter((m) => m.back >= 0 && m.back <= i);
  let due = day.due.filter((id) => !made.some((m) => m.id === id && m.back === 0));
  let waits = false;
  const rows = day.rows.map((row) => {
    const mine = made.filter((m) => m.id === row.id);
    if (!mine.length) return row;
    const earliest = Math.max(...mine.map((m) => m.back));
    const waiting = row.moves && earliest > 0;
    const draw = (cells: string, today: number) => {
      const letters = [...cells];
      // Nothing after the first day marked is known: all of it when that day is before this week or month.
      if (waiting) for (let at = Math.max(0, today - earliest + 1); at < letters.length; at++) letters[at] = '-';
      for (const { back } of mine) if (today - back >= 0 && today - back < letters.length) letters[today - back] = 'd';
      return letters.join('');
    };
    if (waiting) {
      waits = true;
      due = due.filter((id) => id !== row.id);
    }
    return { ...row, week: draw(row.week, day.weekToday), month: draw(row.month, day.monthToday) };
  });
  return { ...day, due, rows, waits };
}
