/**
 * Nocturne design tokens, ported from the design system's `styles.css`.
 * Rules from the readme: near-neutral blue-grey ground, Inter at medium weight,
 * 8 px radii, accent used as a line and a glow rather than a flood, outlined
 * buttons, 0.7× density. Ramps are OKLCH-generated on a shared lightness scale:
 * on the dark ground use 700–900 for tinted fills/borders, 500 as the base,
 * 100–300 for text on tints. Nothing outside this file hard-codes a color.
 */

import { Platform } from 'react-native';
import type { CellState } from '../engine';
import type { AccentMode, CellStyle } from './appearance';

export const neutral = {
  100: '#f3f5fe',
  200: '#e4e7f5',
  300: '#cfd3e5',
  400: '#b2b6ca',
  500: '#9397ab',
  600: '#75798c',
  700: '#595d6c',
  800: '#3f424d',
  900: '#292b31',
} as const;

export const accentRamp = {
  100: '#f5f4ff',
  200: '#e7e5fe',
  300: '#d2cefd',
  400: '#b5abfc',
  500: '#968ae0',
  600: '#796cbf',
  700: '#5d5294',
  800: '#423a6a',
  900: '#2b2741',
} as const;

/**
 * One accent per activity — the design canvas's four hues, in its order, all at
 * the accent's own lightness so no row shouts louder than another. They are the dark
 * theme's; each theme carries its own in `Theme.hues`, which screens read through
 * `activityColor(key, th)`.
 */
export const activityColors = {
  sky: '#82a7e6',
  amber: '#d0a976',
  teal: '#74c4b2',
  accent: '#968ae0',
} as const;
export type ActivityColor = keyof typeof activityColors;
export const ACTIVITY_COLOR_KEYS = Object.keys(activityColors) as ActivityColor[];

/** Colors stored before the palette moved to the design's four; kept so old activities still render. */
const LEGACY_COLORS: Record<string, ActivityColor> = { coral: 'amber', mint: 'teal', rose: 'accent' };

/**
 * The hue for a stored `Activity.color` in the theme `th`, resolving legacy names. Falls back to the accent. With
 * Settings → Appearance → Colors set to one colour (`th.mono`, the canvas's "mono", TR-98) every activity is drawn in
 * the theme's accent hue, whatever colour it keeps: the colour is stored as before and comes back with the setting.
 */
export function activityColor(key: string, th: Theme): string {
  if (th.mono) return th.hues.accent;
  return th.hues[(key in activityColors ? key : LEGACY_COLORS[key] ?? 'accent') as ActivityColor];
}

export interface Theme {
  name: 'dark' | 'light';
  bg: string;
  surface: string;
  surface2: string;
  line: string;
  text: string;
  muted: string;
  /** One step below `muted`: the canvas's neutral-600 — sub-lines, help text, frequency labels. */
  subtle: string;
  /**
   * The tertiary words: placeholders, the footer, the hints, the trend's axis, the carets, the editor preview's days
   * off, and Today's skipped check. The canvas draws them in neutral-700, at 2.7:1 on the dark ground; the dark theme
   * takes neutral-600, at 4.1:1, a step toward AA (decision of 2026-11-27, TR-147, TR-15).
   */
  faint: string;
  /** Icon glyph inside an outlined control: the canvas's neutral-400. */
  icon: string;
  /** One step back from body text: the canvas's neutral-300 for secondary titles and chrome glyphs. */
  textSoft: string;
  accent: string;
  /** Text color on top of a solid accent or activity fill. */
  onAccent: string;
  accentTint: string;
  /** Text and glyphs on top of `accentTint`. */
  onAccentTint: string;
  /** The border of a selected, tinted control. */
  accentLine: string;
  /** Accent-coloured text on the ground: a deep ramp step, never the base accent (Nocturne readme). */
  accentText: string;
  /** The screen kicker above each title, and the line of Stats' trend: accent-400 on the dark ground, as the canvas draws both. */
  kicker: string;
  /** Text on an accent-toned tag, which sits on `accentTint`. */
  accentTagText: string;
  /**
   * The line of an outlined control while it is pressed: Nocturne's pressed step, one past the base accent —
   * accent-400 on the dark ground, accent-600 on the light one (readme, "Interaction states"). As a line it keeps
   * 3:1 on the grounds those controls sit on (TR-150). See `stateLine`.
   */
  pressed: string;
  /**
   * The tint the Pro card (Android only) fades down from, at 55 %: accent-900 on the dark ground, as the canvas
   * draws it. On the light ground accent-900 turned the card's top dark under dark ink (3.9:1, TR-133), so the light
   * theme fades from accent-100 and the card keeps the theme's inks.
   */
  proTint: string;
  /** Nocturne ships no danger ramp; these come from the design canvas. */
  danger: string;
  /**
   * The four activity hues on this ground: the canvas's on the dark one (`activityColors`). On the light ground those
   * read at 1.9 to 2.8:1, so the light theme takes deeper versions of the same hues, at 4.5:1 or more on the ground
   * and on a card, with the light text on them at 4.5:1 too (TR-147).
   */
  hues: Record<ActivityColor, string>;
  /** The fill of a meter on its track (Today's bar, Stats' ring, Month's legend, the trend's area): accent-500 in the dark theme, as the canvas draws them. */
  meter: string;
  /** Month's overall bar, a gradient from left to right: the canvas's accent-600 to accent-400 in the dark theme. */
  meterGradient: readonly [string, string];
  /** The check of a minimum day, over a circle half filled with the hue: the canvas's neutral-200 in the dark theme. */
  onHalf: string;
  /**
   * The outline of a missed day in Month (TR-123, TR-49): neutral-600, at 3:1 or more on the ground in both themes
   * (4.1:1 on the dark one, 3.5:1 on the light one). The canvas draws no missed day; the app drew it in the theme's
   * line, at 1.8:1 and 1.6:1, too near an off day's hairline to tell the two apart without colour (`cellLook`).
   */
  missedLine: string;
  /** The recessed ground the tab bar sits on: the ground shaded with black, as the canvas mixes its bar. */
  chrome: string;
  /**
   * The label and icon of a tab that is not shown. The canvas's neutral-600 read at 4.2:1 on the dark bar, under the
   * 4.5:1 a label needs; the dark theme takes neutral-500, at 6.3:1, as the Google Play 1.0.0 build drew them (decision
   * of 2026-11-27, TR-134).
   */
  navInactive: string;
  /** The label and icon of the tab shown, and the "+" glyph: the canvas's accent-300 on the dark bar. */
  navActive: string;
  /** The ring of the middle elevation step (the toast, a lifted chip): Nocturne's neutral-700 on the dark ground. */
  lineMid: string;
  /** The ring of the highest elevation step. */
  lineStrong: string;
  section: string;
  sectionGlow: string;
  /**
   * How a day of Month is drawn (TR-98): the canvas's style A, filled, unless Settings → Appearance chose B, outlined,
   * or C, dots. It rides on the theme so that every cell follows the choice wherever it is drawn: `cellLook` reads it.
   */
  cellStyle: CellStyle;
  /**
   * Every activity drawn in one colour, the accent hue of `hues`, rather than each in its own (TR-98): the canvas's
   * "mono". `activityColor` reads it. `hues` stays whole, since the editor still offers the four to pick from.
   */
  mono: boolean;
}

export const dark: Theme = {
  name: 'dark',
  bg: '#161826',
  surface: '#232532',
  surface2: neutral[900],
  line: neutral[800],
  text: '#e9e9ed',
  muted: neutral[500],
  subtle: neutral[600],
  // One step up from the canvas's neutral-700, which read at 2.7:1 (TR-147); subtle keeps the canvas's neutral-600.
  faint: neutral[600],
  icon: neutral[400],
  textSoft: neutral[300],
  accent: '#9184d9',
  onAccent: '#12141f',
  accentTint: accentRamp[800],
  onAccentTint: accentRamp[200],
  accentLine: accentRamp[600],
  accentText: accentRamp[300],
  kicker: accentRamp[400],
  accentTagText: accentRamp[100],
  pressed: accentRamp[400],
  proTint: accentRamp[900],
  danger: '#d98a8a',
  hues: activityColors,
  meter: accentRamp[500],
  meterGradient: [accentRamp[600], accentRamp[400]],
  onHalf: neutral[200],
  missedLine: neutral[600],
  chrome: mix('#161826', '#000000', 0.12),
  // The canvas's neutral-600 read at 4.2:1 on the bar (TR-134).
  navInactive: neutral[500],
  navActive: accentRamp[300],
  lineMid: neutral[700],
  lineStrong: neutral[500],
  section: '#262a60',
  sectionGlow: '#353b80',
  cellStyle: 'filled',
  mono: false,
};

export const light: Theme = {
  name: 'light',
  bg: neutral[200],
  surface: neutral[100],
  surface2: neutral[300],
  line: neutral[400],
  text: neutral[900],
  // The design only draws the dark theme. On this ground its greys and its accent read under AA (TR-147), so each ink
  // takes a deeper step: every one is 4.5:1 or more on the ground and on a card. Faint words are the subtle ones here.
  muted: neutral[800],
  subtle: neutral[700],
  faint: neutral[700],
  icon: neutral[700],
  textSoft: neutral[800],
  accent: accentRamp[700],
  onAccent: neutral[100],
  accentTint: accentRamp[200],
  onAccentTint: accentRamp[800],
  accentLine: accentRamp[600],
  accentText: accentRamp[700],
  // The design only draws the dark theme. On the light ground the dark theme's light steps
  // (accent-100…400) all but vanish, so text takes the deep steps instead.
  kicker: accentRamp[700],
  accentTagText: accentRamp[800],
  pressed: accentRamp[600],
  proTint: accentRamp[100],
  danger: '#963b42',
  hues: { sky: '#3c5d96', amber: '#795623', teal: '#116d5d', accent: accentRamp[700] },
  // On the neutral-300 track accent-500 read at 2:1; a meter needs 3:1.
  meter: accentRamp[700],
  meterGradient: [accentRamp[700], accentRamp[800]],
  // Neutral-200 vanished on the top half, which is the light ground.
  onHalf: neutral[900],
  missedLine: neutral[600],
  // The bar is the ground shaded a little, as the dark bar is; on neutral-300 the inactive tabs fell under AA
  // (TR-134). The tabs take deeper steps than the dark theme's: neutral-700 and accent-800.
  chrome: mix(neutral[200], '#000000', 0.03),
  navInactive: neutral[700],
  navActive: accentRamp[800],
  lineMid: neutral[500],
  lineStrong: neutral[500],
  section: accentRamp[100],
  sectionGlow: accentRamp[200],
  cellStyle: 'filled',
  mono: false,
};

/**
 * A theme drawn with the appearance choices of Settings (TR-98, src/ui/appearance.ts). With the defaults it is the
 * theme itself, the very same object, so nothing is drawn differently until someone chooses.
 */
export function withAppearance(th: Theme, { cellStyle = th.cellStyle, accentMode }: { cellStyle?: CellStyle; accentMode?: AccentMode }): Theme {
  const mono = accentMode === undefined ? th.mono : accentMode === 'mono';
  return cellStyle === th.cellStyle && mono === th.mono ? th : { ...th, cellStyle, mono };
}

/** 0.7× density: base unit 2.8 px (2.8, 5.6, 8.4, 11.2, 16.8, 22.4). */
export const space = { 1: 2.8, 2: 5.6, 3: 8.4, 4: 11.2, 5: 14, 6: 16.8, 8: 22.4, 10: 28, 12: 33.6 } as const;

/** `tag` is Nocturne's `calc(--radius-md * 0.75)`. */
export const radius = { sm: 4, tag: 6, md: 8, lg: 14, pill: 999 } as const;

/**
 * Inter at the two weights Nocturne uses — 400 and 500. The readme forbids going past
 * 500 ("hierarchy here is size and space"), so there is no semibold or bold face.
 * React Native resolves a custom face by family name rather than by `fontWeight`,
 * so each weight is its own family here and styles pick the face.
 */
export const font = {
  family: 'Inter',
  medium: 'Inter-Medium',
  /** The canvas sets every numeric readout in the platform's monospace. */
  mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) as string,
  size: {
    cell: 8.5,
    micro: 9,
    meta: 10.5,
    label: 11.5,
    mono: 12,
    control: 14,
    xs: 11,
    sm: 12.5,
    body: 13,
    md: 15,
    lg: 17,
    xl: 22,
    title: 24,
    brand: 30,
  } as const,
} as const;

/**
 * The canvas tracks in em; React Native's `letterSpacing` is absolute, so the value
 * has to be derived from the size it is applied at.
 */
const TRACK_EM = { label: 0.1, kicker: 0.14, title: -0.01 } as const;
export const track = (role: keyof typeof TRACK_EM, size: number): number =>
  Math.round(TRACK_EM[role] * size * 100) / 100;

/**
 * Nocturne's `--shadow-sm/md/lg`: a 1 px ring plus ambient darkness, never a blurred
 * drop. `lg`'s offset is negative because the only surface at that step is a sheet
 * anchored to the bottom, whose single visible edge is its top. Black here is the
 * readme's one sanctioned exception: ambient darkness is a shadow, not a color.
 */
const ambient = {
  sm: null,
  md: { shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 9, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  lg: { shadowColor: '#000', shadowOpacity: 0.65, shadowRadius: 20, shadowOffset: { width: 0, height: -16 }, elevation: 16 },
} as const;

export function elevation(level: 'sm' | 'md' | 'lg', th: Theme) {
  const ring = { sm: th.line, md: th.lineMid, lg: th.lineStrong }[level];
  return { borderWidth: 1, borderColor: ring, ...(ambient[level] ?? {}) };
}

/** Minimum touch target (accessibility, TR-75). */
export const TOUCH = 44;

/**
 * How far the system's text size may scale words drawn in a box of fixed size (TR-75): not at all in a cell or in
 * Month's day strip, whose columns are 9.5 points wide; up to the 130 % TR-75 asks for in the editor preview's day
 * boxes, which hold it on a 320-point-wide phone. Everywhere else text scales freely.
 */
export const TEXT_SCALE = { cell: 1, preview: 1.3 } as const;

/*
 * Month's days (TR-49), the canvas's cell style A ("relleno suave", its `cellFor`): done is a solid fill of the
 * activity's hue, the minimum the bottom half filled over a soft tint, skipped the canvas's grey, a day due with no log
 * the hue at 14 % (8 % when the frequency is flexible), a day off the schedule a faint hairline; `Cell` rings today.
 * In grey, a skipped day and a day to do were one fill (1.0:1 apart), and a missed day and an off day one outline
 * (1.3:1 apart, the off day the stronger in the light theme). Each state now differs from every other state its row
 * can show by a shape, or by a contrast that can be seen (TR-123, TR-75):
 * - a skipped day keeps its grey and carries a dash across its middle, half its width, in the faint grey Today draws a
 *   skipped check in, at 3:1 or more on that grey;
 * - a missed day's outline is `missedLine`, at 3:1 or more on the ground;
 * - an off day's hairline is the theme's line at 55 %: the canvas's neutral-800 on the dark ground, and neutral-400 on
 *   the light one, where neutral-800 at 55 % read stronger than a missed day.
 *
 * Settings → Appearance offers the canvas's other two styles (TR-98), drawn by the same `cellLook` and the same `Cell`:
 * - C, dots (canvas 1d, "puntos"): style A in circles. Nothing else changes, so TR-123's rule holds as it does in A.
 * - B, outlined (canvas 1c, "delineado"): every day is an outline, and a done day fills in. Done is the hue's line at
 *   1.5 over the hue at 38 %; the minimum the same line dashed, with no fill; a day to do, or available, the hue's line
 *   at 1 point and 45 %; a skipped day the neutral outline of the canvas's card, at 1.5, with the dash style A gives it;
 *   a missed day and an off day keep the lines they have in A, the canvas drawing no missed day. The canvas's 45 % reads
 *   at 2.2 to 2.7:1 on the dark ground: more than an off day's hairline, less than the 3:1 TR-123 asks of a line that is
 *   seen. The canvas is kept there, so in this style three pairs of a row are told apart by less than the rule asks
 *   (`tokens.test.ts` lists them): a day to do against an off day, an available day against an off day, and a day to do
 *   against a missed one, both empty outlines, which differ by their colour and by the side of today they are on. The
 *   light theme, which the canvas does not draw, takes the hue at 75 %, at 3:1 or more, since 45 % read at 1.9:1 there,
 *   1.5:1 from an off day.
 */

/** The canvas's strengths: the tint of a day to do and of the minimum's top half, of an available day, of an off day's line, of the outlined style's done day. */
const CELL_TINT = { soft: 0.14, flex: 0.08, off: 0.55, outlinedDone: 0.38 } as const;
/** The outlined style's line round a day to do: the canvas's 45 % of the hue on the dark ground, 75 % on the light one. */
const OUTLINED_DUE = { dark: 0.45, light: 0.75 } as const;
/** The line of a done, minimum or skipped day in the outlined style: the canvas's 1.5. Every other line is 1 point. */
const OUTLINED_WEIGHT = 1.5;

/**
 * What a day draws: its fill and its line ('transparent' for none), the line's width and whether it is dashed, the
 * minimum's half, the skipped day's dash, the paused day's bars, a letter's ink, and whether it is a circle.
 */
export interface CellLook {
  fill: string;
  line: string;
  /** The line's width in points: 1, or the outlined style's 1.5 round a done, minimum or skipped day. */
  lineWidth: number;
  /** A dashed line: the outlined style's minimum. */
  dashed: boolean;
  half: boolean;
  /** The colour of the dash across a skipped day, or null. */
  dash: string | null;
  /** The colour of a paused day's two upright bars, or null (TR-167). */
  bars: string | null;
  ink: string;
  /** A circle rather than a rounded square: the dots style. */
  round: boolean;
}

/** The look of a day in `state`, for an activity of the hue `hue`, in the theme `th`, in the theme's cell style or in `style`. */
export function cellLook(state: CellState, hue: string, th: Theme, style: CellStyle = th.cellStyle): CellLook {
  if (style === 'outlined') return outlinedLook(state, hue, th);
  return { ...filledLook(state, hue, th), round: style === 'dots' };
}

/** A day with nothing drawn yet, in the shape every style starts from. */
const blank = (th: Theme): CellLook => ({ fill: 'transparent', line: 'transparent', lineWidth: 1, dashed: false, half: false, dash: null, bars: null, ink: th.muted, round: false });

/** Style A, filled, which style C draws in circles. */
function filledLook(state: CellState, hue: string, th: Theme): CellLook {
  const look = blank(th);
  switch (state) {
    case 'done':
      return { ...look, fill: hue, ink: th.onAccent };
    case 'min':
      return { ...look, fill: rgba(hue, CELL_TINT.soft), half: true, ink: th.text };
    case 'skip':
      return { ...look, fill: th.surface2, dash: th.faint };
    case 'pending':
    case 'future':
      return { ...look, fill: rgba(hue, CELL_TINT.soft), ink: hue };
    // A past due day with no log. TR-49 and the glossary both ask for a neutral outline here: present, but never red.
    // The miss is recorded, not scolded.
    case 'missed':
      return { ...look, line: th.missedLine };
    case 'flex':
    case 'flex-future':
      return { ...look, fill: rgba(hue, CELL_TINT.flex), ink: hue };
    // A pause (TR-167): the two bars of a pause on an off day's hairline, in the faint grey of a skipped day's dash.
    case 'paused':
      return { ...look, line: rgba(th.line, CELL_TINT.off), bars: th.faint };
    default: // 'none': a day this activity is not scheduled on
      return { ...look, line: rgba(th.line, CELL_TINT.off) };
  }
}

/** Style B, outlined: outlines that fill in as the days are done. */
function outlinedLook(state: CellState, hue: string, th: Theme): CellLook {
  const look = blank(th);
  switch (state) {
    case 'done':
      return { ...look, fill: rgba(hue, CELL_TINT.outlinedDone), line: hue, lineWidth: OUTLINED_WEIGHT, ink: th.text };
    case 'min':
      return { ...look, line: hue, lineWidth: OUTLINED_WEIGHT, dashed: true, ink: th.text };
    // The neutral outline of the canvas's card (its neutral-800), with the dash a skipped day carries in every style.
    case 'skip':
      return { ...look, line: th.line, lineWidth: OUTLINED_WEIGHT, dash: th.faint };
    // The canvas draws a day to do and an available day alike here: neither is filled in yet.
    case 'pending':
    case 'future':
    case 'flex':
    case 'flex-future':
      return { ...look, line: rgba(hue, OUTLINED_DUE[th.name]), ink: hue };
    case 'missed':
      return { ...look, line: th.missedLine };
    case 'paused':
      return { ...look, line: rgba(th.line, CELL_TINT.off), bars: th.faint };
    default:
      return { ...look, line: rgba(th.line, CELL_TINT.off) };
  }
}

/*
 * Interaction states, defined once (the Nocturne readme's "Interaction states", TR-150). Every control takes its
 * hovered, pressed, focused and disabled look from here; `usePressState` (states.ts) says which it is in.
 * - A filled, outlined or ghost control (a button, a chip, a segment) takes a tint of its ink as its ground:
 *   Nocturne's `.btn-*:hover` and `:active`. So do the tiles and rows that take a tap (the editor's icons, colours and
 *   weekdays, a Today row, a Stats row). A chosen one keeps its chosen ground and takes the tint mixed into it, so it
 *   still reads as chosen while pressed; so does a control on an opaque ground of its own (`stateFill`'s `ground`).
 * - An outlined control drawn round a glyph (the month arrows, a stepper) changes its line: the canvas's hover
 *   line (accent-600) when hovered, Nocturne's pressed step (`th.pressed`) when pressed.
 * - A control that is only words or a bare glyph (a Settings row, a text link, the close of Today's hint) turns them
 *   the accent text, as the canvas hovers Settings' rows and the tab bar (accent-300).
 * - Keyboard focus is Nocturne's 2 px accent ring, 2 off the control.
 * - A text field holding focus, which is a field being typed in, draws its accent border and that ring, whether a tap
 *   or a keyboard gave it focus (`fieldFocus`; `useFieldFocus` in states.ts says when).
 * - A disabled control drops to 45 % opacity.
 * Today's check and a Month cell shrink a little while pressed instead (PRESS_SCALE). Reduce Motion turns the shrink off,
 * so under it they take a secondary control's pressed tint (`stateFill`): the check's circle, mixed into a done check's
 * hue, and a layer over a day's fill (TR-75).
 */

/** Where a control is: pressed, under a mouse or trackpad, or holding keyboard focus. */
export type InteractionState = { pressed?: boolean; hovered?: boolean; focused?: boolean };

/** Nocturne's disabled controls drop to 45 % opacity. */
export const DISABLED_OPACITY = 0.45;

/** Nocturne's tints by kind of control: the accent on a primary and a ghost, the text on a secondary. */
export const STATE_TINT = {
  primary: { hovered: 0.12, pressed: 0.22 },
  secondary: { hovered: 0.07, pressed: 0.14 },
  ghost: { hovered: 0.1, pressed: 0.18 },
} as const;
export type StateKind = keyof typeof STATE_TINT;

/**
 * The ground of a `kind` control hovered or pressed, or undefined at rest. Its ink is the accent (the text on a
 * secondary) unless the control has its own, as a danger one does. Over an opaque `ground` the tint is mixed in, so
 * the control stays opaque.
 */
export function stateFill(th: Theme, kind: StateKind, state: InteractionState, own: { ink?: string; ground?: string } = {}): string | undefined {
  const amount = state.pressed ? STATE_TINT[kind].pressed : state.hovered ? STATE_TINT[kind].hovered : 0;
  if (!amount) return undefined;
  const ink = own.ink ?? (kind === 'secondary' ? th.text : th.accent);
  return own.ground ? mix(own.ground, ink, amount) : rgba(ink, amount);
}

/**
 * The line of an outlined control drawn round a glyph: the theme's line at rest, accent-600 hovered (`accentLine`,
 * the canvas's hover line) and `th.pressed` pressed.
 */
export const stateLine = (th: Theme, state: InteractionState): string => (state.pressed ? th.pressed : state.hovered ? th.accentLine : th.line);

/** The words of a control that is only words: `rest` at rest, the accent text hovered or pressed. */
export const stateInk = (th: Theme, rest: string, state: InteractionState): string => (state.pressed || state.hovered ? th.accentText : rest);

/** Keyboard focus: the accent ring, 2 wide and 2 off the control, or 2 inside it where the control clips (a segment). */
export function focusRing(th: Theme, inset = false) {
  return { outlineWidth: 2, outlineStyle: 'solid', outlineColor: th.accent, outlineOffset: inset ? -2 : 2 } as const;
}

/**
 * A text field holding focus, which is a field being typed in: the canvas's accent border and Nocturne's ring 2 off it.
 * Unlike a control's ring it shows however the field got focus, a tap included, as `:focus-visible` matches a text
 * field focused by a click (TR-150).
 */
export const fieldFocus = (th: Theme) => ({ borderColor: th.accent, ...focusRing(th) });

/**
 * A text field at rest: the same ring, unseen. React Native makes a view's outline the first time it has one, and sets
 * the view's background again for it; Android then gives a text field the padding of its own default background, and its
 * words jumped against the border as it was tapped (TR-173). With the ring there from the start only its colour changes.
 */
export const fieldRest = (th: Theme) => ({ ...focusRing(th), outlineColor: 'transparent' });

/**
 * Keyboard focus on a Month cell: the ring 2 inside it, since the next day is a point and a half away. On a done day
 * (`solid`) the hue swallowed the accent (1.0 to 1.6:1), so the ring takes the ink drawn on a solid hue (`onAccent`),
 * at 5.7:1 or more; on every other day it is the accent, at 4.2:1 or more on what it lies on (TR-150). The outlined
 * style's done day is the hue at 38 %, where the accent read at 2.4:1 and `onAccent` at 2:1: there the ring takes the
 * text colour, at 6:1 or more (TR-98).
 */
export function cellFocusRing(th: Theme, solid: boolean, style: CellStyle = th.cellStyle) {
  return { ...focusRing(th, true), outlineColor: !solid ? th.accent : style === 'outlined' ? th.text : th.onAccent };
}

/** How far Today's check and a Month cell shrink while pressed. */
export const PRESS_SCALE = { check: 0.92, cell: 0.9 } as const;

/**
 * The shrink of a pressed control, or nothing: at rest, and under Reduce Motion (TR-75), where Today's check and a Month
 * cell show the press with `stateFill`'s pressed tint instead.
 */
export const pressScale = (scale: number, pressed: boolean, reduceMotion: boolean) => (pressed && !reduceMotion ? { transform: [{ scale }] } : null);

/**
 * The red, green and blue of a `#rrggbb` colour, or of the `rgb(r, g, b)` that mix() writes. Read as hex, an rgb() was
 * black: a chosen Stats row, its ground a mix(), turned near-black while pressed (TR-150).
 */
function channels(colour: string): [number, number, number] {
  const rgb = colour.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const n = parseInt(colour.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * An opaque blend of `top` over `bottom`, the equivalent of the design's
 * `color-mix(in srgb, hue N%, transparent)` once it has settled on the ground.
 * Use it where a translucent fill would let what sits behind it show through. Either colour can be one mix() wrote, so
 * a pressed control's tint mixes into a ground that is itself a blend (a chosen row's).
 */
export function mix(bottom: string, top: string, amount: number): string {
  const [br, bg, bb] = channels(bottom);
  const [tr, tg, tb] = channels(top);
  const c = (a: number, b: number) => Math.round(a + (b - a) * amount);
  return `rgb(${c(br, tr)}, ${c(bg, tg)}, ${c(bb, tb)})`;
}

/** rgba() helper for tints of an activity color, e.g. `rgba(activityColors.amber, 0.14)`. */
export function rgba(colour: string, alpha: number): string {
  const [r, g, b] = channels(colour);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
