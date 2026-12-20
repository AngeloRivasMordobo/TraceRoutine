import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { compareAreas } from '@/src/areas/areas';
import type { Streak } from '@/src/engine';
import { formatNumber, monthNames, t, tCount, type Lang } from '@/src/i18n';
import { compareActivities, monthExtremes, weeklyValues, yearHeatmap, type YearMonth } from '@/src/stats/advancedModel';
import { statsScope, tooEarly, type MonthPoint } from '@/src/stats/statsModel';
import { useAppStore, useLogLookup, usePro } from '@/src/store/appStore';
import { proAccess } from '@/src/store/entitlements';
import { Button, Card } from '@/src/ui/components';
import { ActivityIcon } from '@/src/ui/icons';
import { ShareImage } from '@/src/ui/share/ShareImage';
import { ShareYearSheet, yearMonthLabel } from '@/src/ui/share/ShareYearSheet';
import { heatmap } from '@/src/ui/share/yearImage';
import { useTheme } from '@/src/ui/theme';
import { activityColor, font, radius, space, track as trackEm } from '@/src/ui/tokens';
import NotFoundScreen from './+not-found';

/**
 * The advanced stats (TR-97, Pro), opened from Stats: the activities compared, the year as 12 months of miniature
 * grids, the weekly average of the values logged, and the best and the lowest month, over the last 12 months. Without
 * Pro the screen does not exist (`proAccess`): a link to it shows what any link the app has no screen for shows, on
 * both platforms, with no word about Pro. The canvas draws none of this; it is built from Stats' own cards and rows.
 */
export default function AdvancedStatsRoute() {
  usePro();
  return proAccess(Platform.OS) === 'open' ? <AdvancedStats /> : <NotFoundScreen />;
}

function AdvancedStats() {
  const th = useTheme();
  const router = useRouter();
  const screen = useWindowDimensions();
  const today = useAppStore((s) => s.today);
  const activities = useAppStore((s) => s.activities);
  const lang = useAppStore((s) => s.lang);
  const logs = useAppStore((s) => s.logs);
  const streaks = useAppStore((s) => s.streaks);
  const streakGrace = useAppStore((s) => s.streakGrace);
  const L = useLogLookup();
  const [sharing, setSharing] = useState(false);
  const logList = useMemo(() => Object.values(logs), [logs]);
  // No number before Stats shows its own: a week of logs (TR-117).
  const early = useMemo(() => tooEarly(activities, logList, today, L), [activities, logList, today, L]);
  const compared = useMemo(() => compareActivities(activities, today, L, streaks ? streakGrace : null), [activities, today, L, streaks, streakGrace]);
  const areas = useMemo(() => compareAreas(compared), [compared]);
  const year = useMemo(() => yearHeatmap(activities, today, L), [activities, today, L]);
  const values = useMemo(() => weeklyValues(activities, logList, today), [activities, logList, today]);
  const extremes = useMemo(() => monthExtremes(statsScope(activities, null), today, L), [activities, today, L]);
  const months = monthNames(lang);
  // The card's inner width: the screen less its padding, the card's and its hairlines.
  const mapWidth = screen.width - 2 * space[6] - 2 * space[5] - 2;
  const map = useMemo(() => heatmap({ months: year, left: 0, top: 0, width: mapWidth, columns: 2, point: 1, theme: th, label: (y, m, first) => yearMonthLabel(y, m, first, lang) }), [year, mapWidth, th, lang]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/stats'));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Button variant="icon" icon="back" size={32} iconSize={14} glyph={th.textSoft} label={t('advanced.back')} onPress={back} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: th.text }]}>{t('advanced.title')}</Text>
          <Text style={[styles.period, { color: th.subtle }]}>{t('advanced.period')}</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {early ? (
          <Card>
            <Text style={{ color: th.muted }}>{t('stats.tooEarly')}</Text>
          </Card>
        ) : (
          <>
            <View style={[styles.card, { borderColor: th.line }]}>
              <Text style={[styles.cardTitle, { color: th.textSoft }]}>{t('advanced.compare')}</Text>
              <View style={styles.rows}>
                {compared.map(({ activity, consistency, streak }) => (
                  <CompareRow key={activity.id} name={activity.name} icon={activity.icon} color={activityColor(activity.color, th)} pct={consistency.pct} detail={[hitsOf(consistency.hits, consistency.expected), streakWords(streak)]} />
                ))}
              </View>
              {/* Streaks are optional and off by default: where to turn them on, and nothing more. */}
              {!streaks && <Text style={[styles.hint, { color: th.faint }]}>{t('advanced.streaksOff')}</Text>}
            </View>

            {/* The areas of life side by side (TR-169), once two are in use. */}
            {areas.length > 0 && (
              <View style={[styles.card, { borderColor: th.line }]}>
                <Text style={[styles.cardTitle, { color: th.textSoft }]}>{t('areas.compare')}</Text>
                <View style={styles.rows}>
                  {areas.map(({ area, activities: n, consistency: c }) => (
                    <CompareRow key={area ?? 'none'} name={t(`areas.${area ?? 'none'}`)} color={th.accent} pct={c.pct} detail={[tCount('areas.activities', n), hitsOf(c.hits, c.expected)]} />
                  ))}
                </View>
              </View>
            )}

            <View style={[styles.card, { borderColor: th.line }]}>
              <View style={styles.cardHead}>
                <Text style={[styles.cardTitle, styles.cardTitleInRow, { color: th.textSoft }]}>{t('advanced.year')}</Text>
                <Button variant="icon" icon="share" size={32} iconSize={14} label={t('advanced.shareYear')} onPress={() => setSharing(true)} />
              </View>
              {/* A drawing to a screen reader: it hears each month's number instead. */}
              <View accessible accessibilityRole="image" accessibilityLabel={yearSummary(year, lang)}>
                <ShareImage model={{ width: mapWidth, height: map.height, background: th.bg, shapes: map.shapes }} width={mapWidth} height={map.height} />
              </View>
            </View>

            {values.length > 0 && (
              <View style={[styles.card, { borderColor: th.line }]}>
                <Text style={[styles.cardTitle, { color: th.textSoft }]}>{t('advanced.weekly')}</Text>
                <View style={styles.rows}>
                  {values.map(({ activity, perWeek }) => {
                    const unit = activity.record === 'minutes' ? t('today.minutesUnit') : activity.unit;
                    return (
                      <View key={activity.id} style={styles.rowTop}>
                        <ActivityIcon name={activity.icon} color={activityColor(activity.color, th)} size={13} />
                        <Text style={[styles.rowName, { color: th.text }]} numberOfLines={1}>{activity.name}</Text>
                        <Text style={[styles.rowValue, { color: th.text }]}>{t('advanced.perWeek', { value: `${formatNumber(perWeek)}${unit ? ` ${unit}` : ''}` })}</Text>
                      </View>
                    );
                  })}
                </View>
                <Text style={[styles.hint, { color: th.faint }]}>{t('advanced.weeklyHelp')}</Text>
              </View>
            )}

            {/* Side by side, as Stats pairs its best day and the day missed most. */}
            <View style={styles.pair}>
              <MonthCard label={t('stats.bestMonth')} month={extremes.best} months={months} accent />
              <MonthCard label={t('advanced.lowestMonth')} month={extremes.lowest} months={months} />
            </View>
          </>
        )}
        <View style={{ height: space[12] }} />
      </ScrollView>
      {sharing && <ShareYearSheet months={year} today={today} onClose={() => setSharing(false)} />}
    </SafeAreaView>
  );
}

/** A streak in plain words, "12 in a row" or "3 weeks in a row", or nothing for none: never a word about losing one. */
function streakWords(streak: Streak | null): string | null {
  if (!streak || streak.count < 1) return null;
  return tCount(streak.unit === 'weeks' ? 'advanced.streakWeeks' : 'advanced.streak', streak.count);
}

const hitsOf = (hits: number, expected: number): string | null => (expected > 0 ? t('advanced.hitsOf', { hits, expected }) : null);

/**
 * An activity among the others, or an area among the areas (TR-169): its name, a few words (how many of its due days
 * were done, its streak when streaks are on), and its number over a meter in its colour, as a Stats row draws one. It
 * takes no tap.
 */
function CompareRow({ name, icon, color, pct, detail: words }: { name: string; icon?: string; color: string; pct: number | null; detail: (string | null)[] }) {
  const th = useTheme();
  const detail = words.filter(Boolean).join(' · ');
  return (
    <View accessible accessibilityLabel={[name, detail || null, pct === null ? t('stats.noData') : `${pct}%`].filter(Boolean).join(', ')}>
      <View style={styles.rowTop}>
        {!!icon && <ActivityIcon name={icon} color={color} size={13} />}
        <Text style={[styles.rowName, { color: th.text }]} numberOfLines={1}>{name}</Text>
        <Text style={[styles.rowDetail, { color: th.subtle }]}>{detail}</Text>
        <Text style={[styles.rowPct, { color }]}>{pct === null ? '–' : `${pct}%`}</Text>
      </View>
      <View style={[styles.track, { backgroundColor: th.surface2 }]}>
        <View style={[styles.fill, { backgroundColor: color, width: `${pct ?? 0}%` }]} />
      </View>
    </View>
  );
}

/** The best or the lowest month in a card of its own: "July · 100%", or "–" when there is none to name. */
function MonthCard({ label, month, months, accent }: { label: string; month: MonthPoint | null; months: string[]; accent?: boolean }) {
  const th = useTheme();
  return (
    <View style={[styles.pairCard, { borderColor: th.line }]}>
      <Text style={[styles.pairLabel, { color: th.subtle }]}>{label.toUpperCase()}</Text>
      <Text style={[styles.pairValue, { color: accent ? th.accentText : th.text }]}>{month ? t('advanced.monthValue', { month: months[month.m - 1], pct: month.pct }) : '–'}</Text>
    </View>
  );
}

/** What a screen reader hears for the heatmap: each month and its number. */
function yearSummary(year: readonly YearMonth[], lang: Lang): string {
  const names = monthNames(lang);
  const said = year.map(({ m, grid }) => `${names[m - 1]} ${grid.overall.pct === null ? t('stats.noData', undefined, lang) : `${grid.overall.pct}%`}`);
  return t('advanced.yearLabel', { months: said.join(', ') }, lang);
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[4], paddingHorizontal: space[6], paddingVertical: space[4] },
  title: { fontFamily: font.medium, fontSize: font.size.lg },
  period: { fontFamily: font.family, fontSize: font.size.meta, marginTop: 2 },
  content: { paddingHorizontal: space[6], paddingTop: space[2], gap: space[5] },
  card: { borderWidth: 1, borderRadius: radius.md, padding: space[5] },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginBottom: space[4] },
  cardTitle: { fontFamily: font.medium, fontSize: font.size.body, marginBottom: space[4] },
  cardTitleInRow: { flex: 1, marginBottom: 0 },
  rows: { gap: space[4] },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: space[1] },
  // The name keeps 35 % of the row, as on Stats: a longer detail wraps rather than hide it.
  rowName: { flex: 1, minWidth: '35%', fontFamily: font.medium, fontSize: font.size.label },
  rowDetail: { flexShrink: 1, textAlign: 'right', fontFamily: font.family, fontSize: font.size.meta },
  rowValue: { flexShrink: 1, textAlign: 'right', fontFamily: font.mono, fontWeight: '500', fontSize: font.size.xs },
  rowPct: { fontFamily: font.mono, fontWeight: '500', fontSize: font.size.xs, width: 40, textAlign: 'right' },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  hint: { fontFamily: font.family, fontSize: font.size.meta, lineHeight: 17, marginTop: space[4] },
  pair: { flexDirection: 'row', gap: space[4] },
  pairCard: { flex: 1, borderWidth: 1, borderRadius: radius.md, paddingVertical: space[4], paddingHorizontal: space[5] },
  pairLabel: { fontFamily: font.family, fontSize: font.size.meta, letterSpacing: trackEm('label', font.size.meta) },
  pairValue: { fontFamily: font.medium, fontSize: font.size.md, marginTop: space[2] },
});
