import { Link, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { parseKey } from '@/src/engine';
import { formatMonthYear, t } from '@/src/i18n';
import { monthOverall } from '@/src/stats/statsModel';
import { appStore, useAppStore, useLogLookup } from '@/src/store/appStore';
import { shareAccess, type ShareAccess } from '@/src/store/shareLimit';
import { Bar, Button, Kicker, Title, ToastHost } from '@/src/ui/components';
import { AreaFilter, useShownActivities } from '@/src/ui/AreaFilter';
import { EmptyMonthGrid, MonthGrid } from '@/src/ui/month/MonthGrid';
import { shiftMonth } from '@/src/ui/month/gridModel';
import { alertShareLimit, ShareMonthSheet } from '@/src/ui/share/ShareMonthSheet';
import { usePressState } from '@/src/ui/states';
import { useTheme } from '@/src/ui/theme';
import { focusRing, font, radius, space, stateFill, TOUCH } from '@/src/ui/tokens';

/**
 * The month's arrows are the canvas's 34-point round buttons, 5.6 apart: each takes taps over 44 points except toward
 * the other, where it stops halfway. With 5 on both sides, "Next month" took the gap and the taps nearer "Previous
 * month" (TR-148).
 */
const ARROW = 34;
const ARROW_SLOP = (TOUCH - ARROW) / 2;
const PREV_SLOP = { top: ARROW_SLOP, bottom: ARROW_SLOP, left: ARROW_SLOP, right: space[2] / 2 };
const NEXT_SLOP = { top: ARROW_SLOP, bottom: ARROW_SLOP, left: space[2] / 2, right: ARROW_SLOP };
/**
 * "Share month" (TR-92) is the canvas's round button with its share glyph. The canvas puts it in the header's corner,
 * which the month's arrows hold here, so it sits before them, a gap wider than theirs away: 11.2 points, so its taps
 * and "Previous month"'s, 5 past each, never meet.
 */
const SHARE_GAP = space[2];

export default function MonthScreen() {
  const th = useTheme();
  const router = useRouter();
  const today = useAppStore((s) => s.today);
  const activities = useAppStore((s) => s.activities);
  useAppStore((s) => s.lang);
  const L = useLogLookup();
  const [{ y, m }, setYm] = useState(() => ({ y: parseKey(today).y, m: parseKey(today).m }));
  // Stats' big number for the same month, archived activities left out of both (TR-53, TR-115).
  // With one area of life shown (TR-169), that of its activities, as on Stats.
  const shown = useShownActivities();
  const overall = useMemo(() => monthOverall(shown, y, m, today, L), [shown, y, m, today, L]);
  const active = activities.filter((a) => !a.archived);
  // Keyboard focus rings the month's number, as every control (TR-150).
  const overallUi = usePressState();
  // What sharing looks like, asked as the button is tapped and kept while the sheet is open (TR-92).
  const [sharing, setSharing] = useState<ShareAccess | null>(null);
  const share = () => {
    const access = shareAccess(today, appStore.lastShareMonth());
    // This month's share is used: the alert says when the next one is, and on Android leads to Settings' Pro card.
    if (!access.allowed && access.next) alertShareLimit(access.next, (to) => router.navigate(to));
    else setSharing(access);
  };

  // The canvas's 34-point round button, here the month's arrows; their test ids are for the end-to-end flows (TR-76).
  const step = (delta: number, label: string, icon: 'back' | 'forward') => (
    <Button testID={delta < 0 ? 'month-prev' : 'month-next'} variant="icon" icon={icon} size={ARROW} iconSize={14} label={label} hitSlop={delta < 0 ? PREV_SLOP : NEXT_SLOP} onPress={() => setYm(shiftMonth(y, m, delta))} />
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top']}>
      <View style={styles.top}>
        <View style={styles.headRow}>
          <View style={{ flex: 1 }}>
            <Kicker>{t('month.kicker')}</Kicker>
            <Title>{formatMonthYear(y, m)}</Title>
          </View>
          {/* Nothing to share before the first activity: the grid is still the invitation to create one. */}
          {active.length > 0 && <Button testID="month-share" variant="icon" icon="share" size={ARROW} iconSize={15} label={t('share.title')} onPress={share} style={styles.share} />}
          {step(-1, t('month.prev'), 'back')}
          {step(1, t('month.next'), 'forward')}
        </View>
        <AreaFilter />
        {/* The month's number opens Stats on this month (TR-118, TR-53), "–" included. At rest it looks as the canvas
            draws it; pressed or hovered, it takes a secondary control's tint, which the canvas leaves out (TR-150). */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('month.overall')}: ${overall.pct === null ? t('stats.noData') : `${overall.pct}%`}`}
          accessibilityHint={t('month.openStats')}
          onPress={() => router.navigate({ pathname: '/(tabs)/stats', params: { y, m, at: String(Date.now()) } })}
          {...overallUi.handlers}
          style={[styles.overallBlock, { backgroundColor: stateFill(th, 'secondary', overallUi) }, overallUi.focused && focusRing(th)]}>
          <View style={styles.barRow}>
            <View style={{ flex: 1 }}><Bar pct={overall.pct ?? 0} height={5} /></View>
            <Text style={[styles.pct, { color: th.accentText }]}>{overall.pct === null ? '–' : `${overall.pct}%`}</Text>
          </View>
          <Text style={[styles.overall, { color: th.subtle }]}>{`${t('month.overall')} · ${t('month.overallHelp')}`}</Text>
        </Pressable>
      </View>
      {active.length ? (
        <MonthGrid key={`${y}-${m}`} y={y} m={m} />
      ) : (
        // No activity yet: the grid it will fill, dimmed, and the invitation to create the first one (TR-73).
        <View style={{ flex: 1 }}>
          <EmptyMonthGrid y={y} m={m} />
          <View style={styles.empty}>
            <Text style={[styles.emptyText, { color: th.text }]}>{t('today.emptyTitle')}</Text>
            <Link href="/editor" asChild><Button label={t('editor.newTitle')} /></Link>
          </View>
        </View>
      )}
      {sharing && <ShareMonthSheet y={y} m={m} access={sharing} onClose={() => setSharing(null)} />}
      <ToastHost />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { paddingHorizontal: space[6], paddingTop: space[5] },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  share: { marginRight: SHARE_GAP },
  /** The corners of the pressed tint (and of the focus ring) round the number, its bar and its label. */
  overallBlock: { borderRadius: radius.md },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space[4], marginTop: space[5] },
  pct: { fontFamily: font.mono, fontWeight: '500', fontSize: font.size.mono },
  overall: { fontFamily: font.family, fontSize: font.size.meta, marginTop: space[1], marginBottom: space[5] },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[6], padding: space[8] },
  emptyText: { fontFamily: font.medium, fontSize: font.size.lg, textAlign: 'center' },
});
