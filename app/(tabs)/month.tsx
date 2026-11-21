import { Link, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { aggregate, consistency, monthRange, parseKey } from '@/src/engine';
import { formatMonthYear, t } from '@/src/i18n';
import { useAppStore, useLogLookup } from '@/src/store/appStore';
import { Bar, Button, Kicker, Title, ToastHost } from '@/src/ui/components';
import { UIIcon } from '@/src/ui/icons';
import { EmptyMonthGrid, MonthGrid } from '@/src/ui/month/MonthGrid';
import { shiftMonth } from '@/src/ui/month/gridModel';
import { useTheme } from '@/src/ui/theme';
import { font, radius, space } from '@/src/ui/tokens';

export default function MonthScreen() {
  const th = useTheme();
  const router = useRouter();
  const today = useAppStore((s) => s.today);
  const activities = useAppStore((s) => s.activities);
  useAppStore((s) => s.lang);
  const L = useLogLookup();
  const [{ y, m }, setYm] = useState(() => ({ y: parseKey(today).y, m: parseKey(today).m }));
  const overall = useMemo(() => {
    const { first, last } = monthRange(y, m);
    return aggregate(activities.filter((a) => !a.archived).map((a) => consistency(a, first, last, today, L)));
  }, [activities, y, m, today, L]);
  const active = activities.filter((a) => !a.archived);

  const step = (delta: number, label: string, icon: 'back' | 'forward') => (
    <Pressable
      onPress={() => setYm(shiftMonth(y, m, delta))}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.step, { borderColor: pressed ? th.accent : th.line }]}>
      <UIIcon name={icon} color={th.icon} size={14} />
    </Pressable>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top']}>
      <View style={styles.top}>
        <View style={styles.headRow}>
          <View style={{ flex: 1 }}>
            <Kicker>{t('month.kicker')}</Kicker>
            <Title>{formatMonthYear(y, m)}</Title>
          </View>
          {step(-1, t('month.prev'), 'back')}
          {step(1, t('month.next'), 'forward')}
        </View>
        {/* The month's number opens Stats on this month (TR-118, TR-53), "–" included. It looks as the canvas draws it. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('month.overall')}: ${overall.pct === null ? t('stats.noData') : `${overall.pct}%`}`}
          accessibilityHint={t('month.openStats')}
          onPress={() => router.navigate({ pathname: '/(tabs)/stats', params: { y, m, at: String(Date.now()) } })}>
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
      <ToastHost />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { paddingHorizontal: space[6], paddingTop: space[5] },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  step: { width: 34, height: 34, borderRadius: radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space[4], marginTop: space[5] },
  pct: { fontFamily: font.mono, fontWeight: '500', fontSize: font.size.mono },
  overall: { fontFamily: font.family, fontSize: font.size.meta, marginTop: space[1], marginBottom: space[5] },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[6], padding: space[8] },
  emptyText: { fontFamily: font.medium, fontSize: font.size.lg, textAlign: 'center' },
});
