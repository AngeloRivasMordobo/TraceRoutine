import { describe, expect, it } from 'vitest';
import { ACCENT_MODES, appearanceSettings, CELL_STYLES, DEFAULT_APPEARANCE, readAppearance, TODAY_LAYOUTS } from './appearance';

describe('the appearance choices of Settings (TR-98)', () => {
  it("offers the canvas's three cell styles, two Today layouts and two colour modes, each default the first", () => {
    expect(CELL_STYLES).toEqual(['filled', 'outlined', 'dots']); // canvas 1b, 1c, 1d
    expect(TODAY_LAYOUTS).toEqual(['list', 'blocks']); // canvas 1e, 1f
    expect(ACCENT_MODES).toEqual(['activity', 'mono']);
    // What builds 1.0.x drew, by TR-90's decisions: cell style A, Today's list, one colour per activity.
    expect(DEFAULT_APPEARANCE).toEqual({ cellStyle: 'filled', todayLayout: 'list', accentMode: 'activity' });
  });
  it('reads the defaults from settings that hold none of them, as every install has until a choice is made', () => {
    expect(readAppearance({})).toEqual(DEFAULT_APPEARANCE);
    expect(readAppearance({ lang: 'es', themeMode: 'light' })).toEqual(DEFAULT_APPEARANCE);
  });
  it('reads each choice from its own key, whatever the others hold', () => {
    for (const cellStyle of CELL_STYLES) expect(readAppearance({ cellStyle })).toEqual({ ...DEFAULT_APPEARANCE, cellStyle });
    for (const todayLayout of TODAY_LAYOUTS) expect(readAppearance({ todayLayout })).toEqual({ ...DEFAULT_APPEARANCE, todayLayout });
    for (const accentMode of ACCENT_MODES) expect(readAppearance({ accentMode })).toEqual({ ...DEFAULT_APPEARANCE, accentMode });
    expect(readAppearance({ cellStyle: 'dots', todayLayout: 'blocks', accentMode: 'mono' })).toEqual({ cellStyle: 'dots', todayLayout: 'blocks', accentMode: 'mono' });
  });
  it('reads a value it does not know as that choice\'s default, and keeps the ones it knows', () => {
    // A later build's style, a value in another case, an empty one: no screen gets a style it cannot draw.
    for (const unknown of ['hexagons', 'Filled', 'OUTLINED', '', ' dots', '1']) {
      expect(readAppearance({ cellStyle: unknown, todayLayout: 'blocks', accentMode: 'mono' }), unknown).toEqual({ cellStyle: 'filled', todayLayout: 'blocks', accentMode: 'mono' });
      expect(readAppearance({ cellStyle: 'dots', todayLayout: unknown, accentMode: unknown }), unknown).toEqual({ cellStyle: 'dots', todayLayout: 'list', accentMode: 'activity' });
    }
  });
  it('writes them back as it reads them, each under its own key and nothing else', () => {
    const chosen = { cellStyle: 'outlined', todayLayout: 'blocks', accentMode: 'mono' } as const;
    expect(appearanceSettings(chosen)).toEqual({ cellStyle: 'outlined', todayLayout: 'blocks', accentMode: 'mono' });
    expect(readAppearance(appearanceSettings(chosen))).toEqual(chosen);
    // Handed the whole store, it still writes its three keys only.
    expect(Object.keys(appearanceSettings({ ...chosen, lang: 'es', activities: [] } as never)).sort()).toEqual(['accentMode', 'cellStyle', 'todayLayout']);
  });
});
