/**
 * Month grid (TR-48 … TR-54) in the design canvas's orientation: one row per
 * activity, one column per day. Each row carries the activity's icon, name,
 * frequency and month percentage; a day strip labels day 1, every fifth day and
 * today; the week break is the wider gap after each Sunday. Tapping a cell cycles
 * the log state, long-press opens the full edit sheet. A tap on the row header opens the
 * editor and a long-press its quick menu (Edit, Pause or Resume, Archive, View stats).
 * A day that can't be edited (to come, or off the schedule) says what it is in the toast.
 * With Settings' "Mood and sleep" on, one more row follows the activities (WellnessMonthRow, TR-95).
 * With no activity, Month shows `EmptyMonthGrid` instead: the grid it will fill, dimmed.
 */
import { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeOut, LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated';
import { track } from '../../analytics';
import { weekday, type Activity, type CellState, type DateKey, type LogLookup } from '../../engine';
import { formatShortDate, freqLabel, t, weekdayNames } from '../../i18n';
import { appStore, useAppStore, useLogLookup } from '../../store/appStore';
import { useShownActivities } from '../AreaFilter';
import { Cell } from '../Cell';
import { haptic } from '../haptics';
import { healthOrigin } from '../health/healthText';
import { ActivityIcon, UIIcon } from '../icons';
import { LogSheet } from '../LogSheet';
import { usePressState } from '../states';
import { useTheme } from '../theme';
import { showToast } from '../toast';
import { activityColor, focusRing, font, radius, space, stateFill, TEXT_SCALE } from '../tokens';
import { WellnessMonthRow } from '../wellness/WellnessMonthRow';
import { buildMonthGrid, cellTipKey, type GridCell, type GridDay } from './gridModel';
import { MonthRowMenu, useRowActions } from './MonthRowMenu';

/** Cell metrics from the canvas: a 9.5 px cell, 1.5 px apart, 3.5 px after Sunday. */
const GAP = 1.5;
const WEEK_GAP = 3.5;
const CELL = 9.5;
const H_PAD = space[6];
/** How far past a cell a tap still lands on it, where no other day is in the way. */
const SLOP = 6;

/** The words a tap on a day Month can't edit shows: "Due Friday 28 · Legs", "Off day on Saturday 1" (TR-120). */
const tipText = (c: GridCell) => t(cellTipKey(c), { date: t('dates.weekdayDay', { weekday: weekdayNames()[weekday(c.date)], day: c.day }), step: c.step });

/** The month's days across the width the phone actually has, keeping the design's gaps: the cell size and the gap after each day. */
function useCellMetrics(days: GridDay[]) {
  const { width } = useWindowDimensions();
  const n = days.length;
  const weekBreaks = days.filter((d, i) => d.isWeekEnd && i < n - 1).length;
  const gaps = (n - 1) * GAP + weekBreaks * (WEEK_GAP - GAP);
  const size = Math.min(CELL, Math.max(6, (width - H_PAD * 2 - gaps) / n));
  const gapAfter = (i: number) => (i === n - 1 ? 0 : days[i].isWeekEnd ? WEEK_GAP : GAP);
  return { n, size, gapAfter };
}

export function MonthGrid({ y, m }: { y: number; m: number }) {
  const th = useTheme();
  const act = useRowActions(y, m);
  const today = useAppStore((s) => s.today);
  const activities = useShownActivities(); // one area of life, or all of them (TR-169)
  const wellness = useAppStore((s) => s.wellness);
  const logs = useAppStore((s) => s.logs);
  useAppStore((s) => s.lang); // re-render on language change
  const L = useLogLookup();
  const grid = useMemo(() => buildMonthGrid(activities, y, m, today, L), [activities, y, m, today, L]);
  const [sheet, setSheet] = useState<{ activity: Activity; date: DateKey } | null>(null);
  const [menu, setMenu] = useState<Activity | null>(null);

  const onCell = useCallback((a: Activity, date: DateKey) => {
    // The store's cycle keeps a logged value through done and the minimum (TR-44).
    const next = appStore.cycleLog(a.id, date);
    haptic.tick(); // a light tick on every step of the cycle (TR-51)
    if (date !== today) track('edit_past', { state: next ?? 'empty' });
  }, [today]);

  const { n, size, gapAfter } = useCellMetrics(grid.days);
  // A cell takes taps over itself and the gap after it, so no two days share a point (TR-51, TR-155). With a slop of
  // 6 on every side, cells 1.5 apart overlapped and the next day won: a tap on the right half of a cell changed the
  // day after it. The two ends of a row keep their 6, with no day beside them.
  const hitSlop = (i: number) => ({ top: SLOP, bottom: SLOP, left: i === 0 ? SLOP : 0, right: i === n - 1 ? SLOP : gapAfter(i) });

  // The cell draws a day logged from the phone's health store as any other; its label and its sheet say so (TR-101).
  const fromHealth = (id: string, date: DateKey) => {
    const origin = healthOrigin(logs[`${id}|${date}`], Platform.OS);
    return origin ? ` · ${origin}` : '';
  };

  // A pause is named only in a month that has one (TR-167).
  const paused = useMemo(() => grid.rows.some((r) => r.cells.some((c) => c.state === 'paused')), [grid]);
  const legendStates: CellState[] = ['done', 'min', 'skip', 'pending', 'missed', 'none', ...(paused ? (['paused'] as const) : [])];

  return (
    <>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.dayStrip}>
          {grid.days.map((d, i) => (
            <View key={d.day} style={{ width: size, marginRight: gapAfter(i) }}>
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={TEXT_SCALE.cell}
                style={[styles.dayLabel, { color: d.isToday ? th.accentText : th.subtle, fontSize: Math.min(8.5, size * 0.8) }]}>
                {d.label}
              </Text>
            </View>
          ))}
        </View>

        {/* An archived row fades out and the rows under it move up (TR-54); Reduce Motion skips both. A month left
            for another, or the last row archived, goes at once. */}
        <LayoutAnimationConfig skipExiting>
          <View style={{ gap: space[5] }}>
            {grid.rows.map(({ activity, consistency, cells }) => {
              const hue = activityColor(activity.color, th);
              return (
                <Animated.View key={activity.id} layout={LinearTransition.duration(200)} exiting={FadeOut.duration(150)}>
                  <RowHead activity={activity} pct={consistency.pct} hue={hue} act={act} onMenu={() => setMenu(activity)} />
                  <View style={styles.cells}>
                    {cells.map((c, i) => (
                      <View key={c.date} style={{ marginRight: gapAfter(i) }}>
                        <Cell
                          testID={`cell-${activity.id}-${c.date}`}
                          state={c.state}
                          color={hue}
                          size={size}
                          isToday={c.isToday}
                          hitSlop={hitSlop(i)}
                          accessibilityLabel={`${t('month.cellLabel', { name: activity.name, date: formatShortDate(c.date), state: t(`states.${c.state}`) })}${c.step ? ` · ${c.step}` : ''}${fromHealth(activity.id, c.date)}`}
                          // A day that can't be edited (to come, or off the schedule) says what it is, and stays as it is.
                          onPress={c.editable ? () => onCell(activity, c.date) : () => showToast(tipText(c))}
                          onLongPress={c.editable ? () => setSheet({ activity, date: c.date }) : undefined}
                        />
                      </View>
                    ))}
                  </View>
                </Animated.View>
              );
            })}
            {/* "Mood and sleep", with Settings' switch on (TR-95): one more row, last, which moves up with the others. */}
            {wellness && (
              <Animated.View key="wellness" layout={LinearTransition.duration(200)}>
                <WellnessMonthRow y={y} m={m} size={size} gapAfter={gapAfter} hitSlop={hitSlop} />
              </Animated.View>
            )}
          </View>
        </LayoutAnimationConfig>

        <View style={styles.legend}>
          {legendStates.map((s) => (
            <View key={s} style={styles.legendItem}>
              <Cell state={s} color={th.meter} size={10} />
              <Text style={[styles.legendText, { color: th.muted }]}>{t(`states.${s}`)}</Text>
            </View>
          ))}
        </View>
        <View style={styles.help}>
          <UIIcon name="tap" color={th.faint} size={13} />
          <Text style={[styles.helpText, { color: th.faint }]}>{t('month.tapHelp')}</Text>
        </View>
      </ScrollView>
      {sheet && <LogSheet activity={sheet.activity} date={sheet.date} mode="full" visible onClose={() => setSheet(null)} />}
      {menu && <MonthRowMenu activity={menu} y={y} m={m} onClose={() => setMenu(null)} />}
    </>
  );
}

/**
 * A row's header: the activity, its frequency and its month's number. A tap opens the editor, a long-press its quick
 * menu. Pressed or hovered it takes a secondary control's tint, which the canvas leaves out; keyboard focus rings it
 * inside, where the cells under it cannot cover the ring (TR-150).
 */
function RowHead({ activity, pct, hue, act, onMenu }: { activity: Activity; pct: number | null; hue: string; act: ReturnType<typeof useRowActions>; onMenu: () => void }) {
  const th = useTheme();
  const ui = usePressState();
  return (
    <Pressable
      accessibilityRole="button"
      // What the header shows: the name, the frequency and the month's number when there is one (TR-75).
      accessibilityLabel={[activity.name, freqLabel(activity.freq), pct === null ? null : `${pct}%`].filter(Boolean).join(', ')}
      accessibilityActions={[{ name: 'pause', label: t(act.paused(activity) ? 'pauses.resume' : 'pauses.pause') }, { name: 'archive', label: t('editor.archive') }, { name: 'stats', label: t('month.viewStats') }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'pause') act.pause(activity);
        if (e.nativeEvent.actionName === 'archive') act.archive(activity);
        if (e.nativeEvent.actionName === 'stats') act.stats(activity);
      }}
      onPress={() => act.edit(activity)}
      onLongPress={onMenu}
      delayLongPress={400}
      hitSlop={6}
      {...ui.handlers}
      style={[styles.rowHead, { backgroundColor: stateFill(th, 'secondary', ui) }, ui.focused && focusRing(th, true)]}>
      <ActivityIcon name={activity.icon} color={hue} size={14} />
      <Text style={[styles.rowName, { color: th.text }]} numberOfLines={1}>{activity.name}</Text>
      <Text style={[styles.rowFreq, { color: th.subtle }]} numberOfLines={1}>{freqLabel(activity.freq)}</Text>
      <Text style={[styles.rowPct, { color: hue }]}>{pct === null ? '–' : `${pct}%`}</Text>
    </Pressable>
  );
}

/** The rows of the dimmed grid: the canvas's first three activity hues, in the theme's own versions, or all in one colour when Settings says so (TR-98). */
const GHOST_HUES = ['sky', 'amber', 'teal'] as const;
const NO_LOGS: LogLookup = () => null;

/**
 * Month with no activity (TR-73): the grid it will fill, behind the invitation to create the first activity. Three
 * rows of the month's days, as the grid draws a done day in each hue, at 35 %. Decoration only: it takes no tap, and
 * a screen reader skips it.
 */
export function EmptyMonthGrid({ y, m }: { y: number; m: number }) {
  const th = useTheme();
  const today = useAppStore((s) => s.today);
  const days = useMemo(() => buildMonthGrid([], y, m, today, NO_LOGS).days, [y, m, today]);
  const { size, gapAfter } = useCellMetrics(days);
  return (
    <View style={styles.ghost} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {GHOST_HUES.map((hue) => (
        <View key={hue} style={styles.cells}>
          {days.map((d, i) => (
            <View key={d.day} style={{ marginRight: gapAfter(i) }}>
              <Cell state="done" color={activityColor(hue, th)} size={size} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: H_PAD, paddingBottom: space[12] },
  ghost: { paddingHorizontal: H_PAD, gap: space[3], opacity: 0.35 },
  dayStrip: { flexDirection: 'row', marginBottom: space[1] },
  dayLabel: { fontFamily: font.family, textAlign: 'center' },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginBottom: space[2], borderRadius: radius.sm },
  // The name and the frequency share the room the row has left, the frequency flush right: each is then wider than its
  // words. A frequency sized to its own words was cut with "…" on iOS with room to spare ("Every 3 days since last
  // ti…", TR-80's stills, 2026-12-02), and a name with no width of its own gave all of its room to a long frequency.
  rowName: { flexGrow: 1, flexShrink: 1, fontFamily: font.medium, fontSize: font.size.label },
  rowFreq: { flexGrow: 1, flexShrink: 1, textAlign: 'right', fontFamily: font.family, fontSize: font.size.meta, marginRight: space[2] },
  rowPct: { fontFamily: font.mono, fontWeight: '500', fontSize: font.size.meta },
  cells: { flexDirection: 'row' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space[4], marginTop: space[6] },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  legendText: { fontFamily: font.family, fontSize: 10 },
  help: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2], marginTop: space[4] },
  helpText: { flex: 1, fontFamily: font.family, fontSize: font.size.xs, lineHeight: 17 },
});
