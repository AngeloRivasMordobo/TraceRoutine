/**
 * Month's "Mood and sleep" row (TR-95), under the activities when Settings' switch is on: one day per column, as the
 * rows above it, a day with a mood or hours of sleep filled in the sub-line grey, any other a faint hairline. It is no
 * activity: it has no frequency and no number, and its header takes no tap. A tap on today or a day before it opens
 * that day's sheet, to set or clear its mood and its sleep; a day to come says so in the toast and stays as it is, as
 * a day Month can't edit does (TR-120). The canvas draws no such row, so it is drawn with the grid's own `Cell`.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type Insets } from 'react-native';
import { weekday, type DateKey } from '../../engine';
import { formatNumber, formatShortDate, t, weekdayNames } from '../../i18n';
import { useAppStore } from '../../store/appStore';
import { monthNotes, type NoteDay } from '../../wellness/dailyNotes';
import { Cell } from '../Cell';
import { Button } from '../components';
import { Sheet } from '../controls';
import { UIIcon } from '../icons';
import { useTheme } from '../theme';
import { showToast } from '../toast';
import { font, space } from '../tokens';
import { WellnessPicker } from './WellnessPicker';

/** What a day holds, in words: "Mood: good, Sleep: 7.5 hours", or "nothing logged". */
function dayValue(d: Pick<NoteDay, 'mood' | 'sleepHours'>): string {
  const parts = [
    d.mood === null ? null : t('wellness.moodOption', { mood: t(`wellness.moods.${d.mood}`) }),
    d.sleepHours === null ? null : t('wellness.sleepOption', { hours: formatNumber(d.sleepHours) }),
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : t('wellness.dayEmpty');
}

/** `size`, `gapAfter` and `hitSlop` are the grid's own, so each day sits under the same day of the rows above. */
export function WellnessMonthRow({ y, m, size, gapAfter, hitSlop }: { y: number; m: number; size: number; gapAfter: (i: number) => number; hitSlop: (i: number) => Insets }) {
  const th = useTheme();
  const today = useAppStore((s) => s.today);
  const notes = useAppStore((s) => s.dailyNotes);
  useAppStore((s) => s.lang); // re-render on language change
  const days = useMemo(() => monthNotes(notes, y, m, today), [notes, y, m, today]);
  const [open, setOpen] = useState<DateKey | null>(null);
  const tip = (d: NoteDay) => t('wellness.tipFuture', { date: t('dates.weekdayDay', { weekday: weekdayNames()[weekday(d.date)], day: d.day }) });
  return (
    <View>
      <View style={styles.head}>
        <UIIcon name="mood" color={th.subtle} size={14} />
        <Text style={[styles.name, { color: th.text }]} numberOfLines={1}>{t('wellness.title')}</Text>
      </View>
      <View style={styles.cells}>
        {days.map((d, i) => (
          <View key={d.date} style={{ marginRight: gapAfter(i) }}>
            <Cell
              testID={`wellness-${d.date}`}
              state={d.marked ? 'done' : 'none'}
              color={th.subtle}
              size={size}
              isToday={d.isToday}
              hitSlop={hitSlop(i)}
              accessibilityLabel={t('wellness.dayLabel', { date: formatShortDate(d.date), value: dayValue(d) })}
              onPress={d.editable ? () => setOpen(d.date) : () => showToast(tip(d))}
            />
          </View>
        ))}
      </View>
      {open && <WellnessSheet date={open} onClose={() => setOpen(null)} />}
    </View>
  );
}

/**
 * A day's mood and sleep, from Month (TR-95): the same faces and hours Today draws, for that day. Each tap is saved as
 * it is made, so Done only closes the sheet.
 */
export function WellnessSheet({ date, onClose }: { date: DateKey; onClose: () => void }) {
  const th = useTheme();
  return (
    <Sheet visible onClose={onClose} title={t('wellness.dayTitle', { date: formatShortDate(date) })}>
      <WellnessPicker date={date} ground={th.surface} />
      <Button testID="wellness-done" label={t('today.confirm')} onPress={onClose} style={{ marginTop: space[6] }} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // The grid's own row header and cells (MonthGrid.tsx), without the frequency and the number.
  head: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginBottom: space[2] },
  name: { flex: 1, fontFamily: font.medium, fontSize: font.size.label },
  cells: { flexDirection: 'row' },
});
