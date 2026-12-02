/**
 * Stats' "Mood and sleep" card (TR-95), last on the screen and only with Settings' switch on: what was completed on
 * the days of 7 hours of sleep or more and on the days of less, and on the days of a good mood and of a low one, as
 * src/stats/wellness.ts counts them. Each line shows once it has its days (21 with a value, 7 in each group); with
 * neither, there is no card. It says what happened and nothing about why. The canvas draws no such card: it takes the
 * trend card's frame and title.
 */
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Activity } from '../../engine';
import { t } from '../../i18n';
import { moodComparison, SLEEP_ENOUGH, sleepComparison, WELLNESS_WINDOW } from '../../stats/wellness';
import { useAppStore, useLogLookup } from '../../store/appStore';
import { useTheme } from '../theme';
import { font, radius, space } from '../tokens';

/** `activities` are the ones Stats counts; the card leaves the archived ones out, as every total does. */
export function WellnessCard({ activities }: { activities: readonly Activity[] }) {
  const th = useTheme();
  const today = useAppStore((s) => s.today);
  const notes = useAppStore((s) => s.dailyNotes);
  useAppStore((s) => s.lang); // re-render on language change
  const L = useLogLookup();
  const days = useMemo(() => Object.values(notes), [notes]);
  const sleep = useMemo(() => sleepComparison(activities, days, today, L), [activities, days, today, L]);
  const mood = useMemo(() => moodComparison(activities, days, today, L), [activities, days, today, L]);
  if (!sleep && !mood) return null;
  const sleepNumbers = sleep && { hours: SLEEP_ENOUGH, high: sleep.higher.pct, low: sleep.lower.pct };
  return (
    <View style={[styles.card, { borderColor: th.line }]}>
      <Text style={[styles.title, { color: th.textSoft }]}>{t('wellness.title')}</Text>
      {/* "7 h" on screen; a screen reader hears the hours in full. */}
      {sleepNumbers && <Text style={[styles.line, { color: th.text }]} accessibilityLabel={t('wellness.statsSleepLabel', sleepNumbers)}>{t('wellness.statsSleep', sleepNumbers)}</Text>}
      {mood && <Text style={[styles.line, { color: th.text }]}>{t('wellness.statsMood', { high: mood.higher.pct, low: mood.lower.pct })}</Text>}
      <Text style={[styles.foot, { color: th.faint }]}>{t('wellness.statsFoot', { days: WELLNESS_WINDOW })}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // The trend card's frame and title (app/(tabs)/stats.tsx).
  card: { borderWidth: 1, borderRadius: radius.md, padding: space[5], marginTop: space[5], gap: space[3] },
  title: { fontFamily: font.medium, fontSize: font.size.body, marginBottom: space[1] },
  line: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19 },
  foot: { fontFamily: font.family, fontSize: font.size.meta, lineHeight: 15 },
});
