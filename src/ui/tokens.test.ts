/**
 * Contrast of the theme pairs that carry text. The design only draws the dark theme; the light theme is
 * derived from the same ramps, and QA on iOS found selected options painted in their own colour, the
 * active tab and the kicker almost invisible on the light ground. WCAG AA asks 4.5:1 for small text.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import type { CellState } from '../engine';
import { LANGS, t } from '../i18n';
import en from '../i18n/en.json';
import { CELL_STYLES, type CellStyle } from './appearance';
import type { CellLook, Theme } from './tokens';

vi.mock('react-native', () => ({ Platform: { select: (o: Record<string, unknown>) => o.default } }));

const { ACTIVITY_COLOR_KEYS, accentRamp, activityColor, activityColors, cellFocusRing, cellLook, DISABLED_OPACITY, dark, fieldFocus, fieldRest, focusRing, light, mix, neutral, PRESS_SCALE, pressScale, rgba, STATE_TINT, stateFill, stateInk, stateLine, withAppearance } = await import('./tokens');

/** WCAG relative luminance of a #rrggbb colour, or of an `rgb(r, g, b)` (from mix()). */
function luminance(colour: string): number {
  const m = colour.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  const n = parseInt(m ? m.slice(1).map((v) => Number(v).toString(16).padStart(2, '0')).join('') : colour.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const root = fileURLToPath(new URL('../..', import.meta.url));

/** WCAG contrast ratio. */
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe.each([['dark', dark], ['light', light]] as const)('%s theme text contrast', (_, th) => {
  it('keeps the label of a selected pill or chip readable on its tint', () => {
    expect(contrast(th.onAccentTint, th.accentTint)).toBeGreaterThanOrEqual(4.5);
  });
  it('keeps accent text, the kicker and the active tab readable on the ground and on the tab bar', () => {
    for (const ground of [th.bg, th.chrome]) {
      expect(contrast(th.accentText, ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(th.kicker, ground)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('keeps the text of an accent tag readable on its tint', () => {
    expect(contrast(th.accentTagText, th.accentTint)).toBeGreaterThanOrEqual(4.5);
  });
  it("keeps a chosen control's label, and a Today row's name, readable while pressed or hovered (TR-150)", () => {
    // A press mixes the text at 14 % into a chosen control's own ground, 7 % hovered, so it still reads as chosen.
    for (const state of [{ pressed: true }, { hovered: true }]) {
      const touched = (ground: string) => stateFill(th, 'secondary', state, { ground }) ?? ground;
      expect(contrast(th.onAccentTint, touched(th.accentTint)), 'a chosen chip, segment or pill').toBeGreaterThanOrEqual(4.5);
      expect(contrast(th.onAccent, touched(th.accent)), 'a chosen weekday').toBeGreaterThanOrEqual(4.5);
      // A chosen icon's glyph on its accent at 12 %, over the form's ground and the icon sheet's: 3:1, as for a graphic.
      for (const ground of [th.bg, th.surface]) expect(contrast(th.accentText, touched(mix(ground, th.accent, 0.12))), 'a chosen icon').toBeGreaterThanOrEqual(3);
      // A row pending, done, or pointed out by a reminder, in each hue.
      for (const hue of Object.values(th.hues)) {
        for (const ground of [th.bg, mix(th.bg, hue, 0.06), mix(th.bg, hue, 0.12)]) expect(contrast(th.text, touched(ground)), 'a Today row').toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it("keeps Stats' trend line (the kicker colour) visible on the ground: 3:1, what WCAG asks of a graphic (TR-57)", () => {
    expect(contrast(th.kicker, th.bg)).toBeGreaterThanOrEqual(3);
  });
  it('labels the tab shown and the other tabs at 4.5:1 on the bar, what WCAG asks of a label (TR-134)', () => {
    // The dark bar's other tabs were the canvas's neutral-600, at 4.2:1: visible as an icon, short of a label.
    expect(contrast(th.navActive, th.chrome)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(th.navInactive, th.chrome)).toBeGreaterThanOrEqual(4.5);
  });
  it("keeps the Pro card's title, body and note readable at the top of its tint and where it fades out (TR-133)", () => {
    // Settings fades the card down from proTint at 55 % to nothing, over the ground.
    for (const ground of [mix(th.bg, th.proTint, 0.55), th.bg]) {
      for (const ink of [th.text, th.muted, th.accentText]) expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('dark theme, as the design draws it', () => {
  it('keeps the colours the screens used before they went through the theme', () => {
    expect(dark.accentTint).toBe(accentRamp[800]); // selected pill in Settings
    expect(dark.accentText).toBe(accentRamp[300]); // active tab, "+", percentages
    expect(dark.kicker).toBe(accentRamp[400]); // the kicker and the trend line in Stats
    expect(dark.accentTagText).toBe(accentRamp[100]);
    expect(dark.proTint).toBe(accentRamp[900]); // the Pro card's gradient (Android)
    // The bar: the ground at 88 % with black, accent-300 on the tab shown. The other tabs are neutral-500, one step up
    // from the canvas's neutral-600, by the decision of 2026-11-27 (TR-134), as the Google Play 1.0.0 build drew them.
    expect(dark.chrome).toBe(mix(dark.bg, '#000000', 0.12));
    expect(dark.navActive).toBe(accentRamp[300]);
    expect(dark.navInactive).toBe(neutral[500]);
  });
  it("keeps the canvas's greys, accent, danger, hues and meters, which the light theme's fixes leave alone (TR-147)", () => {
    // Except the tertiary words: neutral-600, one step up from the canvas's neutral-700, by the decision of 2026-11-27
    // (TR-147, TR-15). Subtitles and help text keep the canvas's neutral-600.
    expect([dark.muted, dark.subtle, dark.faint, dark.icon]).toEqual([neutral[500], neutral[600], neutral[600], neutral[400]]);
    expect([dark.accent, dark.danger]).toEqual(['#9184d9', '#d98a8a']);
    expect(dark.hues).toEqual(activityColors);
    expect(dark.meter).toBe(accentRamp[500]); // Today's bar, Stats' ring, Month's legend, the trend's area
    expect(dark.meterGradient).toEqual([accentRamp[600], accentRamp[400]]); // Month's overall bar
    expect(dark.onHalf).toBe(neutral[200]); // the check of a minimum day
    expect(dark.lineMid).toBe(neutral[700]); // Nocturne's --shadow-md ring
  });
  it("reads the tertiary words a step toward AA: 4:1 on the ground and the bar, 3.5:1 on a field's ground (TR-147, TR-15)", () => {
    // Today's gesture hint, Month's help, the Settings footer and the trend's axis sit on the ground; placeholders on a
    // field. The canvas's neutral-700 read at 2.7:1 and 2.3:1.
    for (const ground of [dark.bg, dark.chrome]) expect(contrast(dark.faint, ground)).toBeGreaterThanOrEqual(4);
    expect(contrast(dark.faint, dark.surface)).toBeGreaterThanOrEqual(3.5);
  });
});

describe('light theme', () => {
  it('no longer paints a selected label in the colour of its own background', () => {
    expect(light.onAccentTint).not.toBe(light.accentTint);
    expect(light.accentTint).not.toBe(accentRamp[800]);
  });
  it('labels every tab at 4.5:1 on a bar a shade darker than the ground, as the dark bar is (TR-134)', () => {
    expect(contrast(light.navInactive, light.chrome)).toBeGreaterThanOrEqual(4.5);
    expect(luminance(light.chrome)).toBeLessThan(luminance(light.bg));
  });
  // TR-147: QA measured the light greys, the accent, the activity hues and the meters under AA.
  it('reads every ink at 4.5:1 on the ground and on a card, placeholders and the footer included', () => {
    for (const ink of ['text', 'muted', 'subtle', 'faint', 'icon', 'textSoft', 'accent', 'accentText', 'kicker', 'danger'] as const) {
      for (const ground of [light.bg, light.surface]) expect(contrast(light[ink], ground), ink).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('reads help text and accent text at 4.5:1 on the tab bar ground too', () => {
    for (const ink of [light.subtle, light.accentText]) expect(contrast(ink, light.chrome)).toBeGreaterThanOrEqual(4.5);
  });
  it('draws each activity hue at 4.5:1 on the ground and on a card, with the light text on it at 4.5:1', () => {
    for (const [key, hue] of Object.entries(light.hues)) {
      for (const ground of [light.bg, light.surface]) expect(contrast(hue, ground), key).toBeGreaterThanOrEqual(4.5);
      expect(contrast(light.onAccent, hue), key).toBeGreaterThanOrEqual(4.5); // a done day, a done check
    }
    expect(contrast(light.onAccent, light.accent)).toBeGreaterThanOrEqual(4.5); // a chosen weekday
  });
  it("draws a meter at 3:1 on its track, and the onboarding's active dot and Month's today ring at 3:1 on the ground", () => {
    for (const fill of [light.meter, ...light.meterGradient]) expect(contrast(fill, light.surface2)).toBeGreaterThanOrEqual(3);
    expect(contrast(light.kicker, light.bg)).toBeGreaterThanOrEqual(3);
  });
  it("draws a minimum day's check at 3:1 on the top half of its circle, which is the row's own ground", () => {
    // Today's row is the ground with 6 % of the hue once the day is logged.
    for (const hue of Object.values(light.hues)) expect(contrast(light.onHalf, mix(light.bg, hue, 0.06))).toBeGreaterThanOrEqual(3);
  });
  it("keeps the toast's ring and a lifted chip's as they were, now that the faint words are darker", () => {
    expect(light.lineMid).toBe(neutral[500]);
  });
});

describe('interaction states, defined once (TR-150)', () => {
  it("takes Nocturne's values: 45 % disabled, its hover and active tints, a 2-point accent ring 2 off the control", () => {
    expect(DISABLED_OPACITY).toBe(0.45);
    expect(STATE_TINT).toEqual({ primary: { hovered: 0.12, pressed: 0.22 }, secondary: { hovered: 0.07, pressed: 0.14 }, ghost: { hovered: 0.1, pressed: 0.18 } });
    expect(focusRing(dark)).toEqual({ outlineWidth: 2, outlineStyle: 'solid', outlineColor: dark.accent, outlineOffset: 2 });
    expect(focusRing(light, true).outlineOffset).toBe(-2); // inside a segment, which clips
  });
  it("rings a focused Month cell at 3:1 on what the ring lies on, a done day's solid hue included", () => {
    // The ring is 2 inside the cell. On a done day the accent read at 1.0 to 1.6:1 against the hue.
    for (const th of [dark, light]) {
      for (const [key, hue] of Object.entries(th.hues)) {
        expect(contrast(cellFocusRing(th, true).outlineColor, hue), `${th.name} ${key}: done`).toBeGreaterThanOrEqual(3);
        // A day to do and a minimum day's top half are the hue at 14 % over the ground, a flexible day at 8 %.
        for (const tint of [0.14, 0.08]) expect(contrast(cellFocusRing(th, false).outlineColor, mix(th.bg, hue, tint)), `${th.name} ${key}: ${tint}`).toBeGreaterThanOrEqual(3);
      }
      // A skipped day, and a missed or unscheduled one, which show the ground.
      for (const ground of [th.surface2, th.bg]) expect(contrast(cellFocusRing(th, false).outlineColor, ground), th.name).toBeGreaterThanOrEqual(3);
      expect(cellFocusRing(th, false)).toEqual(focusRing(th, true)); // the accent ring everywhere else
    }
  });
  it("draws a text field being typed in with its accent border and the 2-point accent ring 2 off it, Nocturne's focus ring", () => {
    // It drew the border alone. The ring is the one a control takes for keyboard focus; a field takes it from a tap too.
    for (const th of [dark, light]) expect(fieldFocus(th)).toEqual({ borderColor: th.accent, ...focusRing(th) });
    expect(fieldFocus(light)).toMatchObject({ outlineWidth: 2, outlineColor: light.accent, outlineOffset: 2 });
  });
  it('gives a text field its ring from the start, unseen, so that focus changes nothing but colours (TR-173)', () => {
    // An outline that came with focus made Android drop the field's padding, and its words jumped against the border.
    for (const th of [dark, light]) {
      expect(fieldRest(th)).toEqual({ ...fieldFocus(th), outlineColor: 'transparent', borderColor: undefined });
      const changed = Object.entries(fieldFocus(th)).filter(([key, value]) => (fieldRest(th) as Record<string, unknown>)[key] !== value).map(([key]) => key);
      expect(changed).toEqual(['borderColor', 'outlineColor']);
    }
  });
  it('types every word of the app into the shared Input, so every field takes that look', () => {
    // The editor's fields, the value and a day's note, the words for "Other" and the word that confirms Delete all data.
    const fields: string[] = [];
    for (const dir of ['app', 'src']) {
      for (const rel of readdirSync(join(root, dir), { recursive: true }) as string[]) {
        if (!/\.tsx?$/.test(rel) || rel.includes('.test.')) continue;
        const source = readFileSync(join(root, dir, rel), 'utf8');
        for (const m of source.matchAll(/<TextInput\b/g)) fields.push(`${dir}/${rel}:${source.slice(0, m.index).split('\n').length}`);
      }
    }
    expect(fields.map((f) => f.split(':')[0]), 'a TextInput of its own: use Input (src/ui/controls.tsx)').toEqual(['src/ui/controls.tsx']);
  });
  it("keeps the pressed step of the readme: accent-400 on the dark ground, accent-600 on the light one", () => {
    expect(dark.pressed).toBe(accentRamp[400]);
    expect(light.pressed).toBe(accentRamp[600]);
  });
  it('draws the pressed line at 3:1 on the grounds the outlined controls sit on, which is what WCAG asks of a line', () => {
    for (const th of [dark, light]) for (const ground of [th.bg, th.surface, th.chrome]) expect(contrast(th.pressed, ground)).toBeGreaterThanOrEqual(3);
  });
  it("tints a control's ground with its ink, and nothing at rest", () => {
    for (const th of [dark, light]) {
      expect(stateFill(th, 'primary', {})).toBeUndefined();
      expect(stateFill(th, 'primary', { pressed: true })).toBe(rgba(th.accent, 0.22));
      expect(stateFill(th, 'secondary', { hovered: true })).toBe(rgba(th.text, 0.07));
      expect(stateFill(th, 'ghost', { pressed: true, hovered: true }, { ink: th.danger })).toBe(rgba(th.danger, 0.18));
      // Over an opaque ground the tint is mixed in, so the control stays opaque.
      expect(stateFill(th, 'secondary', { pressed: true }, { ground: th.surface })).toBe(mix(th.surface, th.text, 0.14));
    }
  });
  it("mixes a press into a ground that is itself a mix(), as into the same colour written in hex", () => {
    // A chosen Stats row's ground is its hue at 8 % over the screen's, an rgb() from mix(). Read as hex it was black, so
    // pressed the row turned near-black: rgb(6, 6, 7) under the light theme's dark text.
    const hex = (rgb: string) => `#${(rgb.match(/\d+/g) ?? []).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;
    for (const th of [dark, light]) {
      const chosen = mix(th.bg, th.hues.sky, 0.08);
      expect(stateFill(th, 'secondary', { pressed: true }, { ground: chosen })).toBe(mix(hex(chosen), th.text, 0.14));
      expect(mix(th.text, chosen, 1)).toBe(chosen);
      expect(rgba(chosen, 0.5)).toBe(rgba(hex(chosen), 0.5));
      // Still lighter than the row at rest in the dark theme, darker in the light one: the text's tint, not black.
      const [rest, pressed] = [chosen, stateFill(th, 'secondary', { pressed: true }, { ground: chosen }) ?? ''].map(luminance);
      expect(th.name === 'dark' ? pressed > rest : pressed < rest, th.name).toBe(true);
      expect(contrast(th.text, stateFill(th, 'secondary', { pressed: true }, { ground: chosen }) ?? ''), th.name).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("changes an outlined glyph control's line: the canvas's hover line hovered, the pressed step pressed", () => {
    for (const th of [dark, light]) {
      expect(stateLine(th, {})).toBe(th.line);
      expect(stateLine(th, { hovered: true })).toBe(accentRamp[600]);
      expect(stateLine(th, { pressed: true, hovered: true })).toBe(th.pressed);
    }
  });
  it('turns the words of a control that is only words the accent text, hovered or pressed', () => {
    expect(stateInk(dark, dark.text, {})).toBe(dark.text);
    expect(stateInk(dark, dark.text, { pressed: true })).toBe(accentRamp[300]); // the canvas's hover on Settings' rows
    expect(stateInk(light, light.subtle, { hovered: true })).toBe(light.accentText);
  });
  it("shrinks Today's check and a Month cell while pressed, and neither under Reduce Motion", () => {
    expect(PRESS_SCALE).toEqual({ check: 0.92, cell: 0.9 });
    expect(pressScale(PRESS_SCALE.cell, true, false)).toEqual({ transform: [{ scale: 0.9 }] });
    expect(pressScale(PRESS_SCALE.cell, true, true)).toBeNull();
    expect(pressScale(PRESS_SCALE.check, false, false)).toBeNull();
  });
  it('gives every control of the app its focused look: each Pressable tracks its state with usePressState', () => {
    // Today's check, a Month cell or the editor's swatches showed no ring at all, or the platform's own, which the
    // Nocturne readme forbids. Left out: a sheet's backdrop, behind the sheet whose own controls take the keyboard.
    const bare: string[] = [];
    for (const dir of ['app', 'src']) {
      for (const rel of readdirSync(join(root, dir), { recursive: true }) as string[]) {
        if (!rel.endsWith('.tsx') || rel.includes('.test.')) continue;
        const source = readFileSync(join(root, dir, rel), 'utf8');
        for (const m of source.matchAll(/<Pressable\b/g)) {
          const rest = source.slice(m.index);
          // Its props: up to its end, or to its first child that closes itself.
          const tag = rest.slice(0, Math.min(...['</Pressable>', '/>'].map((close) => rest.indexOf(close)).filter((i) => i >= 0)));
          if (!tag.includes('.handlers}') && !tag.includes("accessibilityLabel={t('app.close')}")) bare.push(`${dir}/${rel}:${source.slice(0, m.index).split('\n').length}`);
        }
      }
    }
    expect(bare, 'Pressables with no focused look: spread usePressState().handlers and draw ui.focused with focusRing (src/ui/tokens.ts)').toEqual([]);
  });
});

describe("Month's days, told apart without colour (TR-123, TR-49, TR-75)", () => {
  // In grey, a skipped day and a day to do were one fill (1.0:1 apart), and a missed day and an off day one outline
  // (1.3:1 apart in the dark theme; in the light one the off day was the stronger, 2.7:1 on the ground to 1.6:1).
  /**
   * The states one row of Month can show (`cellState`, src/engine/consistency.ts): a "times a week" activity shows
   * available days where the others show days due, today's pending one and missed ones.
   */
  const ROWS: Record<'due' | 'flexible', CellState[]> = {
    due: ['done', 'min', 'skip', 'pending', 'future', 'missed', 'paused', 'none'],
    flexible: ['done', 'min', 'skip', 'flex', 'flex-future', 'paused', 'none'],
  };
  /** A colour as it shows on `ground`: an rgba() tint settles on it, as mix() settles one. */
  const settled = (colour: string, ground: string) => {
    const m = colour.match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/);
    return m ? mix(ground, `#${m.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`, Number(m[4])) : colour;
  };
  /**
   * What a day shows without any colour: a fill or none, a line or none, the minimum's half, the skipped day's dash, and
   * today's ring, which a pending day always carries, being today's.
   */
  const shape = (state: CellState, look: CellLook) =>
    JSON.stringify({ fill: look.fill !== 'transparent', line: look.line !== 'transparent', half: look.half, dash: !!look.dash, bars: !!look.bars, ring: state === 'pending' });

  it('covers every state of the grid between the two kinds of row', () => {
    expect([...new Set([...ROWS.due, ...ROWS.flexible])].sort()).toEqual(Object.keys(en.states).sort());
  });
  for (const th of [dark, light]) {
    // Each hue of the theme, and the meter's, which the legend draws its swatches in.
    for (const [name, hue] of [...Object.entries(th.hues), ['meter', th.meter]]) {
      it(`tells every two states of a row apart by a shape, or by a contrast that can be seen (${th.name}, ${name})`, () => {
        for (const states of Object.values(ROWS)) {
          states.forEach((a, i) => {
            for (const b of states.slice(i + 1)) {
              const [x, y] = [cellLook(a, hue, th), cellLook(b, hue, th)];
              if (shape(a, x) !== shape(b, y)) continue; // a dash, a fill against a line, a half, today's ring
              const pair = `${a} / ${b}`;
              if (x.fill === y.fill && x.line === y.line) {
                // Drawn alike, they are one state to the eye: the legend and a screen reader give them one word.
                for (const lang of LANGS) expect(t(`states.${a}`, undefined, lang), pair).toBe(t(`states.${b}`, undefined, lang));
              } else if (x.fill !== 'transparent') {
                // Two fills: one reads at 3:1 against the other, what WCAG asks of a graphic beside another colour (1.4.11).
                expect(contrast(settled(x.fill, th.bg), settled(y.fill, th.bg)), pair).toBeGreaterThanOrEqual(3);
              } else {
                // Two outlines: one a line that is seen, at 3:1 on the ground, as WCAG asks of a graphic; the other a
                // hairline that only marks the day's place, under 1.5:1.
                const [strong, weak] = [x.line, y.line].map((line) => contrast(settled(line, th.bg), th.bg)).sort((p, q) => q - p);
                expect(strong, pair).toBeGreaterThanOrEqual(3);
                expect(weak, pair).toBeLessThan(1.5);
              }
            }
          });
        }
      });
    }
  }
  it("crosses a skipped day with a dash at 3:1 or more on its grey, in the faint grey of Today's skipped check", () => {
    for (const th of [dark, light]) {
      const { fill, dash } = cellLook('skip', th.hues.sky, th);
      expect(dash, th.name).toBe(th.faint);
      expect(contrast(dash ?? fill, fill), th.name).toBeGreaterThanOrEqual(3);
    }
  });
  it("marks a paused day with two bars at 3:1 or more on the ground, on an off day's hairline, in every style (TR-167)", () => {
    for (const th of [dark, light]) for (const style of ['filled', 'outlined', 'dots'] as const) {
      const { fill, line, bars } = cellLook('paused', th.hues.sky, th, style);
      expect({ fill, line, bars }, `${th.name} ${style}`).toEqual({ fill: 'transparent', line: cellLook('none', th.hues.sky, th, style).line, bars: th.faint });
      expect(contrast(bars ?? th.bg, th.bg), `${th.name} ${style}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('outlines a missed day at 3:1 or more on the ground, and an off day with a hairline well under it, in both themes', () => {
    for (const th of [dark, light]) {
      const [missed, off] = (['missed', 'none'] as const).map((s) => contrast(settled(cellLook(s, th.hues.sky, th).line, th.bg), th.bg));
      expect(missed, th.name).toBeGreaterThanOrEqual(3);
      expect(off, th.name).toBeLessThan(1.5);
    }
  });
  it("keeps the rest as the canvas draws it: the off day's neutral-800 at 55 % on the dark ground, the skipped grey, the 14 % and 8 % tints", () => {
    expect(cellLook('none', activityColors.sky, dark).line).toBe(rgba(neutral[800], 0.55));
    expect(cellLook('skip', activityColors.sky, dark).fill).toBe(neutral[900]);
    for (const th of [dark, light]) {
      const hue = th.hues.teal;
      expect(cellLook('done', hue, th)).toEqual({ fill: hue, line: 'transparent', lineWidth: 1, dashed: false, half: false, dash: null, bars: null, ink: th.onAccent, round: false });
      expect(cellLook('min', hue, th)).toMatchObject({ fill: rgba(hue, 0.14), line: 'transparent', half: true, dash: null });
      for (const s of ['pending', 'future'] as const) expect(cellLook(s, hue, th), s).toMatchObject({ fill: rgba(hue, 0.14), line: 'transparent', half: false, dash: null });
      for (const s of ['flex', 'flex-future'] as const) expect(cellLook(s, hue, th), s).toMatchObject({ fill: rgba(hue, 0.08), line: 'transparent', half: false, dash: null });
      expect(cellLook('skip', hue, th)).toMatchObject({ fill: th.surface2, line: 'transparent', half: false });
    }
  });
});

describe("the three cell styles of Settings → Appearance (TR-98)", () => {
  const STATES = Object.keys(en.states) as CellState[];
  /** Each theme with each of its hues, and the meter's, which the legend draws its swatches in. */
  const GROUNDS: [Theme, string, string][] = [dark, light].flatMap((th) => [...Object.entries(th.hues), ['meter', th.meter]].map(([name, hue]): [Theme, string, string] => [th, name, hue]));
  /** A colour as it shows on the ground: an rgba() tint settles on it. */
  const settled = (colour: string, th: Theme) => {
    const m = colour.match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/);
    return m ? mix(th.bg, `#${m.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`, Number(m[4])) : colour === 'transparent' ? th.bg : colour;
  };

  /**
   * A day as builds 1.0.0 and 1.0.1 drew it, before the styles: the function `cellLook` was, kept here word for word.
   * `Cell` drew its line 1 point wide, solid, round a square with rounded corners.
   */
  function before(state: CellState, hue: string, th: Theme) {
    const look = { fill: 'transparent', line: 'transparent', half: false, dash: null as string | null, ink: th.muted };
    switch (state) {
      case 'done':
        return { ...look, fill: hue, ink: th.onAccent };
      case 'min':
        return { ...look, fill: rgba(hue, 0.14), half: true, ink: th.text };
      case 'skip':
        return { ...look, fill: th.surface2, dash: th.faint };
      case 'pending':
      case 'future':
        return { ...look, fill: rgba(hue, 0.14), ink: hue };
      case 'missed':
        return { ...look, line: th.missedLine };
      case 'flex':
      case 'flex-future':
        return { ...look, fill: rgba(hue, 0.08), ink: hue };
      default:
        return { ...look, line: rgba(th.line, 0.55) };
    }
  }

  it('offers them in the order of the canvas: A filled, B outlined, C dots, and both themes start filled', () => {
    expect(CELL_STYLES).toEqual(['filled', 'outlined', 'dots']);
    expect([dark.cellStyle, light.cellStyle]).toEqual(['filled', 'filled']);
  });
  it('draws the filled style, which nobody has to choose, exactly as before the styles: every state, hue and theme', () => {
    for (const [th, name, hue] of GROUNDS) {
      for (const state of STATES) {
        if (state === 'paused') continue; // a state no build had (TR-167)
        const was = { ...before(state, hue, th), bars: null, lineWidth: 1, dashed: false, round: false };
        expect(cellLook(state, hue, th), `${th.name} ${name} ${state}`).toEqual(was);
        expect(cellLook(state, hue, th, 'filled'), `${th.name} ${name} ${state}`).toEqual(was);
      }
    }
  });
  it('draws the dots style as the filled one in circles, and nothing else changes (canvas 1d)', () => {
    for (const [th, name, hue] of GROUNDS) {
      for (const state of STATES) expect(cellLook(state, hue, th, 'dots'), `${th.name} ${name} ${state}`).toEqual({ ...cellLook(state, hue, th, 'filled'), round: true });
    }
  });
  it("draws the outlined style as the canvas's card 1c: every day an outline, a done day filled in, the minimum dashed", () => {
    for (const [th, name, hue] of GROUNDS) {
      const look = (state: CellState) => cellLook(state, hue, th, 'outlined');
      const at = `${th.name} ${name}`;
      // Done: the hue's line at 1.5 over the hue at 38 %. The minimum: the same line dashed, and no fill.
      expect(look('done'), at).toMatchObject({ fill: rgba(hue, 0.38), line: hue, lineWidth: 1.5, dashed: false });
      expect(look('min'), at).toMatchObject({ fill: 'transparent', line: hue, lineWidth: 1.5, dashed: true });
      // Skipped: the card's neutral outline (neutral-800 on the dark ground), with the dash of TR-123.
      expect(look('skip'), at).toMatchObject({ fill: 'transparent', line: th.line, lineWidth: 1.5, dashed: false, dash: th.faint });
      // A day to do and an available one: the hue's line at 1 point, the canvas's 45 % on the dark ground.
      for (const state of ['pending', 'future', 'flex', 'flex-future'] as const) {
        expect(look(state), `${at} ${state}`).toMatchObject({ fill: 'transparent', line: rgba(hue, th.name === 'dark' ? 0.45 : 0.75), lineWidth: 1, dashed: false, ink: hue });
      }
      // A missed day and an off day, which the canvas's card does not tell apart from style A's.
      expect(look('missed'), at).toMatchObject({ fill: 'transparent', line: th.missedLine, lineWidth: 1 });
      expect(look('none'), at).toMatchObject({ fill: 'transparent', line: rgba(th.line, 0.55), lineWidth: 1 });
      for (const state of STATES) {
        expect(look(state), `${at} ${state}`).toMatchObject({ half: false, round: false }); // squares, and no half: the minimum is its dashes
        if (state !== 'skip') expect(look(state).dash, `${at} ${state}`).toBeNull();
      }
    }
    expect(cellLook('skip', activityColors.amber, dark, 'outlined').line).toBe(neutral[800]); // the card's #3f424d
  });

  /**
   * The states one row of Month can show (`cellState`, src/engine/consistency.ts): a "times a week" activity shows
   * available days where the others show days due, today's pending one and missed ones.
   */
  const ROWS: CellState[][] = [
    ['done', 'min', 'skip', 'pending', 'future', 'missed', 'paused', 'none'],
    ['done', 'min', 'skip', 'flex', 'flex-future', 'paused', 'none'],
  ];
  /** What a day shows without any colour: a fill or none, a line or none and whether it is dashed, the half, the dash, today's ring. */
  const shape = (state: CellState, look: CellLook) =>
    JSON.stringify({ fill: look.fill !== 'transparent', line: look.line !== 'transparent', dashed: look.dashed, half: look.half, dash: !!look.dash, bars: !!look.bars, ring: state === 'pending' });
  /** How strongly a line reads on the ground. */
  const onGround = (line: string, th: Theme) => contrast(settled(line, th), th.bg);
  /**
   * TR-123's rule for two states of a row: they differ by a shape; or, drawn alike, they carry one word; or two fills
   * read at 3:1 against each other; or, of two outlines, one is seen, at 3:1 on the ground, and the other is a hairline
   * under 1.5:1.
   */
  function toldApart(a: CellState, b: CellState, hue: string, th: Theme, style: CellStyle): boolean {
    const [x, y] = [cellLook(a, hue, th, style), cellLook(b, hue, th, style)];
    if (shape(a, x) !== shape(b, y)) return true;
    if (x.fill === y.fill && x.line === y.line) return LANGS.every((lang) => t(`states.${a}`, undefined, lang) === t(`states.${b}`, undefined, lang));
    if (x.fill !== 'transparent') return contrast(settled(x.fill, th), settled(y.fill, th)) >= 3;
    const [strong, weak] = [x.line, y.line].map((line) => onGround(line, th)).sort((p, q) => q - p);
    return strong >= 3 && weak < 1.5;
  }
  /** The pairs of a row the rule does not tell apart, as "a / b". */
  const untold = (hue: string, th: Theme, style: CellStyle) =>
    ROWS.flatMap((states) => states.flatMap((a, i) => states.slice(i + 1).filter((b) => !toldApart(a, b, hue, th, style)).map((b) => `${a} / ${b}`)));

  /**
   * Where the canvas is kept although TR-123's rule asks for more: the outlined style draws a day to do, and an
   * available one, as the hue's line at 45 %, which on the dark ground is neither a line that is seen (3:1) nor a
   * hairline (under 1.5:1). So next to an off day's hairline it is told apart by less than the rule asks, and next to
   * a missed day's line, as strong or stronger, by its colour and by the side of today it is on. The light theme,
   * which the canvas does not draw, takes the hue at 75 %: an off day is told apart there, a missed one still is not.
   */
  const CANVAS_KEPT: Record<CellStyle, Record<Theme['name'], string[]>> = {
    filled: { dark: [], light: [] },
    dots: { dark: [], light: [] },
    outlined: { dark: ['future / missed', 'future / none', 'flex / none', 'flex-future / none'], light: ['future / missed'] },
  };

  for (const style of CELL_STYLES) {
    it(`tells every two states of a row apart by a shape or by a contrast that can be seen, but for the pairs the canvas keeps (${style})`, () => {
      for (const [th, name, hue] of GROUNDS) expect(untold(hue, th, style), `${th.name} ${name}`).toEqual(CANVAS_KEPT[style][th.name]);
    });
  }
  it('keeps the rule whole in the filled and the dots styles, and lists every pair the outlined one falls short on', () => {
    expect([CANVAS_KEPT.filled, CANVAS_KEPT.dots]).toEqual([{ dark: [], light: [] }, { dark: [], light: [] }]);
    // Each one is a day to do, or available, against another empty outline: no other pair of the style is listed.
    for (const pair of Object.values(CANVAS_KEPT.outlined).flat()) expect(pair).toMatch(/^(future|flex|flex-future) \/ (missed|none)$/);
  });
  it("in the outlined style, still reads a day to do well apart from an off day's hairline on the dark ground, and at 3:1 on the light one", () => {
    for (const [th, name, hue] of GROUNDS) {
      const [due, off] = (['future', 'none'] as const).map((state) => onGround(cellLook(state, hue, th, 'outlined').line, th));
      expect(off, `${th.name} ${name}`).toBeLessThan(1.5);
      // The canvas's 45 % on the dark ground: 2.2 to 2.7:1, a line 1.6 times as strong as the hairline or more.
      expect(due, `${th.name} ${name}`).toBeGreaterThanOrEqual(th.name === 'dark' ? 2.2 : 3);
      expect(contrast(settled(cellLook('future', hue, th, 'outlined').line, th), settled(cellLook('none', hue, th, 'outlined').line, th)), `${th.name} ${name}`).toBeGreaterThanOrEqual(1.6);
      expect(cellLook('flex', hue, th, 'outlined')).toEqual(cellLook('future', hue, th, 'outlined'));
    }
  });
  it('in the outlined style, draws a missed day in its neutral line at 3:1 and a day to do in its hue, so the two differ by colour', () => {
    for (const [th, name, hue] of GROUNDS) {
      const [due, missed] = (['future', 'missed'] as const).map((state) => cellLook(state, hue, th, 'outlined').line);
      expect(missed, `${th.name} ${name}`).toBe(th.missedLine);
      expect(onGround(missed, th), `${th.name} ${name}`).toBeGreaterThanOrEqual(3);
      expect(due, `${th.name} ${name}`).toBe(rgba(hue, th.name === 'dark' ? 0.45 : 0.75));
    }
  });
  it('in the outlined style, draws the lines that say a day was logged at 3:1 on the ground: done, the minimum, and a skipped day\'s dash', () => {
    for (const [th, name, hue] of GROUNDS) {
      for (const state of ['done', 'min'] as const) expect(onGround(cellLook(state, hue, th, 'outlined').line, th), `${th.name} ${name} ${state}`).toBeGreaterThanOrEqual(3);
      // A skipped day has no grey under its dash here: the dash lies on the ground.
      expect(onGround(cellLook('skip', hue, th, 'outlined').dash ?? th.bg, th), `${th.name} ${name}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('reads a letter drawn in a day at 4.5:1 on what it lies on, in the outlined style too', () => {
    for (const [th, name, hue] of GROUNDS) {
      for (const state of ['done', 'min', 'pending', 'future', 'flex', 'flex-future'] as const) {
        const look = cellLook(state, hue, th, 'outlined');
        expect(contrast(look.ink, settled(look.fill, th)), `${th.name} ${name} ${state}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('rings a focused day at 3:1 on what the ring lies on in every style: on the outlined done day, in the text colour', () => {
    for (const [th, name, hue] of GROUNDS) {
      for (const style of CELL_STYLES) {
        for (const state of STATES) {
          const ring = cellFocusRing(th, state === 'done', style).outlineColor;
          expect(contrast(ring, settled(cellLook(state, hue, th, style).fill, th)), `${style} ${th.name} ${name} ${state}`).toBeGreaterThanOrEqual(3);
        }
      }
      // The accent read at 2.4 to 3.2:1 on the hue at 38 %, and the ink of a solid hue at 2:1.
      expect(cellFocusRing(th, true, 'outlined').outlineColor).toBe(th.text);
      expect(cellFocusRing(th, true, 'dots')).toEqual(cellFocusRing(th, true, 'filled'));
      expect(cellFocusRing(th, false, 'outlined')).toEqual(focusRing(th, true));
    }
  });
  it('rides on the theme: a theme with a style draws it, and the default theme is the very theme it was', () => {
    for (const th of [dark, light]) {
      expect(withAppearance(th, { cellStyle: 'filled' })).toBe(th); // nothing chosen: not even a new object
      for (const style of ['outlined', 'dots'] as const) {
        const styled = withAppearance(th, { cellStyle: style });
        expect(styled).toEqual({ ...th, cellStyle: style }); // every colour as it was
        expect(th.cellStyle).toBe('filled'); // and the theme it came from untouched
        for (const state of STATES) expect(cellLook(state, th.hues.sky, styled), `${style} ${state}`).toEqual(cellLook(state, th.hues.sky, th, style));
        expect(cellFocusRing(styled, true)).toEqual(cellFocusRing(th, true, style));
      }
    }
  });
});

describe('one colour for every activity: the canvas\'s "mono" (TR-98)', () => {
  /** What an activity may hold as its colour: the four of the palette, the three stored before it, and anything else. */
  const STORED = [...ACTIVITY_COLOR_KEYS, 'coral', 'mint', 'rose', 'neon', ''];

  it('draws each activity in its own colour until someone chooses otherwise, as before', () => {
    for (const th of [dark, light]) {
      expect(th.mono).toBe(false);
      for (const key of ACTIVITY_COLOR_KEYS) expect(activityColor(key, th), key).toBe(th.hues[key]);
      expect(['coral', 'mint', 'rose', 'neon'].map((key) => activityColor(key, th))).toEqual([th.hues.amber, th.hues.teal, th.hues.accent, th.hues.accent]);
    }
  });
  it("draws every activity in the theme's accent hue, the canvas's #968ae0 on the dark ground, whatever colour it keeps", () => {
    for (const th of [dark, light]) {
      const mono = withAppearance(th, { accentMode: 'mono' });
      for (const key of STORED) expect(activityColor(key, mono), `${th.name} ${key}`).toBe(th.hues.accent);
    }
    expect(activityColor('amber', withAppearance(dark, { accentMode: 'mono' }))).toBe('#968ae0');
  });
  it('keeps the four hues on the theme, which the editor still offers, and every other colour of it', () => {
    for (const th of [dark, light]) {
      const mono = withAppearance(th, { accentMode: 'mono' });
      expect(mono).toEqual({ ...th, mono: true });
      expect(mono.hues).toBe(th.hues);
      expect(th.mono).toBe(false); // the theme it came from, untouched
    }
  });
  it('is one of the four hues, so every contrast rule on a hue holds for it: 4.5:1 on the ground and a card, and the ink on it', () => {
    for (const th of [dark, light]) {
      const hue = activityColor('sky', withAppearance(th, { accentMode: 'mono' }));
      expect(Object.values(th.hues)).toContain(hue);
      for (const ground of [th.bg, th.surface]) expect(contrast(hue, ground), th.name).toBeGreaterThanOrEqual(4.5); // a row's number, a tag
      expect(contrast(th.onAccent, hue), th.name).toBeGreaterThanOrEqual(4.5); // a done check, a done day
      // A Today row logged or pointed out: the text on the hue at 6 % and at 12 % over the ground.
      for (const tint of [0.06, 0.12]) expect(contrast(th.text, mix(th.bg, hue, tint)), th.name).toBeGreaterThanOrEqual(4.5);
      expect(contrast(th.onHalf, mix(th.bg, hue, 0.06)), th.name).toBeGreaterThanOrEqual(3); // a minimum day's check
    }
  });
  it('goes with the cell style on the theme, each chosen on its own, and the defaults are the very theme', () => {
    for (const th of [dark, light]) {
      expect(withAppearance(th, { cellStyle: 'filled', accentMode: 'activity' })).toBe(th);
      expect(withAppearance(th, {})).toBe(th);
      expect(withAppearance(th, { cellStyle: 'dots', accentMode: 'mono' })).toEqual({ ...th, cellStyle: 'dots', mono: true });
      expect(withAppearance(th, { cellStyle: 'outlined' })).toEqual({ ...th, cellStyle: 'outlined' });
      // Choosing one back leaves the other as it is.
      const both = withAppearance(th, { cellStyle: 'dots', accentMode: 'mono' });
      expect(withAppearance(both, { accentMode: 'activity' })).toEqual({ ...th, cellStyle: 'dots' });
      expect(withAppearance(both, { cellStyle: 'filled' })).toEqual({ ...th, mono: true });
    }
  });
});
