import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { DateKey, PauseGroup } from '@/src/engine';
import { t } from '@/src/i18n';
import { appStore, useAppStore } from '@/src/store/appStore';
import { Button, Eyebrow, TextLink, ToastHost } from '@/src/ui/components';
import { Chip, ErrorText, FieldLabel } from '@/src/ui/controls';
import { DateField } from '@/src/ui/DateField';
import { haptic } from '@/src/ui/haptics';
import { useReduceMotion } from '@/src/ui/motion';
import { pauseDates, pauseNames, pauseOf, pausesByTime, UNTILS, type Until } from '@/src/ui/pauses/pauseModel';
import { useTheme } from '@/src/ui/theme';
import { showToast, tellScreenReader } from '@/src/ui/toast';
import { font, space, TOUCH } from '@/src/ui/tokens';

/**
 * Pauses (TR-167), opened from Settings, or from a row's menu in Month with that activity chosen: the pauses on now
 * and to come, the form of a new one (which activities, from when, until when) and the ones that are over. The canvas
 * draws none of it: it is built from the editor's head, its chips and labels, and Settings' rows.
 */
export default function PausesScreen() {
  const { activity } = useLocalSearchParams<{ activity?: string }>();
  const th = useTheme();
  const router = useRouter();
  const reduceMotion = useReduceMotion();
  const today = useAppStore((s) => s.today);
  const activities = useAppStore((s) => s.activities);
  useAppStore((s) => s.lang);
  const active = activities.filter((a) => !a.archived);
  /** The activities chosen, by id; null while nobody has chosen: the one the screen was opened for, or every one. */
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const [from, setFrom] = useState<DateKey>(today);
  const [until, setUntil] = useState<Until>('week');
  const [picked, setPicked] = useState<DateKey>(today);
  const [missing, setMissing] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const opened = active.filter((a) => a.id === activity).map((a) => a.id);
  const every = active.map((a) => a.id);
  const ids = (chosen ?? (opened.length ? opened : every)).filter((id) => every.includes(id));
  const all = ids.length === every.length;
  const choose = (next: readonly string[]) => {
    setChosen(next);
    setMissing(false);
  };
  const pause = pauseOf(from, until, picked);
  const { now, next, past } = pausesByTime(activities, today);

  const create = () => {
    if (!ids.length) {
      setMissing(true);
      tellScreenReader(t('pauses.errWhat'));
      return;
    }
    appStore.pauseActivities(ids, pause);
    haptic.saved();
    showToast(t('pauses.created'));
    // The list it is now in is above the form.
    scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
  };
  const resume = (g: PauseGroup) => {
    appStore.resumeActivities(g.activities.map((a) => a.id));
    showToast(t('pauses.resumed'));
  };
  const remove = (g: PauseGroup) => {
    appStore.removePause(g.activities.map((a) => a.id), g.pause);
    showToast(t('pauses.removed'));
  };
  /** One that is over has days in the past, which change what Month and Stats say: it asks first. */
  const askRemove = (g: PauseGroup) =>
    Alert.alert(t('pauses.removeConfirm'), t('pauses.removeBody'), [
      { text: t('editor.cancel'), style: 'cancel' },
      { text: t('pauses.remove'), style: 'destructive', onPress: () => remove(g) },
    ]);

  const list = (title: string, groups: PauseGroup[], kind: 'now' | 'next' | 'past') =>
    groups.length > 0 && (
      <View style={styles.section}>
        <Eyebrow>{title}</Eyebrow>
        {groups.map((g) => {
          const names = pauseNames(g.activities, active.length);
          const on = kind === 'now';
          return (
            <View key={`${g.pause.from}|${g.pause.to}`} style={[styles.row, { borderBottomColor: th.surface2 }]}>
              <View style={styles.rowText}>
                <Text style={[styles.rowName, { color: th.text }]}>{names}</Text>
                <Text style={[styles.rowDates, { color: th.subtle }]}>{pauseDates(g.pause)}</Text>
              </View>
              <TextLink
                testID={`pause-${on ? 'resume' : 'remove'}-${g.pause.from}`}
                label={t(on ? 'pauses.resume' : 'pauses.remove')}
                accessibilityLabel={t(on ? 'pauses.resumeLabel' : 'pauses.removeLabel', { names })}
                color={on ? th.accent : th.subtle}
                onPress={() => (on ? resume(g) : kind === 'past' ? askRemove(g) : remove(g))}
                style={styles.action}
              />
            </View>
          );
        })}
      </View>
    );

  // Opened over the tabs; alone after a link, Settings takes its place.
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/settings'));
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Button variant="icon" icon="back" size={32} iconSize={14} glyph={th.textSoft} label={t('pauses.back')} onPress={back} />
        <Text style={[styles.title, { color: th.text }]}>{t('pauses.title')}</Text>
      </View>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.body}>
        <Text style={[styles.intro, { color: th.muted }]}>{t('pauses.intro')}</Text>
        {list(t('pauses.now'), now, 'now')}
        {list(t('pauses.next'), next, 'next')}
        {active.length > 0 ? (
          <View style={styles.section}>
            <Eyebrow>{t('pauses.newTitle')}</Eyebrow>
            <FieldLabel>{t('pauses.what')}</FieldLabel>
            <View style={styles.chips}>
              {active.length > 1 && <Chip testID="pause-all" label={t('pauses.all')} on={all} onPress={() => choose(all ? [] : every)} />}
              {active.map((a) => (
                <Chip
                  key={a.id}
                  testID={`pause-activity-${a.id}`}
                  label={a.name}
                  on={ids.includes(a.id)}
                  // With every activity chosen, a tap on one is that one alone: the rest would take a tap each to let go.
                  onPress={() => choose(all && active.length > 1 ? [a.id] : ids.includes(a.id) ? ids.filter((id) => id !== a.id) : [...ids, a.id])}
                />
              ))}
            </View>
            <ErrorText>{missing ? t('pauses.errWhat') : null}</ErrorText>
            {/* A date sits at the right of its label, as the hours do in Settings: iOS draws its picker against the right
                edge of a box a little wider than it, by an amount that changes with the language. */}
            <View style={styles.date}>
              <FieldLabel style={styles.dateLabel}>{t('pauses.from')}</FieldLabel>
              <DateField testID="pause-from" value={from} onChange={setFrom} accessibilityLabel={t('pauses.from')} />
            </View>
            <FieldLabel>{t('pauses.until')}</FieldLabel>
            <View style={styles.chips}>
              {UNTILS.map((u) => (
                <Chip key={u} testID={`pause-until-${u}`} label={t(`pauses.${u}`)} on={until === u} onPress={() => { if (u === 'pick' && until !== 'pick' && pause.to) setPicked(pause.to); setUntil(u); }} />
              ))}
            </View>
            {until === 'pick' && (
              <View style={styles.date}>
                <FieldLabel style={styles.dateLabel}>{t('pauses.lastDay')}</FieldLabel>
                <DateField testID="pause-to" value={pause.to ?? from} min={from} onChange={setPicked} accessibilityLabel={t('pauses.lastDay')} />
              </View>
            )}
            <Text style={[styles.dates, { color: th.muted }]}>{t('pauses.summary', { dates: pauseDates(pause) })}</Text>
            <Button testID="pause-create" label={t('pauses.pause')} onPress={create} style={styles.create} />
          </View>
        ) : (
          <Text style={[styles.need, { color: th.subtle }]}>{t('pauses.needActivity')}</Text>
        )}
        {list(t('pauses.past'), past, 'past')}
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
  section: { marginTop: space[8] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[4], paddingVertical: space[3], minHeight: TOUCH, borderBottomWidth: 1 },
  rowText: { flex: 1 },
  rowName: { fontFamily: font.medium, fontSize: font.size.body },
  rowDates: { fontFamily: font.family, fontSize: font.size.meta, marginTop: 2 },
  action: { minHeight: TOUCH, justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  date: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[4], marginTop: space[5] },
  dateLabel: { marginTop: 0, marginBottom: 0, flexShrink: 1 },
  dates: { fontFamily: font.family, fontSize: font.size.sm, marginTop: space[5] },
  create: { marginTop: space[5] },
  need: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19, marginTop: space[5] },
});
