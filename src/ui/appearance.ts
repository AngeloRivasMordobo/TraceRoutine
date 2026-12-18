/**
 * The appearance choices of Settings (TR-98): the variations the design canvas offers in its Tweaks, as settings.
 * - Cell style: A filled (canvas 1b), B outlined (canvas 1c) or C dots (canvas 1d). `cellLook` in tokens.ts draws each.
 * - Today's layout: the list (canvas 1e) or blocks, a ring and tiles two across (canvas 1f).
 * - Colours: one per activity, or every activity in the theme's accent (the canvas's "mono").
 * Each default is what the app drew before the choice existed (TR-90's decisions), so nothing changes until someone
 * picks another. They are saved as settings, each under its own key, and travel as the theme does: kept by a backup,
 * written back by a Replace, gone with the settings table on Delete all data. Pure TypeScript, so the store and Vitest
 * read it without React Native.
 */
export const CELL_STYLES = ['filled', 'outlined', 'dots'] as const;
export type CellStyle = (typeof CELL_STYLES)[number];

export const TODAY_LAYOUTS = ['list', 'blocks'] as const;
export type TodayLayout = (typeof TODAY_LAYOUTS)[number];

export const ACCENT_MODES = ['activity', 'mono'] as const;
export type AccentMode = (typeof ACCENT_MODES)[number];

export interface Appearance {
  cellStyle: CellStyle;
  todayLayout: TodayLayout;
  accentMode: AccentMode;
}

/** What the app draws until someone chooses otherwise: the canvas's defaults, which builds 1.0.x drew. */
export const DEFAULT_APPEARANCE: Appearance = { cellStyle: 'filled', todayLayout: 'list', accentMode: 'activity' };

const oneOf = <T extends string>(known: readonly T[], value: unknown, fallback: T): T => (known.includes(value as T) ? (value as T) : fallback);

/**
 * The choices as the settings hold them. One that is missing, or that this build does not know (a later build's, a
 * database edited by hand), reads as its default, so a screen never gets a style it cannot draw.
 */
export function readAppearance(settings: Record<string, string | undefined>): Appearance {
  return {
    cellStyle: oneOf(CELL_STYLES, settings.cellStyle, DEFAULT_APPEARANCE.cellStyle),
    todayLayout: oneOf(TODAY_LAYOUTS, settings.todayLayout, DEFAULT_APPEARANCE.todayLayout),
    accentMode: oneOf(ACCENT_MODES, settings.accentMode, DEFAULT_APPEARANCE.accentMode),
  };
}

/** The choices as settings, each under its own key: what a backup carries and what a Replace writes back. */
export function appearanceSettings({ cellStyle, todayLayout, accentMode }: Appearance): Record<keyof Appearance, string> {
  return { cellStyle, todayLayout, accentMode };
}
