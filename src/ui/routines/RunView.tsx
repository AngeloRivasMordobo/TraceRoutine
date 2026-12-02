/**
 * A routine's run as it is drawn (TR-94), full screen: the step's activity, its timer if it has one, "Done", "Skip
 * this step" and "Previous"; a step already logged today shows what it was logged as; the end lists what was done, in
 * the words of the seven states, with no praise and no guilt. It keeps nothing itself: `app/run.tsx` holds the run and
 * the clock, so the view can be drawn at any step and any time, and what each step is logged as comes from the store.
 *
 * The canvas draws no run. The view is built from the app's own parts: the editor's head, Today's bar and count, the
 * first-activity screen's icon tile, the outlined buttons and the text links. Nothing moves on it, so Reduce Motion
 * has nothing to turn off.
 */
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isHit, type DateKey } from '../../engine';
import { formatNumber, t } from '../../i18n';
import { clock, currentStep, isRunning, leftMs, NO_TIMER, runOver, stepsNow, type Routine, type Run, type RunStep } from '../../routines/routineModel';
import { useLog, useLogLookup } from '../../store/appStore';
import { Bar, Button, Kicker, TextLink, Title } from '../components';
import { Help } from '../controls';
import { ActivityIcon } from '../icons';
import { useTheme } from '../theme';
import { activityColor, font, radius, rgba, space, TOUCH, track } from '../tokens';

/** The timer's readout, in the platform's monospace as every number the canvas draws. */
const CLOCK_SIZE = 44;
/** The step's icon, in a tile tinted with its activity's hue, as the first-activity screen draws its suggestions. */
const TILE = 72;

/** Where a step's timer is at `now`: the time left, and whether it is counting, has been started, has reached its end. */
export function timerAt(run: Run, step: RunStep | undefined, now: number) {
  const minutes = step?.minutes ?? null;
  const timer = (step && run.timers[step.activity.id]) || NO_TIMER;
  const started = timer.ranMs > 0 || timer.since !== null;
  const left = minutes === null ? 0 : leftMs(timer, now, minutes);
  return { minutes, left, started, counting: minutes !== null && isRunning(timer, now, minutes), ended: minutes !== null && started && left <= 0 };
}

type Props = {
  routine: Routine;
  /** The steps the run started with, in its order. The view shows each one as the day has it now (`stepsNow`). */
  steps: readonly RunStep[];
  run: Run;
  /** The time the view is drawn at, as `Date.now()` gives it. */
  now: number;
  /** The day the run logs. */
  day: DateKey;
  onDone: () => void;
  onSkip: () => void;
  onPrevious: () => void;
  onToggleTimer: () => void;
  onLeave: () => void;
};

export function RunView({ routine, steps: offered, run, now, day, onDone, onSkip, onPrevious, onToggleTimer, onLeave }: Props) {
  const th = useTheme();
  // What each step shows follows the store: the run's own "Done", or a log made elsewhere since it started.
  const steps = stepsNow(offered, day, useLogLookup());
  const step = steps.find((s) => s.activity.id === currentStep(run));
  const head = (count?: string) => (
    <View style={styles.head}>
      <Button variant="icon" icon="close" size={32} iconSize={14} glyph={th.textSoft} label={t('routines.leave')} onPress={onLeave} />
      <Text style={[styles.title, { color: th.text }]} numberOfLines={1}>{routine.name}</Text>
      {!!count && <Text style={[styles.count, { color: th.muted }]}>{count}</Text>}
    </View>
  );

  if (runOver(run) || !step) {
    const hits = steps.filter((s) => isHit(s.state)).length;
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
        {head()}
        <ScrollView contentContainerStyle={styles.endBody}>
          <Kicker>{t('routines.end')}</Kicker>
          {steps.length > 0 ? (
            <>
              <Title>{t('today.doneOf', { done: hits, total: steps.length })}</Title>
              <View style={styles.lines}>
                {steps.map((s) => <StepLine key={s.activity.id} step={s} day={day} />)}
              </View>
              {/* A step passed over is still Today's to do: no word about it but where it is. */}
              {steps.some((s) => s.state === null) && <Help>{t('routines.pendingStays')}</Help>}
            </>
          ) : (
            <Title>{t('routines.nothingDue')}</Title>
          )}
        </ScrollView>
        <View style={styles.foot}>
          <Button testID="run-close" label={t('routines.backToToday')} onPress={onLeave} />
          <View style={styles.links}>
            {steps.length > 0 && <TextLink testID="run-previous" label={t('routines.previous')} color={th.subtle} onPress={onPrevious} style={styles.link} />}
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const a = step.activity;
  const hue = activityColor(a.color, th);
  const logged = step.state !== null;
  const { minutes, left, started, counting, ended } = timerAt(run, step, now);
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
      {head(t('routines.stepOf', { n: run.at + 1, total: run.stepIds.length }))}
      <View style={styles.bar}>
        <Bar pct={(run.at / run.stepIds.length) * 100} height={4} solid />
      </View>
      <ScrollView contentContainerStyle={styles.center}>
        <View style={[styles.tile, { backgroundColor: rgba(hue, 0.14) }]}>
          <ActivityIcon name={a.icon} color={hue} size={34} />
        </View>
        <Text style={[styles.name, { color: th.text }]}>{a.name}</Text>
        {/* The step of its cycle, in the words Today puts under its name. */}
        {step.cycle !== null && <Text style={[styles.sub, { color: th.subtle }]}>{t('today.cycleToday', { step: step.cycle, n: a.freq.steps?.length ?? 0 })}</Text>}
        {logged ? (
          <LoggedLine step={step} day={day} />
        ) : minutes !== null ? (
          <View style={styles.timer}>
            <Text
              accessibilityRole="timer"
              accessibilityLabel={ended ? t('routines.timeUp') : t('routines.timeLeft', { time: clock(left) })}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.clock, { color: ended ? th.accentText : th.text }]}>
              {clock(left)}
            </Text>
            {ended ? (
              <Text style={[styles.sub, { color: th.accentText }]}>{t('routines.timeUp')}</Text>
            ) : (
              <Button testID="run-timer" variant="secondary" label={t(counting ? 'routines.pauseTimer' : started ? 'routines.resumeTimer' : 'routines.startTimer')} onPress={onToggleTimer} style={styles.timerButton} />
            )}
          </View>
        ) : null}
      </ScrollView>
      <View style={styles.foot}>
        {/* A step already logged has nothing to log: its button only goes on. */}
        {logged ? <Button testID="run-next" label={t('routines.next')} onPress={onSkip} /> : <Button testID="run-done" label={t('routines.done')} onPress={onDone} />}
        <View style={styles.links}>
          {run.at > 0 ? <TextLink testID="run-previous" label={t('routines.previous')} color={th.subtle} onPress={onPrevious} style={styles.link} /> : <View />}
          {!logged && <TextLink testID="run-skip" label={t('routines.skipStep')} color={th.subtle} onPress={onSkip} style={styles.link} />}
        </View>
      </View>
    </SafeAreaView>
  );
}

/** What a day's log says, in the glossary's words, with its minutes or amount: "done · 12 min", "minimum", "skipped". */
function loggedText(step: RunStep, value: number | null | undefined): string {
  if (step.state === null) return t('states.pending');
  const unit = step.activity.record === 'minutes' ? t('today.minutesUnit') : step.activity.record === 'amount' ? (step.activity.unit ?? '') : '';
  const amount = value != null && isHit(step.state) && step.activity.record !== 'check' ? `${formatNumber(value)}${unit ? ` ${unit}` : ''}` : '';
  return [t(`states.${step.state}`), amount].filter(Boolean).join(' · ');
}

/** A step already logged today, on its own screen of the run: what it was logged as, and nothing to do but go on. */
function LoggedLine({ step, day }: { step: RunStep; day: DateKey }) {
  const th = useTheme();
  const log = useLog(step.activity.id, day);
  return <Text style={[styles.logged, { color: th.muted }]}>{t('routines.already', { state: loggedText(step, log?.value) })}</Text>;
}

/** A step in the end's list: its activity and what today has for it. One left for later is "pending", as on Today. */
function StepLine({ step, day }: { step: RunStep; day: DateKey }) {
  const th = useTheme();
  const log = useLog(step.activity.id, day);
  const a = step.activity;
  return (
    <View style={[styles.line, { borderBottomColor: th.surface2 }]}>
      <ActivityIcon name={a.icon} color={activityColor(a.color, th)} size={16} />
      <Text style={[styles.lineName, { color: th.text }]} numberOfLines={1}>{a.name}</Text>
      <Text style={[styles.lineState, { color: isHit(step.state) ? th.text : th.muted }]}>{loggedText(step, log?.value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[4], paddingHorizontal: space[6], paddingVertical: space[4] },
  title: { flex: 1, fontFamily: font.medium, fontSize: font.size.lg },
  count: { fontFamily: font.family, fontSize: font.size.label },
  bar: { paddingHorizontal: space[6] },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space[6] },
  tile: { width: TILE, height: TILE, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: font.medium, fontSize: font.size.title, letterSpacing: track('title', font.size.title), textAlign: 'center', marginTop: space[6] },
  sub: { fontFamily: font.family, fontSize: font.size.sm, textAlign: 'center', marginTop: space[2] },
  logged: { fontFamily: font.family, fontSize: font.size.md, textAlign: 'center', marginTop: space[6] },
  timer: { alignItems: 'center', marginTop: space[8] },
  clock: { fontFamily: font.mono, fontWeight: '500', fontSize: CLOCK_SIZE, fontVariant: ['tabular-nums'] },
  timerButton: { marginTop: space[4], minWidth: 160 },
  foot: { paddingHorizontal: space[6], paddingBottom: space[6] },
  links: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: TOUCH, marginTop: space[2] },
  // Words 12.5 points tall: each link takes the row's whole height, 44, so a tap need not land on the letters.
  link: { minHeight: TOUCH, justifyContent: 'center' },
  endBody: { padding: space[6] },
  lines: { marginTop: space[6] },
  line: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: TOUCH, borderBottomWidth: 1 },
  lineName: { flex: 1, fontFamily: font.medium, fontSize: font.size.body },
  lineState: { fontFamily: font.family, fontSize: font.size.xs },
});
