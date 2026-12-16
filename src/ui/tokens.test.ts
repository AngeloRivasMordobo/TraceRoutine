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
import type { CellLook } from './tokens';

vi.mock('react-native', () => ({ Platform: { select: (o: Record<string, unknown>) => o.default } }));

const { accentRamp, activityColors, cellFocusRing, cellLook, DISABLED_OPACITY, dark, fieldFocus, fieldRest, focusRing, light, mix, neutral, PRESS_SCALE, pressScale, rgba, STATE_TINT, stateFill, stateInk, stateLine } = await import('./tokens');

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
    due: ['done', 'min', 'skip', 'pending', 'future', 'missed', 'none'],
    flexible: ['done', 'min', 'skip', 'flex', 'flex-future', 'none'],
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
    JSON.stringify({ fill: look.fill !== 'transparent', line: look.line !== 'transparent', half: look.half, dash: !!look.dash, ring: state === 'pending' });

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
      expect(cellLook('done', hue, th)).toEqual({ fill: hue, line: 'transparent', half: false, dash: null, ink: th.onAccent });
      expect(cellLook('min', hue, th)).toMatchObject({ fill: rgba(hue, 0.14), line: 'transparent', half: true, dash: null });
      for (const s of ['pending', 'future'] as const) expect(cellLook(s, hue, th), s).toMatchObject({ fill: rgba(hue, 0.14), line: 'transparent', half: false, dash: null });
      for (const s of ['flex', 'flex-future'] as const) expect(cellLook(s, hue, th), s).toMatchObject({ fill: rgba(hue, 0.08), line: 'transparent', half: false, dash: null });
      expect(cellLook('skip', hue, th)).toMatchObject({ fill: th.surface2, line: 'transparent', half: false });
    }
  });
});
