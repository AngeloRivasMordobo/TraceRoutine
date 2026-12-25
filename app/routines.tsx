import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '@/src/i18n';
import { routineTotals, type Routine } from '@/src/routines/routineModel';
import { routineDetail } from '@/src/routines/routineText';
import { appStore, useAppStore } from '@/src/store/appStore';
import { Button, ToastHost } from '@/src/ui/components';
import { Help } from '@/src/ui/controls';
import { UIIcon } from '@/src/ui/icons';
import { ReorderRows } from '@/src/ui/ReorderRows';
import { useTheme } from '@/src/ui/theme';
import { font, space } from '@/src/ui/tokens';

/**
 * Routines (TR-94): the list, opened from Settings. A tap opens a routine to edit it; a hold and a drag changes the
 * order, which is the order Today offers them in. The canvas draws no routines: the screen is built from the editor's
 * head, Settings' rows and the app's buttons.
 */
export default function RoutinesScreen() {
  const th = useTheme();
  const router = useRouter();
  const routines = useAppStore((s) => s.routines);
  const activities = useAppStore((s) => s.activities);
  useAppStore((s) => s.lang);
  // While a row is held to be dragged, the list does not scroll under it.
  const [dragging, setDragging] = useState(false);
  /** A routine is made of activities: with none, or only archived ones, there is nothing to make one of. */
  const canMake = activities.some((a) => !a.archived);
  // A routine is opened with navigate, not push: the second tap of a double tap finds its form open and opens no
  // second one, whose Save would write over the first one's with what the routine was before.
  const open = (id?: string) => router.navigate(id ? { pathname: '/routine', params: { id } } : '/routine');
  // Opened from Settings, which is under it; alone after a link, Settings takes its place.
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/settings'));
  const rows = routines.map((r: Routine) => {
    const { steps, minutes } = routineTotals(r, activities);
    const at = r.reminder ? [t('routines.remindedAt', { time: r.reminder })] : []; // when its one reminder comes (TR-170)
    return {
      key: r.id,
      label: [r.name, routineDetail(steps, minutes, ', '), ...at].join(', '),
      hint: t('routines.editHint'),
      testID: `routine-row-${r.id}`,
      content: (
        <>
          <View style={styles.rowText}>
            <Text style={[styles.rowName, { color: th.text }]} numberOfLines={1}>{r.name}</Text>
            <Text style={[styles.rowDetail, { color: th.subtle }]}>{[routineDetail(steps, minutes), ...at].join(' · ')}</Text>
          </View>
          <UIIcon name="forward" color={th.faint} size={13} />
        </>
      ),
    };
  });

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Button variant="icon" icon="back" size={32} iconSize={14} glyph={th.textSoft} label={t('routines.back')} onPress={back} />
        <Text style={[styles.title, { color: th.text }]}>{t('routines.title')}</Text>
      </View>
      <ScrollView scrollEnabled={!dragging} contentContainerStyle={styles.body}>
        <Text style={[styles.intro, { color: th.muted }]}>{t('routines.intro')}</Text>
        {rows.length > 0 && (
          <View style={styles.list}>
            <ReorderRows rows={rows} onPress={(i) => open(routines[i].id)} onMove={appStore.moveRoutine} onDragChange={setDragging} />
            {rows.length > 1 && <Help>{t('routines.orderHelp')}</Help>}
          </View>
        )}
        {canMake ? (
          <Button testID="routine-new" label={t('routines.new')} onPress={() => open()} style={styles.action} />
        ) : (
          <Text style={[styles.need, { color: th.subtle }]}>{t('routines.needActivity')}</Text>
        )}
      </ScrollView>
      <ToastHost />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[4], paddingHorizontal: space[6], paddingVertical: space[4] },
  title: { fontFamily: font.medium, fontSize: font.size.lg },
  body: { padding: space[6], paddingBottom: space[12] },
  intro: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19 },
  list: { marginTop: space[5] },
  rowText: { flex: 1 },
  rowName: { fontFamily: font.medium, fontSize: font.size.body },
  rowDetail: { fontFamily: font.family, fontSize: font.size.meta, marginTop: 2 },
  action: { marginTop: space[8] },
  need: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19, marginTop: space[5] },
});
