import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { track } from '@/src/analytics';
import { isHit } from '@/src/engine';
import { formatNumber, t } from '@/src/i18n';
import { getPermissionState, openSystemSettings, requestPermission, rescheduleReminders, type PermissionState } from '@/src/reminders/service';
import { lastValue } from '@/src/stats/statsModel';
import { appStore, useActivity, useAppStore, useLog, useTimer } from '@/src/store/appStore';
import { counts, MAX_TIMER_MINUTES, minutesRun, proposedMinutes, TIMER_CHOICES, timeLeft } from '@/src/timer/timerModel';
import { Button, TextLink } from '@/src/ui/components';
import { Chip, Stepper } from '@/src/ui/controls';
import { haptic } from '@/src/ui/haptics';
import { ActivityIcon } from '@/src/ui/icons';
import { useAwakeWhile } from '@/src/ui/keepAwake';
import { useTheme } from '@/src/ui/theme';
import { TimerFace } from '@/src/ui/timer/TimerFace';
import { showToast } from '@/src/ui/toast';
import { activityColor, font, radius, rgba, space, TOUCH, track as trackEm } from '@/src/ui/tokens';

/** The clock, read by what a tap or a tick runs and never by a draw of the screen, as in a routine's run. */
const clockNow = (): number => Date.now();
/** How often a counting timer is drawn again. What it shows is worked out from the clock each time. */
const TICK_MS = 250;
/** The activity's icon, in the tile a routine's step draws it in. */
const TILE = 72;

/**
 * The timer of an activity logged in minutes (TR-168), opened from Today: how many minutes, then the countdown, which
 * goes on with the screen closed. The store keeps it and `watchTimer` logs the day as it ends, whatever screen is
 * open; here it can be paused, logged before its end, or dropped.
 */
export default function TimerScreen() {
  const params = useLocalSearchParams<{ activity?: string }>();
  const [id] = useState(params.activity);
  const activity = useActivity(id);
  const today = useAppStore((s) => s.today);
  const logs = useAppStore((s) => s.logs);
  useAppStore((s) => s.lang);
  const any = useTimer();
  const timer = any && any.activityId === id ? any : null;
  const log = useLog(id ?? '', timer?.date ?? today);
  const router = useRouter();
  const th = useTheme();
  const [minutes, setMinutes] = useState(() => proposedMinutes(id ? lastValue(Object.values(logs), id, today) : null));
  // Whether this screen has shown its timer: once it has, no timer left means it reached its end and was logged.
  const [shown, setShown] = useState(!!timer);
  const [now, setNow] = useState(clockNow);
  const counting = !!timer && counts(timer, now);
  useEffect(() => {
    if (!counting) return;
    const tick = setInterval(() => setNow(clockNow()), TICK_MS);
    return () => clearInterval(tick);
  }, [counting]);
  useAwakeWhile(counting);

  // Without the system's permission nothing sounds once the app is out of sight, so the screen offers it. The web has none.
  const [permission, setPermission] = useState<PermissionState>('granted');
  useEffect(() => {
    if (Platform.OS !== 'web') void getPermissionState().then(setPermission);
  }, []);
  const allow = async () => {
    if (permission === 'denied') return openSystemSettings();
    const state = await requestPermission();
    setPermission(state);
    if (state === 'granted') await rescheduleReminders();
  };

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));
  /** Logs what `any` timer has run, with the words and the tap that go with it. */
  const finish = (at: number) => {
    const logged = appStore.finishTimer(at);
    if (!logged) return;
    haptic.done();
    track('complete', { type: logged.activity.freq.type, source: 'timer' });
    showToast(t('timer.logged', { name: logged.activity.name, n: logged.minutes }));
  };
  const begin = () => {
    const at = clockNow();
    appStore.startTimer(id!, minutes, at);
    setNow(at);
    setShown(true);
    void rescheduleReminders(); // at once: the app may be left in the next second
  };
  const start = () => {
    const other = any && appStore.getState().activities.find((a) => a.id === any.activityId);
    const ran = any ? minutesRun(any, clockNow()) : 0;
    if (!other || !ran) return begin();
    Alert.alert(t('timer.otherTitle'), t('timer.otherBody', { name: other.name, n: ran }), [
      { text: t('editor.cancel'), style: 'cancel' },
      { text: t('timer.otherOk'), onPress: () => { finish(clockNow()); begin(); } },
    ]);
  };
  const toggle = () => {
    const at = clockNow();
    setNow(at);
    appStore.toggleTimer(at);
    void rescheduleReminders();
  };

  const head = (
    <View style={styles.head}>
      <Button variant="icon" icon="close" size={32} iconSize={14} glyph={th.textSoft} label={t('app.close')} onPress={leave} />
    </View>
  );
  // A link to an activity that is not there, or that is not logged in minutes.
  if (!activity || activity.record !== 'minutes' || activity.archived) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
        {head}
        <View style={styles.center}><Text style={[styles.sub, { color: th.text }]}>{t('notFound.body')}</Text></View>
        <View style={styles.foot}><Button label={t('notFound.goToday')} onPress={leave} /></View>
      </SafeAreaView>
    );
  }
  const hue = activityColor(activity.color, th);
  const over = shown && !timer;
  const has = log && isHit(log.state) ? log.value ?? null : null;
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
      {head}
      <ScrollView contentContainerStyle={styles.center}>
        <View style={[styles.tile, { backgroundColor: rgba(hue, 0.14) }]}>
          <ActivityIcon name={activity.icon} color={hue} size={34} />
        </View>
        <Text style={[styles.name, { color: th.text }]}>{activity.name}</Text>
        {over ? (
          <TimerFace left={0} ended />
        ) : timer ? (
          <TimerFace left={timeLeft(timer, now)} ended={false}>
            <Button testID="timer-toggle" variant="secondary" label={t(counting ? 'routines.pauseTimer' : 'routines.resumeTimer')} onPress={toggle} style={styles.toggle} />
          </TimerFace>
        ) : (
          <>
            <TimerFace left={minutes * 60_000} ended={false}>
              <View style={styles.stepper}><Stepper value={minutes} min={1} max={MAX_TIMER_MINUTES} onChange={setMinutes} accessibilityLabel={t('timer.minutes')} /></View>
            </TimerFace>
            <View style={styles.choices}>
              {TIMER_CHOICES.map((n) => <Chip key={n} testID={`timer-minutes-${n}`} label={`${n} ${t('today.minutesUnit')}`} on={minutes === n} onPress={() => setMinutes(n)} />)}
            </View>
          </>
        )}
        {has !== null && <Text style={[styles.sub, { color: th.muted }]}>{t(over ? 'timer.day' : 'timer.adds', { value: formatNumber(has) })}</Text>}
        {!over && permission !== 'granted' && <TextLink testID="timer-notify" label={t('timer.notify')} color={th.accent} onPress={() => void allow()} style={styles.link} />}
      </ScrollView>
      <View style={styles.foot}>
        {over ? (
          <Button testID="timer-close" label={t('routines.backToToday')} onPress={leave} />
        ) : timer ? (
          <>
            <Button testID="timer-log" label={t('timer.logNow', { n: Math.max(1, minutesRun(timer, now)) })} onPress={() => { finish(clockNow()); leave(); }} />
            <TextLink testID="timer-discard" label={t('timer.discard')} color={th.subtle} onPress={() => { appStore.discardTimer(); leave(); }} style={styles.link} />
          </>
        ) : (
          <Button testID="timer-start" label={t('routines.startTimer')} onPress={start} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { flexDirection: 'row', paddingHorizontal: space[6], paddingVertical: space[4] },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space[6] },
  tile: { width: TILE, height: TILE, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: font.medium, fontSize: font.size.title, letterSpacing: trackEm('title', font.size.title), textAlign: 'center', marginTop: space[6] },
  sub: { fontFamily: font.family, fontSize: font.size.sm, textAlign: 'center', marginTop: space[6] },
  toggle: { marginTop: space[4], minWidth: 160 },
  stepper: { marginTop: space[4] },
  choices: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[2], marginTop: space[6] },
  foot: { paddingHorizontal: space[6], paddingBottom: space[6] },
  link: { minHeight: TOUCH, alignSelf: 'center', justifyContent: 'center', marginTop: space[2] },
});
