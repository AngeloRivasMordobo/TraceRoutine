import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Polyline } from 'react-native-svg';
import { parseKey, type Activity, type DateKey } from '@/src/engine';
import { formatMonthYear, formatNumber, formatShortDate, monthNames, t, tCount, weekdayNames } from '@/src/i18n';
import { bestMonth, monthStats, statsScope, tooEarly, TREND_BOX, trendPolylines, weekdayPattern, weeklyTrend, withHistoryEnd, type WeekPoint } from '@/src/stats/statsModel';
import { useAppStore, useLogLookup, usePro } from '@/src/store/appStore';
import { proAccess } from '@/src/store/entitlements';
import { proRoute } from '@/src/store/limits';
import { AdSlot } from '@/src/ui/AdSlot';
import { AreaFilter, useShownActivities } from '@/src/ui/AreaFilter';
import { Button, Card, Kicker, Ring, Tag, Title, ToastHost } from '@/src/ui/components';
import { ActivityIcon, UIIcon } from '@/src/ui/icons';
import { monthParam, shiftMonth } from '@/src/ui/month/gridModel';
import { usePressState } from '@/src/ui/states';
import { useTheme } from '@/src/ui/theme';
import { activityColor, focusRing, font, mix, radius, rgba, space, stateFill, track as trackEm } from '@/src/ui/tokens';
import { WellnessCard } from '@/src/ui/wellness/WellnessCard';

/** Stats (TR-55 … TR-57): consistency over scheduled days, patterns, 12-week trend. */
export default function StatsScreen() {
  const th = useTheme();
  const today = useAppStore((s) => s.today);
  // One area of life, or all of them (TR-169): every number below is of what Month shows.
  const activities = useShownActivities();
  const lang = useAppStore((s) => s.lang);
  const logs = useAppStore((s) => s.logs);
  const wellness = useAppStore((s) => s.wellness);
  const L = useLogLookup();
  // Month opens Stats on the month it shows (TR-118), or on one activity of it. The tab stays mounted once opened,
  // so a later request arrives as new params, `at` telling it apart from the one before; the screen takes it up as
  // it renders, the way React adjusts state to new props.
  const asked = useLocalSearchParams<{ y?: string; m?: string; activity?: string; at?: string }>();
  const request = [asked.at, asked.y, asked.m, asked.activity].join('|');
  const [{ y, m }, setYm] = useState(() => monthParam(asked.y, asked.m) ?? { y: parseKey(today).y, m: parseKey(today).m });
  const [picked, setSelected] = useState<string | null>(() => asked.activity ?? null);
  const selected = activities.some((a) => a.id === picked) ? picked : null; // not once another area is shown
  const [takenUp, setTakenUp] = useState(request);
  if (takenUp !== request) {
    setTakenUp(request);
    const month = monthParam(asked.y, asked.m);
    if (month) setYm(month);
    setSelected(asked.activity ?? null);
  }

  const logList = useMemo(() => Object.values(logs), [logs]);
  // An archived activity's history ends where it stopped, so the days after it are not misses (TR-115). It keeps its
  // own row, but no total counts it: the month's number is Month's (TR-53).
  const counted = useMemo(() => withHistoryEnd(activities, logList), [activities, logList]);
  const month = useMemo(() => monthStats(counted, y, m, today, L, logList), [counted, y, m, today, L, logList]);
  // Kept between renders, like the lookup, so the three below are worked out again only when something changed.
  const scope = useMemo(() => statsScope(counted, selected), [counted, selected]);
  const best = useMemo(() => bestMonth(scope, today, L), [scope, today, L]);
  const pattern = useMemo(() => weekdayPattern(scope, today, L), [scope, today, L]);
  const trend = useMemo(() => weeklyTrend(scope, today, L), [scope, today, L]);
  const days = weekdayNames(lang);
  const months = monthNames(lang);
  // No number before a week of logs, as the empty state promises (TR-117): one done day read as 100 %. The week runs
  // in calendar days from the first log, so an activity done on Monday, Wednesday and Friday waits a week, not three.
  const early = useMemo(() => tooEarly(activities, logList, today, L), [activities, logList, today, L]);
  const pct = early ? null : month.overall.pct;
  const hasData = !early && (month.rows.some((r) => r.consistency.expected > 0) || trend.enough);
  // Archived activities alone are no activity to log, as on Today and Month.
  const hasActive = activities.some((a) => !a.archived);
  // The advanced stats are Pro (TR-97): open with it; without it, locked on Android and not drawn at all on iOS.
  usePro();
  const advanced = proAccess(Platform.OS);

  const step = (delta: number, label: string, icon: 'back' | 'forward') => (
    <Button variant="icon" icon={icon} size={26} iconSize={13} label={label} onPress={() => setYm(shiftMonth(y, m, delta))} />
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Kicker>{t('stats.kicker')}</Kicker>
        <Title>{t('stats.title')}</Title>
        <AreaFilter />
        <View style={styles.monthNav}>
          {step(-1, t('month.prev'), 'back')}
          <Text style={[styles.monthNavLabel, { color: th.subtle }]}>{formatMonthYear(y, m)}</Text>
          {step(1, t('month.next'), 'forward')}
        </View>

        {/* The design's consistency donut, with the month it covers beside it. */}
        <View style={[styles.ringCard, { borderColor: th.line }]}>
          <Ring pct={pct}>
            {/* Without a number a screen reader hears "No data yet", not the "0%" it used to. */}
            <Text style={[styles.ringPct, { color: th.text }]} accessibilityLabel={pct === null ? t('stats.noData') : `${pct}%`}>
              {pct === null ? '–' : `${pct}%`}
            </Text>
          </Ring>
          <View style={{ flex: 1, gap: space[2] }}>
            <Text style={[styles.monthTitle, { color: th.text }]}>{t('stats.month', { month: months[m - 1] })}</Text>
            <Text style={[styles.help, { color: th.muted }]}>{t('stats.monthHelp')}</Text>
            {best && !early && <Tag label={t('stats.bestMonthValue', { month: months[best.m - 1] })} tone="accent" />}
          </View>
        </View>

        {!hasData ? (
          <Card style={{ marginTop: space[8] }}>
            {hasActive ? (
              <Text style={{ color: th.muted }}>{t('stats.tooEarly')}</Text>
            ) : (
              // Nothing to count yet: an invitation to create the first activity, as Month has (TR-55).
              <View style={styles.empty}>
                <Text style={[styles.emptyText, { color: th.text }]}>{t('today.emptyTitle')}</Text>
                <Link href="/editor" asChild><Button label={t('editor.newTitle')} /></Link>
              </View>
            )}
          </Card>
        ) : (
          <>
            <View style={styles.bars}>
              {month.rows.map(({ activity: a, consistency: c, done, average }) => {
                const on = selected === a.id;
                return <BarRow key={a.id} activity={a} pct={c.pct} done={done} average={average} on={on} onPress={() => setSelected(on ? null : a.id)} />;
              })}
            </View>

            {/* Best and worst weekday, side by side as the design pairs them. */}
            <View style={styles.dayCards}>
              <View style={[styles.dayCard, { borderColor: th.line }]}>
                <Text style={[styles.dayLabel, { color: th.subtle }]}>{t('stats.bestDay').toUpperCase()}</Text>
                <Text style={[styles.dayValue, { color: th.accentText }]}>
                  {pattern.enough && pattern.best !== null ? days[pattern.best] : '–'}
                </Text>
              </View>
              <View style={[styles.dayCard, { borderColor: th.line }]}>
                <Text style={[styles.dayLabel, { color: th.subtle }]}>{t('stats.worstDay').toUpperCase()}</Text>
                <Text style={[styles.dayValue, { color: th.text }]}>
                  {pattern.enough && pattern.worst !== null ? days[pattern.worst] : '–'}
                </Text>
              </View>
            </View>

            <View style={[styles.trendCard, { borderColor: th.line }]}>
              <Text style={[styles.trendTitle, { color: th.textSoft }]}>{t('stats.trend')}</Text>
              {trend.enough ? (
                <>
                  <View accessible accessibilityLabel={trendSummary(trend, lang)}>
                    <TrendLine points={trend.points} />
                  </View>
                  <View style={styles.axis}>
                    <Text style={[styles.axisText, { color: th.faint }]}>{t('stats.trendAgo')}</Text>
                    <Text style={[styles.axisText, { color: th.faint }]}>{t('stats.trendNow')}</Text>
                  </View>
                </>
              ) : (
                <Text style={{ color: th.muted }}>{t('stats.tooEarlyTrend')}</Text>
              )}
            </View>

            {advanced !== 'hidden' && <AdvancedEntry locked={advanced === 'locked'} />}
            {/* With Settings' "Mood and sleep" on, and enough days logged, what was completed on the days of more
                sleep and of less (TR-95). It reads every activity in the totals, whichever row is picked. */}
            {wellness && <WellnessCard activities={counted} />}
          </>
        )}
        {/* The banner (TR-165): at the end of the scroll, after everything Stats shows, with no space until an ad has
            loaded. */}
        {hasActive && <AdSlot placement="stats" />}
        <View style={{ height: space[12] }} />
      </ScrollView>
      <ToastHost />
    </SafeAreaView>
  );
}

/**
 * An activity's row of the month: its name, how many times and its number over a meter in its colour. A Minutes or An
 * amount activity adds the month's average after how many times ("· avg 12 pages", TR-44), written as the value sheet
 * writes a value. A tap shows the patterns and the trend of that activity alone. Pressed or hovered it takes a
 * secondary control's tint, which the canvas leaves out, mixed into the chosen row's own ground; keyboard focus rings it
 * inside, as the rows touch (TR-150).
 */
function BarRow({ activity: a, pct, done, average, on, onPress }: { activity: Activity; pct: number | null; done: number; average: number | null; on: boolean; onPress: () => void }) {
  const th = useTheme();
  const color = activityColor(a.color, th);
  const ui = usePressState();
  // The chosen row's ground: its hue at 8 % over the screen's ground, opaque so a press can mix its tint into it.
  const ground = on ? mix(th.bg, color, 0.08) : undefined;
  const name = `${a.name}${a.archived ? ` · ${t('stats.archived')}` : ''}`;
  const times = tCount(a.freq.type === 'perWeek' ? 'stats.sessions' : 'stats.times', done);
  const unit = a.record === 'minutes' ? t('today.minutesUnit') : a.unit;
  const value = average === null ? null : `${formatNumber(average)}${unit ? ` ${unit}` : ''}`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      // What the row shows, as Month names its rows, with the average in full words ("average 12 pages").
      accessibilityLabel={[name, times, value && t('stats.averageLabel', { value }), pct === null ? null : `${pct}%`].filter(Boolean).join(', ')}
      accessibilityState={{ selected: on }}
      {...ui.handlers}
      style={[styles.barRow, on && { borderColor: rgba(color, 0.4) }, { backgroundColor: stateFill(th, 'secondary', ui, { ground }) ?? ground }, ui.focused && focusRing(th, true)]}>
      <View style={styles.barTop}>
        <ActivityIcon name={a.icon} color={color} size={13} />
        <Text style={[styles.barName, { color: th.text }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.barDetail, { color: th.subtle }]}>{value === null ? times : `${times} · ${t('stats.average', { value })}`}</Text>
        <Text style={[styles.barPct, { color }]}>{pct === null ? '–' : `${pct}%`}</Text>
      </View>
      <View style={[styles.track, { backgroundColor: th.surface2 }]}>
        <View style={[styles.fill, { backgroundColor: color, width: `${pct ?? 0}%` }]} />
      </View>
    </Pressable>
  );
}

/**
 * The way into the advanced stats (TR-97), under the trend once Stats has numbers. With Pro it opens them. Without
 * it, where the app may talk about Pro (Android), it carries the "Pro" tag and leads to Settings, whose Pro card says
 * what Pro is; iOS v1 draws no entry at all (`proAccess`). The canvas draws no such row: it is one of Stats' cards,
 * with a Settings row's caret, and takes a secondary control's tint pressed or hovered (TR-150).
 */
function AdvancedEntry({ locked }: { locked: boolean }) {
  const th = useTheme();
  const router = useRouter();
  const ui = usePressState();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[t('advanced.title'), locked ? t('advanced.proTag') : null, t('advanced.entryHelp')].filter(Boolean).join(', ')}
      onPress={() => (locked ? router.navigate(proRoute(Platform.OS)) : router.push('/advanced-stats'))}
      {...ui.handlers}
      style={[styles.advanced, { borderColor: th.line, backgroundColor: stateFill(th, 'secondary', ui) }, ui.focused && focusRing(th)]}>
      <UIIcon name="stats" color={th.icon} size={16} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.advancedTitle, { color: th.text }]}>{t('advanced.title')}</Text>
        <Text style={[styles.advancedHelp, { color: th.subtle }]}>{t('advanced.entryHelp')}</Text>
      </View>
      {locked && <Tag label={t('advanced.proTag')} tone="accent" />}
      <UIIcon name="forward" color={th.faint} size={13} />
    </Pressable>
  );
}

/**
 * The design draws the 12-week trend as a line over a soft area of the same accent. The line takes the kicker's colour:
 * accent-400 on the dark ground, as the canvas draws both, and accent-700 on the light one, where accent-400 read at
 * 1.7:1 (TR-57). The area is the meter's colour at 12 %: the canvas's accent-500 on the dark ground (TR-147).
 */
function TrendLine({ points }: { points: WeekPoint[] }) {
  const th = useTheme();
  const shape = trendPolylines(points);
  if (!shape) return null;
  return (
    <Svg width="100%" height={TREND_BOX.height} viewBox={`0 0 ${TREND_BOX.width} ${TREND_BOX.height}`} preserveAspectRatio="none">
      <Polyline points={shape.area} fill={rgba(th.meter, 0.12)} stroke="none" />
      <Polyline points={shape.line} fill="none" stroke={th.kicker} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

function trendSummary(trend: ReturnType<typeof weeklyTrend>, lang: 'es' | 'en'): string {
  if (!trend.enough || trend.first === null || trend.last === null || !trend.bestWeek) return t('stats.tooEarlyTrend');
  return t('stats.trendSummary', { first: trend.first, last: trend.last, best: formatShortDate(trend.bestWeek as DateKey, lang) });
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space[6] },
  ringCard: { flexDirection: 'row', alignItems: 'center', gap: space[6], borderWidth: 1, borderRadius: radius.lg, padding: space[6], marginTop: space[8] },
  ringPct: { fontFamily: font.medium, fontSize: font.size.xl },
  monthNav: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginTop: space[4] },
  monthNavLabel: { fontFamily: font.family, fontSize: font.size.meta },
  monthTitle: { fontFamily: font.medium, fontSize: font.size.sm },
  help: { fontFamily: font.family, fontSize: font.size.xs, lineHeight: 18 },
  empty: { alignItems: 'center', gap: space[5] },
  emptyText: { fontFamily: font.medium, fontSize: font.size.md, textAlign: 'center' },
  bars: { marginTop: space[6], gap: 0 },
  barRow: { borderWidth: 1, borderColor: 'transparent', borderRadius: radius.md, padding: space[2] },
  barTop: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: space[1] },
  // The name keeps 35 % of the row: a longer detail (an average, a larger text size) wraps rather than hide it.
  barName: { flex: 1, minWidth: '35%', fontFamily: font.medium, fontSize: font.size.label },
  barDetail: { flexShrink: 1, textAlign: 'right', fontFamily: font.family, fontSize: font.size.meta },
  barPct: { fontFamily: font.mono, fontWeight: '500', fontSize: font.size.xs, width: 40, textAlign: 'right' },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  dayCards: { flexDirection: 'row', gap: space[4], marginTop: space[8] },
  dayCard: { flex: 1, borderWidth: 1, borderRadius: radius.md, paddingVertical: space[4], paddingHorizontal: space[5] },
  dayLabel: { fontFamily: font.family, fontSize: font.size.meta, letterSpacing: trackEm('label', font.size.meta) },
  dayValue: { fontFamily: font.medium, fontSize: font.size.md, marginTop: space[2] },
  trendCard: { borderWidth: 1, borderRadius: radius.md, padding: space[5], marginTop: space[5] },
  trendTitle: { fontFamily: font.medium, fontSize: font.size.body, marginBottom: space[4] },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space[1] },
  axisText: { fontFamily: font.family, fontSize: 9.5 },
  advanced: { flexDirection: 'row', alignItems: 'center', gap: space[4], borderWidth: 1, borderRadius: radius.md, padding: space[5], marginTop: space[5] },
  advancedTitle: { fontFamily: font.medium, fontSize: font.size.body },
  advancedHelp: { fontFamily: font.family, fontSize: font.size.meta, marginTop: 2 },
});
