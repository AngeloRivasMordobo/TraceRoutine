/**
 * A weekday of a weekly activity, as the editor's form draws it and the conversational editor's frequency picker too
 * (TR-98): by its letter, while a screen reader hears the day in full (TR-75). Pressed, the tint mixes into its ground:
 * its surface, or the accent of a chosen day, whose line stays the accent (TR-150).
 */
import { Pressable, StyleSheet, Text } from 'react-native';
import { usePressState } from '../states';
import { useTheme } from '../theme';
import { focusRing, font, radius, stateFill } from '../tokens';

/** The week as the editor lays it out: Monday first. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function WeekdayButton({ name, letter, on, onPress }: { name: string; letter: string; on: boolean; onPress: () => void }) {
  const th = useTheme();
  const ui = usePressState();
  const ground = on ? th.accent : th.surface;
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={name} accessibilityState={{ checked: on }} onPress={onPress} hitSlop={2} {...ui.handlers}
      style={[styles.dow, { backgroundColor: stateFill(th, 'secondary', ui, { ground }) ?? ground, borderColor: on ? th.accent : th.line }, ui.focused && focusRing(th)]}>
      <Text style={{ fontFamily: font.medium, color: on ? th.onAccent : th.subtle }}>{letter}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 40 across, 5.6 apart: their taps reach 2 further, over 44, and never over the next day (TR-75).
  dow: { width: 40, height: 40, borderRadius: radius.md, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
