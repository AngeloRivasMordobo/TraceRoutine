import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { track } from '@/src/analytics';
import { t } from '@/src/i18n';
import { currentStep, goBack, goOn, runSteps, startRun, timedValue, toggleTimer, type Run, type RunStep } from '@/src/routines/routineModel';
import { appStore, useAppStore, useLogLookup, useRoutine } from '@/src/store/appStore';
import { Button } from '@/src/ui/components';
import { haptic } from '@/src/ui/haptics';
import { RunView, timerAt } from '@/src/ui/routines/RunView';
import { useTheme } from '@/src/ui/theme';
import { tellScreenReader } from '@/src/ui/toast';
import { font, space } from '@/src/ui/tokens';

/**
 * The clock, read by what a tap or a tick runs and never by a draw of the screen: the time a tap came at is kept in
 * state (`now`), and the screen is drawn from that.
 */
const clockNow = (): number => Date.now();
/** How often a counting timer is drawn again. What it shows is worked out from the clock each time, never from the ticks. */
const TICK_MS = 250;

/**
 * A routine run step by step (TR-94), opened from Today's "Start Morning". The screen holds the run (which step, each
 * step's timer) and the clock; src/ui/routines/RunView.tsx draws it. "Done" logs the step's activity for today through
 * the store, as Today's check does, and goes on; "Skip this step" logs nothing and goes on. Leaving halfway keeps what
 * was logged: each "Done" is the store's at once. Only the steps due today are offered (`runSteps`).
 */
export default function RunScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const [opened] = useState(params);
  const routine = useRoutine(opened.id);
  const activities = useAppStore((s) => s.activities);
  const today = useAppStore((s) => s.today);
  useAppStore((s) => s.lang);
  const L = useLogLookup();
  const router = useRouter();
  const th = useTheme();
  // A run belongs to the day it started on: one that is still open past midnight logs that day.
  const [day] = useState(today);
  const due = routine ? runSteps(routine, activities, day, L) : [];
  // The steps it offers are fixed as it starts; what each one shows (its log) follows the store.
  const [run, setRun] = useState<Run>(() => startRun(due));
  const [now, setNow] = useState(clockNow);
  const byId = new Map(due.map((s) => [s.activity.id, s] as const));
  const steps = run.stepIds.map((id) => byId.get(id)).filter((s): s is RunStep => !!s);
  const step = byId.get(currentStep(run) ?? '');
  const stepId = step?.activity.id ?? null;
  const { minutes, counting, ended } = timerAt(run, step, now);

  // While a timer counts, the screen is drawn again a few times a second. After the app was in the background the next
  // draw reads the clock, so the timer is where it should be.
  useEffect(() => {
    if (!counting) return;
    const tick = setInterval(() => setNow(clockNow()), TICK_MS);
    return () => clearInterval(tick);
  }, [counting]);
  // A timer that reaches its end says so once: a haptic, and its words for a screen reader.
  const toldEnd = useRef(new Set<string>());
  useEffect(() => {
    if (!ended || stepId === null || toldEnd.current.has(stepId)) return;
    toldEnd.current.add(stepId);
    haptic.timeUp();
    tellScreenReader(t('routines.timeUp'));
  }, [ended, stepId]);

  // Opened from Today, which is under it; alone after a link, the tabs take its place.
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));
  /** Shows `next`, and tells a screen reader, which stays on the button it tapped, where the run is now. */
  const show = (next: Run, at: number) => {
    setNow(at);
    setRun(next);
    const to = byId.get(currentStep(next) ?? '');
    tellScreenReader(to ? `${t('routines.stepOf', { n: next.at + 1, total: next.stepIds.length })}: ${to.activity.name}` : t('routines.end'));
  };
  const done = () => {
    if (!step) return;
    const at = clockNow();
    // Minutes take what the timer ran; an amount or a check logs no value (`timedValue`).
    void appStore.setLog(step.activity.id, day, 'done', { value: timedValue(step.activity, run.timers[step.activity.id], at, minutes) });
    haptic.done();
    track('complete', { type: step.activity.freq.type, source: 'routine' });
    show(goOn(run, at, minutes), at);
  };
  const skip = () => { const at = clockNow(); show(goOn(run, at, minutes), at); };
  const previous = () => { const at = clockNow(); show(goBack(run, at, minutes), at); };
  const toggle = () => { const at = clockNow(); setNow(at); setRun(toggleTimer(run, at, minutes)); };

  // A link to a routine that is not there (deleted since, or mistyped).
  if (!routine) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
        <View style={styles.center}>
          <Text style={[styles.lead, { color: th.text }]}>{t('notFound.body')}</Text>
        </View>
        <View style={styles.foot}>
          <Button label={t('notFound.goToday')} onPress={leave} />
        </View>
      </SafeAreaView>
    );
  }
  return <RunView routine={routine} steps={steps} run={run} now={now} day={day} onDone={done} onSkip={skip} onPrevious={previous} onToggleTimer={toggle} onLeave={leave} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space[6] },
  lead: { fontFamily: font.family, fontSize: font.size.md, textAlign: 'center' },
  foot: { paddingHorizontal: space[6], paddingBottom: space[6] },
});
