/**
 * One grid cell (TR-49), in the cell style Settings → Appearance chose (TR-98), which the theme carries. What each
 * state draws is `cellLook` (tokens.ts). In style A "relleno suave", the design canvas's default: done is a solid fill
 * of the activity hue, the minimum is the bottom half filled over a soft tint, skipped is neutral grey with a dash
 * across it, a paused day the two bars of a pause (TR-167), a scheduled day with no record is the hue at 14% (8% when the frequency is flexible), a missed day is an
 * outline, and a day that is not scheduled is a faint hairline. Style C draws the same in circles; style B draws every
 * day as an outline, a done day filled in and the minimum dashed. Today carries an accent ring. Shapes and contrasts
 * differ per state so the grid reads without color (TR-123).
 */
import { Pressable, StyleSheet, Text, View, type Insets } from 'react-native';
import type { CellState } from '../engine';
import { useReduceMotion } from './motion';
import { usePressState } from './states';
import { useTheme } from './theme';
import { cellFocusRing, cellLook, font, PRESS_SCALE, pressScale, radius, stateFill, TEXT_SCALE } from './tokens';

interface Props {
  state: CellState;
  color: string;
  letter?: string;
  size?: number;
  /** Draws the accent ring the design puts on today's column. */
  isToday?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  /** How far past the cell a tap still lands on it: 6 on each side, unless the cells beside it need their own (TR-51). */
  hitSlop?: number | Insets;
  /** How the end-to-end flows find the day (TR-76): it changes nothing on screen. */
  testID?: string;
}

export function Cell({ state, color, letter = '', size = 26, isToday, disabled, accessibilityLabel, onPress, onLongPress, hitSlop = 6, testID }: Props) {
  const th = useTheme();
  const reduceMotion = useReduceMotion();
  const ui = usePressState();
  const look = cellLook(state, color, th);
  // A rounded square, or the dots style's circle.
  const r = look.round ? size / 2 : Math.max(2, Math.round(size * 0.3));
  const box = { width: size, height: size, borderRadius: r, borderWidth: look.lineWidth, borderColor: look.line, backgroundColor: look.fill };
  // A pressed day shrinks (pressScale), which Reduce Motion turns off: under it a press showed nothing. Under Reduce Motion
  // a pressed day takes a secondary control's pressed tint instead, on a layer over its fill and under its marks, on every
  // kind of day; without Reduce Motion nothing changes (TR-150, TR-75).
  const pressedTint = reduceMotion && !disabled && (onPress || onLongPress) ? stateFill(th, 'secondary', { pressed: ui.pressed }) : undefined;
  const content = (
    <View style={[box, styles.center, look.dashed && styles.dashed, isToday && { outlineWidth: 1.5, outlineColor: th.kicker, outlineStyle: 'solid' }]}>
      {!!pressedTint && <View style={[StyleSheet.absoluteFill, { backgroundColor: pressedTint }]} />}
      {look.half && <View style={[styles.half, { backgroundColor: color, borderBottomLeftRadius: r - 1, borderBottomRightRadius: r - 1 }]} />}
      {/* A skipped day's dash: half the cell's width, centred across its middle (TR-123). */}
      {!!look.dash && <View style={[styles.dash, { width: size / 2, backgroundColor: look.dash }]} />}
      {/* A paused day's two bars, half the cell's height, a fifth of it apart (TR-167). */}
      {!!look.bars && (
        <View style={[styles.bars, { height: size / 2, gap: size / 5 }]}>
          <View style={[styles.bar, { backgroundColor: look.bars }]} />
          <View style={[styles.bar, { backgroundColor: look.bars }]} />
        </View>
      )}
      {!!letter && state !== 'none' && state !== 'paused' && (
        <Text maxFontSizeMultiplier={TEXT_SCALE.cell} style={[styles.letter, { color: look.ink, fontSize: Math.max(8, size * 0.38) }]}>{letter}</Text>
      )}
      {/* Keyboard focus (TR-150): the ring inside the cell, on a layer over the minimum's half, since the next
          day, a point and a half away, would cover a ring drawn outside it. On a done day's solid hue it takes
          the ink drawn on that hue, where the accent could not be seen (`cellFocusRing`, which knows the style). */}
      {ui.focused && <View style={[StyleSheet.absoluteFill, { borderRadius: r - 1 }, cellFocusRing(th, state === 'done')]} />}
    </View>
  );
  if (!onPress && !onLongPress) return content;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={hitSlop}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={400}
      {...ui.handlers}
      style={({ pressed }) => [pressScale(PRESS_SCALE.cell, pressed && !disabled, reduceMotion)]}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  /** The outlined style's minimum: its line dashed (TR-98). */
  dashed: { borderStyle: 'dashed' },
  /** The minimum is the bottom half of the cell, over the soft tint. */
  half: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%' },
  /** A skipped day's dash, 1 point thick with round ends; the cell centres it. */
  dash: { height: 1, borderRadius: 0.5 },
  /** A paused day's bars, as thick as the dash, with its round ends. */
  bars: { flexDirection: 'row' },
  bar: { width: 1, borderRadius: 0.5 },
  letter: { fontFamily: font.medium, includeFontPadding: false },
});

export const cellRadius = radius;
