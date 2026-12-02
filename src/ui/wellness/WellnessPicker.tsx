/**
 * A day's mood and hours of sleep, each logged with one tap (TR-95): five faces, and the hours from 4 to 10 in half
 * hours. A second tap on the chosen one clears it. Today draws it for today, under "Coming up", and Month's day sheet
 * for the day it opens. The design canvas draws neither, so it is built from what the app has: a face is the editor's
 * icon tile, with its chosen look, and the hours are chips, as the log sheet's reasons are. Each tap is saved at once,
 * with the light tick of a choice; nothing here is an activity's log, and nothing is sent to analytics.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import type { DateKey } from '../../engine';
import { formatNumber, t } from '../../i18n';
import { appStore, useAppStore, useDailyNote } from '../../store/appStore';
import { MOODS, SLEEP_OPTIONS, tapped, type Mood, type NoteChange } from '../../wellness/dailyNotes';
import { Chip, Help } from '../controls';
import { haptic } from '../haptics';
import { UIIcon } from '../icons';
import { usePressState } from '../states';
import { useTheme } from '../theme';
import { focusRing, mix, radius, space, stateFill, TOUCH } from '../tokens';

/** How the end-to-end flows find an hour of sleep: "sleep-7", "sleep-7-5". */
const sleepId = (hours: number) => `sleep-${String(hours).replace('.', '-')}`;

/** `ground` is what the picker lies on (the screen's ground, a sheet's surface), which a chosen face tints. */
export function WellnessPicker({ date, ground }: { date: DateKey; ground: string }) {
  useAppStore((s) => s.lang); // re-render on language change
  const note = useDailyNote(date);
  const mood = note?.mood ?? null;
  const sleep = note?.sleepHours ?? null;
  const log = (change: NoteChange) => {
    void appStore.setDailyNote(date, change);
    haptic.tick();
  };
  return (
    <View style={styles.picker}>
      {/* The line over each row names what it is and, once logged, what was: "Mood · good", "Hours of sleep · 7.5". */}
      <View>
        <Help>{mood === null ? t('wellness.mood') : `${t('wellness.mood')} · ${t(`wellness.moods.${mood}`)}`}</Help>
        <View style={styles.row}>
          {MOODS.map((m) => <MoodFace key={m} mood={m} on={mood === m} ground={ground} onPress={() => log({ mood: tapped(mood, m) })} />)}
        </View>
      </View>
      <View>
        <Help>{sleep === null ? t('wellness.sleep') : `${t('wellness.sleep')} · ${formatNumber(sleep)}`}</Help>
        <View style={styles.row}>
          {SLEEP_OPTIONS.map((h) => (
            <Chip
              key={h}
              testID={sleepId(h)}
              label={formatNumber(h)}
              on={sleep === h}
              accessibilityLabel={t('wellness.sleepOption', { hours: formatNumber(h) })}
              accessibilityHint={sleep === h ? t('wellness.clearHint') : undefined}
              onPress={() => log({ sleepHours: tapped(sleep, h) })}
              style={styles.hour}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

/**
 * One of the five faces, a Phosphor glyph named for a screen reader ("Mood: good"). It is the editor's icon tile: 44
 * points, a hairline, and chosen the accent line over the accent at 12 % of `ground`, drawn opaque so a press can mix
 * its tint into it (TR-150).
 */
function MoodFace({ mood, on, ground, onPress }: { mood: Mood; on: boolean; ground: string; onPress: () => void }) {
  const th = useTheme();
  const ui = usePressState();
  const chosen = on ? mix(ground, th.accent, 0.12) : undefined;
  return (
    <Pressable
      testID={`mood-${mood}`}
      accessibilityRole="button"
      accessibilityLabel={t('wellness.moodOption', { mood: t(`wellness.moods.${mood}`) })}
      accessibilityHint={on ? t('wellness.clearHint') : undefined}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      {...ui.handlers}
      style={[styles.face, { borderColor: on ? th.accent : th.line, borderWidth: on ? 1.5 : 1, backgroundColor: stateFill(th, 'secondary', ui, { ground: chosen }) ?? chosen ?? 'transparent' }, ui.focused && focusRing(th)]}>
      <UIIcon name={`mood${mood}`} color={on ? th.accentText : th.icon} size={22} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The mood and the hours, set apart as a sheet sets its blocks apart.
  picker: { gap: space[3] },
  // Faces and chips 5.6 apart, as the editor's tiles and the log sheet's chips; the chips wrap onto a second line.
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[3] },
  face: { width: TOUCH, height: TOUCH, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  // "4" alone would be a chip 32 points wide: each hour is at least the touch target across, its number centred, so
  // the thirteen stand in even columns, seven to a line on most phones (TR-75).
  hour: { minWidth: TOUCH, alignItems: 'center' },
});
