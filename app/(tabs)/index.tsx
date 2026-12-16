import { Link, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { track } from '@/src/analytics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { cycleStep, daysBetween, doneThisWeek, dueToday, inWindow, isDue, isHit, isPaused, nextDue, pendingSince, startOfWeek, weekday, type Activity, type LogLookup, type PauseGroup } from '@/src/engine';
import { formatDayMonth, formatRelativeDay, formatShortDate, freqLabel, t, weekdayNames } from '@/src/i18n';
import { hourOffer, type HourOffer } from '@/src/reminders/learnedHour';
import { clock, todayEntries, type TodayEntry } from '@/src/routines/routineModel';
import { routineDetail } from '@/src/routines/routineText';
import { appStore, useActivity, useAppStore, useLog, useLogLookup, useTimer } from '@/src/store/appStore';
import { counts, timeLeft, type ActivityTimer } from '@/src/timer/timerModel';
import { AdSlot } from '@/src/ui/AdSlot';
import type { TodayLayout } from '@/src/ui/appearance';
import { AreaFilter, useShownActivities, useShownArea } from '@/src/ui/AreaFilter';
import { Bar, Button, Card, Eyebrow, Kicker, Ring, TextLink, Title, ToastHost } from '@/src/ui/components';
import { Sheet } from '@/src/ui/controls';
import { haptic } from '@/src/ui/haptics';
import { healthOrigin } from '@/src/ui/health/healthText';
import { ActivityIcon, UIIcon } from '@/src/ui/icons';
import { LogSheet } from '@/src/ui/LogSheet';
import { pop, useReduceMotion } from '@/src/ui/motion';
import { pauseNames, pausesByTime, pauseUntil } from '@/src/ui/pauses/pauseModel';
import { usePressState } from '@/src/ui/states';
import { useTheme } from '@/src/ui/theme';
import { showToast } from '@/src/ui/toast';
import { activityColor, focusRing, font, mix, PRESS_SCALE, pressScale, radius, rgba, space, stateFill, stateInk, TOUCH, track as trackEm } from '@/src/ui/tokens';
import { WellnessPicker } from '@/src/ui/wellness/WellnessPicker';

type SheetMode = 'skip' | 'value' | 'menu' | null;
/** The design's check is a 40 px circle at the head of the row. */
const CHECK = 40;
/**
 * Its touch target (TR-130): Android's 48 dp, over iOS's 44 pt. The Pressable is 48 square with a -4 margin,
 * so it still takes the circle's 40 in the row and the circle does not move. The extra 4 per side sits in
 * the row's padding and the gap, short of the name's own Pressable.
 */
const CHECK_TARGET = 48;
/** How much a skipped row fades. */
const SKIPPED = 0.55;
/** What a tap on the check does, as a screen reader says it in each state (TR-40). */
const CHECK_LABEL = { done: 'today.undo', min: 'today.minToDone', skip: 'today.undoSkip', none: 'today.markDone' } as const;
/** How long a row a tapped reminder points out stays ringed (TR-152). */
const HIGHLIGHT_MS = 2500;
/** The blocks layout (TR-98, canvas 1f): the day's ring, 124 across with an 8-point line of radius 54, over tiles two across, each with a 44-point check. */
const DAY_RING = { size: 124, stroke: 8, radius: 54 } as const;
const TILES_ACROSS = 2;
const TILE_CHECK = 44;
/** A tile's line and the padding at its sides, which the empty half of a row keeps too (below). */
const TILE_LINE = 1;
const TILE_PAD = 10;

/** What is due as the list draws it: one activity to a row, or in the blocks layout a row of tiles. */
function inRows(due: Activity[], across: number): Activity[][] {
  const rows: Activity[][] = [];
  for (let i = 0; i < due.length; i += across) rows.push(due.slice(i, i + across));
  return rows;
}

/**
 * Today (TR-39 … TR-47), laid out as the design canvas's "Lista" default: a large
 * check at the left of each row so the screen works one-handed, the activity and
 * its state to its right. Tap = done, long-press = minimum, swipe left = skip
 * (the canvas draws those last two as chips, noting the real app uses the gestures).
 * Settings → Appearance can lay it out as the canvas's "Bloques" instead (TR-98): the
 * day's ring over tiles two across, each with its check and its "Min" and "Skip".
 */
export default function TodayScreen() {
  const th = useTheme();
  const today = useAppStore((s) => s.today);
  const activities = useAppStore((s) => s.activities);
  // The area of life being shown (TR-169): what is due, the count and what comes next are its own. Routines, pauses and
  // the timer are not a list to sort out, and stay.
  const hours = useAppStore((s) => s.hours);
  const morningSummary = useAppStore((s) => s.morningSummary);
  const morningTime = useAppStore((s) => s.morningTime);
  const area = useShownArea();
  const shown = useShownActivities();
  const routines = useAppStore((s) => s.routines);
  const hintDismissed = useAppStore((s) => s.hintDismissed);
  const layout = useAppStore((s) => s.todayLayout);
  const blocks = layout === 'blocks';
  const wellness = useAppStore((s) => s.wellness);
  const timer = useTimer();
  useAppStore((s) => s.lang);
  const L = useLogLookup();
  // Keyboard focus draws Nocturne's ring on every control here, as tokens.ts defines it (TR-150).
  const hintUi = usePressState();

  const due = useMemo(
    () => dueToday(shown, today, L),
    [shown, today, L],
  );
  // A reminder tapped on its body opens Today with `focus` (TR-152): its row scrolls into view and is ringed in its
  // colour for 2.5 s, then the param goes, so the next tap points it out again. Not due today: no row, no ring.
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  // This screen's own route: the router's setParams would change whichever tab is in front by then.
  const navigation = useNavigation<{ setParams: (params: { focus?: string }) => void }>();
  const listRef = useRef<FlatList<Activity[]>>(null);
  const reduceMotion = useReduceMotion();
  // One activity to a row of the list, or two tiles to a row of the blocks. Either way the same list, which is not
  // drawn anew when the layout changes: Today keeps its place.
  const rows = useMemo(() => inRows(due, blocks ? TILES_ACROSS : 1), [due, blocks]);
  const focusIndex = focus ? rows.findIndex((row) => row.some((a) => a.id === focus)) : -1;
  useEffect(() => {
    if (!focus) return;
    const timer = setTimeout(() => navigation.setParams({ focus: undefined }), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [focus, navigation]);
  useEffect(() => {
    if (focusIndex >= 0) listRef.current?.scrollToIndex({ index: focusIndex, viewPosition: 0.3, animated: !reduceMotion });
  }, [focus, focusIndex, reduceMotion]);
  const doneCount = due.filter((a) => isHit(L(a.id, today))).length;
  // The routines with a step due today and not logged yet (TR-94): each is offered above the list. With no routine,
  // or none with anything left, nothing is drawn and the screen is as it was.
  const toStart = useMemo(() => todayEntries(routines, activities, today, L), [routines, activities, today, L]);
  /** Archived activities are gone from Today: with only those, the screen is empty, not a free day. */
  const hasActive = activities.some((a) => !a.archived);
  // What is paused today (TR-167). With everything paused there is no free day to speak of: the card takes its place.
  const paused = useMemo(() => pausesByTime(activities, today).now, [activities, today]);
  const running = activities.filter((a) => !a.archived && inWindow(a, today));
  const allPaused = running.length > 0 && running.every((a) => isPaused(a, today));
  const pausedCard = paused.length > 0 && <PausedCard groups={paused} active={activities.filter((a) => !a.archived).length} all={allPaused} />;
  // One reminder at a time that comes far from when its activity is logged (TR-171), over all of them, not one area's.
  const offer = useMemo(() => hourOffer(activities, hours, { morningSummary, morningTime, routines }), [activities, hours, morningSummary, morningTime, routines]);
  const upcoming = useMemo(
    () =>
      shown
        .filter((a) => !a.archived && !isDue(a, today, L))
        .map((a) => ({ a, d: nextDue(a, today, L) }))
        .filter((x): x is { a: Activity; d: string } => !!x.d && daysBetween(today, x.d) <= 7)
        .sort((x, y) => daysBetween(y.d, x.d)),
    [shown, today, L],
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top']}>
      {/* The value and skip sheets are opened from inside each row, so React Native counts their taps as
          taps in this list: with the default ("never") the list took the first tap on "Done" to close the
          decimal pad, and nothing was saved until a second tap. "handled" lets the sheet's buttons answer
          the first tap; a tap on nothing in particular still closes the keyboard. */}
      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={(row) => row[0].id}
        // The rows are not measured until drawn: far down a long list, jump near the row and let the list settle.
        onScrollToIndexFailed={({ index, averageItemLength }) => listRef.current?.scrollToOffset({ offset: index * averageItemLength, animated: !reduceMotion })}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View>
            <View style={styles.headRow}>
              <View style={{ flex: 1 }}>
                <Kicker>{`${t('today.kicker')} · ${weekdayNames()[weekday(today)]}`}</Kicker>
                <Title>{formatDayMonth(today)}</Title>
              </View>
              {due.length > 0 && (
                <Text style={[styles.count, { color: th.muted }]}>{t('today.doneOf', { done: doneCount, total: due.length })}</Text>
              )}
            </View>
            <AreaFilter />
            {due.length > 0 ? (
              <>
                <View style={styles.barWrap}>
                  <Bar pct={due.length ? (doneCount / due.length) * 100 : 0} height={4} solid />
                </View>
                {/* The blocks layout's ring of the day, as the canvas draws it under the bar: how many are done, of
                    how many. The line above already says it in words, so a screen reader skips the ring (TR-98). */}
                {blocks && (
                  <View style={styles.dayRing} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                    <Ring pct={(doneCount / due.length) * 100} size={DAY_RING.size} stroke={DAY_RING.stroke} radius={DAY_RING.radius}>
                      <Text style={[styles.ringDone, { color: th.text }]}>
                        {doneCount}
                        <Text style={[styles.ringTotal, { color: th.subtle }]}>{`/${due.length}`}</Text>
                      </Text>
                      <Text style={[styles.ringWord, { color: th.subtle }]}>{t('today.doneWord')}</Text>
                    </Ring>
                  </View>
                )}
                {toStart.map((entry) => <RoutineEntry key={entry.routine.id} entry={entry} />)}
              </>
            ) : allPaused ? (
              pausedCard
            ) : hasActive ? (
              <Card style={{ marginTop: space[8] }}>
                <Eyebrow>{area ? t(`areas.${area}`) : t('today.freeDay')}</Eyebrow>
                <Text style={[styles.freeTitle, { color: th.text }]}>{area ? t('areas.nothingToday', { area: t(`areas.${area}`) }) : t('today.freeDayBody')}</Text>
                {upcoming[0] && <Text style={{ color: th.muted }}>{t('today.nextIs', { name: upcoming[0].a.name, when: formatRelativeDay(upcoming[0].d, today) })}</Text>}
              </Card>
            ) : (
              // No activity yet, or only archived ones: a message on the ground, not a card. Framed, the one line
              // read as a button that did nothing (TR-154). Creating an activity is the + in the tab bar.
              <View style={styles.empty}>
                <Eyebrow>{t('app.name')}</Eyebrow>
                <Text style={[styles.freeTitle, { color: th.text }]}>{t('today.emptyTitle')}</Text>
              </View>
            )}
            {timer && <TimerEntry key={timer.activityId} timer={timer} />}
          </View>
        }
        renderItem={({ item: row }) =>
          blocks ? (
            <View style={styles.tileRow}>
              {row.map((a) => <ActivityRow key={a.id} a={a} today={today} highlighted={a.id === focus} layout="blocks" />)}
              {/* A last tile on its own keeps its half of the row, as in the canvas's grid. */}
              {row.length < TILES_ACROSS && <View style={styles.tileSpace} />}
            </View>
          ) : (
            <ActivityRow a={row[0]} today={today} highlighted={row[0].id === focus} layout="list" />
          )
        }
        ListFooterComponent={
          <>
            {due.length > 0 && !hintDismissed && (
              <View style={styles.hint}>
                <UIIcon name="info" color={th.faint} size={13} />
                {/* A tile has no swipe: its hint names the two words under its check instead. */}
                <Text style={[styles.hintText, { color: th.faint }]}>{blocks ? t('today.hintBlocks', { min: t('today.minShort'), skip: t('today.skip') }) : t('today.hint')}</Text>
                {/* A 13-point glyph: its taps reach 16 around it, over 44, inside the hint's margins (TR-75). Pressed or
                    hovered it turns the accent text, as a control that is only a glyph or words does (TR-150). */}
                <Pressable onPress={appStore.dismissHint} hitSlop={16} accessibilityRole="button" accessibilityLabel={t('today.hintClose')} {...hintUi.handlers} style={hintUi.focused && focusRing(th)}>
                  <UIIcon name="close" color={stateInk(th, th.faint, hintUi)} size={13} />
                </Pressable>
              </View>
            )}
            {!allPaused && pausedCard}
            {offer && <HourCard offer={offer} />}
            <View style={{ marginTop: space[8] }}>
            {upcoming.length > 0 && <Eyebrow>{t('today.comingUp')}</Eyebrow>}
            {upcoming.map(({ a, d }) => <UpcomingRow key={a.id} a={a} d={d} today={today} />)}
            </View>
            {/* "Mood and sleep", only with Settings' switch on (TR-95): last on the screen, under "Coming up". It is
                not an activity, so it is in no count above: not in what is due, nor in "N of M done". */}
            {wellness && (
              <View style={{ marginTop: space[8] }}>
                <Eyebrow>{t('wellness.title')}</Eyebrow>
                <WellnessPicker date={today} ground={th.bg} />
              </View>
            )}
            {/* The banner (TR-165): after everything Today lists, never between rows, and no space until an ad has
                loaded, so no row moves under a finger. Not while a reminder opened Today (src/ads/policy.ts). */}
            {hasActive && <AdSlot placement="today" />}
          </>
        }
      />
      <ToastHost />
    </SafeAreaView>
  );
}

/**
 * What is paused today and until when, each pause with "Resume" (TR-167): under the list, or in place of the free day
 * when nothing is left to do because everything is paused.
 */
function PausedCard({ groups, active, all }: { groups: PauseGroup[]; active: number; all: boolean }) {
  const th = useTheme();
  const resume = (g: PauseGroup) => {
    appStore.resumeActivities(g.activities.map((a) => a.id));
    showToast(t('pauses.resumed'));
  };
  return (
    <Card style={{ marginTop: space[8] }}>
      <Eyebrow>{t('pauses.now')}</Eyebrow>
      {all && <Text style={[styles.freeTitle, { color: th.text }]}>{t('pauses.allPaused')}</Text>}
      {groups.map((g) => {
        const names = pauseNames(g.activities, active);
        return (
          <View key={`${g.pause.from}|${g.pause.to}`} style={styles.pausedRow}>
            <Text style={[styles.pausedText, { color: th.muted }]}>
              <Text style={{ color: th.text }}>{names}</Text>
              {` · ${pauseUntil(g.pause)}`}
            </Text>
            <TextLink testID={`today-resume-${g.pause.from}`} label={t('pauses.resume')} accessibilityLabel={t('pauses.resumeLabel', { names })} color={th.accent} onPress={() => resume(g)} style={styles.pausedAction} />
          </View>
        );
      })}
    </Card>
  );
}

/**
 * A reminder that comes far from when its activity is usually logged (TR-171), with the time it could come at instead.
 * It changes only with "Move"; "Not now" puts the offer away.
 */
function HourCard({ offer: { activity, usual, from, to } }: { offer: HourOffer }) {
  const th = useTheme();
  const move = () => {
    appStore.moveReminder(activity.id, to);
    showToast(t('hours.moved', { time: to }));
  };
  return (
    <Card style={{ marginTop: space[8] }}>
      <Eyebrow>{t('editor.reminder')}</Eyebrow>
      <Text style={[styles.hourText, { color: th.muted }]}>{t('hours.offer', { name: activity.name, usual, from })}</Text>
      <View style={styles.hourActions}>
        <TextLink testID="hour-move" label={t('hours.move', { time: to })} color={th.accent} onPress={move} style={styles.pausedAction} />
        <TextLink testID="hour-keep" label={t('hours.keep')} color={th.muted} onPress={() => appStore.declineHour(activity.id, to)} style={styles.pausedAction} />
      </View>
    </Card>
  );
}

/**
 * A routine to start (TR-94): "Start Morning · 3 steps · 25 min", what is left of it today. A tap opens its run, full
 * screen. The canvas draws no routines: it is an action, so it takes a primary button's accent line and tints, on a
 * row of Today's shape.
 */
function RoutineEntry({ entry }: { entry: TodayEntry }) {
  const th = useTheme();
  const router = useRouter();
  const ui = usePressState();
  const title = t('routines.start', { name: entry.routine.name });
  return (
    <Pressable
      testID={`routine-${entry.routine.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${routineDetail(entry.steps, entry.minutes, ', ')}`}
      // navigate, not push: the second tap of a double tap finds the run open and opens no second one under it.
      onPress={() => router.navigate({ pathname: '/run', params: { id: entry.routine.id } })}
      {...ui.handlers}
      style={[styles.routine, { borderColor: th.accentLine, backgroundColor: stateFill(th, 'primary', ui) }, ui.focused && focusRing(th)]}>
      <UIIcon name="play" color={th.accentText} size={15} />
      <Text style={[styles.routineName, { color: th.text }]}>
        {title}
        <Text style={[styles.routineDetail, { color: th.subtle }]}>{` · ${routineDetail(entry.steps, entry.minutes)}`}</Text>
      </Text>
      <UIIcon name="forward" color={th.faint} size={13} />
    </Pressable>
  );
}

/**
 * The timer that is on (TR-168), with the time left, over the list: a tap opens it. It draws itself again each second,
 * and the rest of Today stays as it is.
 */
function TimerEntry({ timer }: { timer: ActivityTimer }) {
  const th = useTheme();
  const router = useRouter();
  const ui = usePressState();
  const activity = useActivity(timer.activityId);
  const [now, setNow] = useState(() => Date.now());
  const counting = counts(timer, now);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  if (!activity) return null;
  const line = t(counting ? 'timer.left' : 'timer.stopped', { time: clock(timeLeft(timer, now)) });
  return (
    <Pressable
      testID="today-timer"
      accessibilityRole="button"
      accessibilityLabel={`${activity.name}, ${line}`}
      onPress={() => router.navigate({ pathname: '/timer', params: { activity: activity.id } })}
      {...ui.handlers}
      style={[styles.routine, { borderColor: th.accentLine, backgroundColor: stateFill(th, 'primary', ui) }, ui.focused && focusRing(th)]}>
      <UIIcon name="timer" color={th.accentText} size={15} />
      <Text style={[styles.routineName, { color: th.text }]}>
        {activity.name}
        <Text style={[styles.routineDetail, { color: th.subtle }]}>{` · ${line}`}</Text>
      </Text>
      <UIIcon name="forward" color={th.faint} size={13} />
    </Pressable>
  );
}

/**
 * A row of "Coming up": a tap opens the activity's editor. Pressed or hovered it takes a secondary control's tint,
 * which the canvas leaves out; keyboard focus rings it inside, as a row it is (TR-150).
 */
function UpcomingRow({ a, d, today }: { a: Activity; d: string; today: string }) {
  const th = useTheme();
  const ui = usePressState();
  return (
    // asChild renders a Slot, which rejects an array style on its child.
    <Link href={{ pathname: '/editor', params: { id: a.id } }} asChild>
      <Pressable
        style={StyleSheet.flatten([styles.upRow, { borderBottomColor: th.line, backgroundColor: stateFill(th, 'secondary', ui) }, ui.focused && focusRing(th, true)])}
        accessibilityRole="button"
        {...ui.handlers}>
        <ActivityIcon name={a.icon} color={activityColor(a.color, th)} size={16} />
        <Text style={[styles.upName, { color: th.text }]}>{a.name}</Text>
        <Text style={[styles.upWhen, { color: th.muted }]}>{formatRelativeDay(d, today)}</Text>
      </Pressable>
    </Link>
  );
}

/** Frequency, the minimum and any pending run, joined the way the design writes the sub-line. */
function subtitle(a: Activity, today: string, L: LogLookup, logged: boolean): string {
  const f = a.freq;
  const bits: string[] = [];
  if (f.type === 'cycle') bits.push(t('today.cycleToday', { step: cycleStep(a, today, L)?.label ?? '', n: f.steps?.length ?? 0 }));
  else if (f.type === 'perWeek') bits.push(t('today.thisWeek', { done: doneThisWeek(a, today, L), times: f.times ?? 1 }));
  else bits.push(freqLabel(f));
  if (a.end) bits.push(t('today.until', { date: formatShortDate(a.end) }));
  const since = pendingSince(a, today, L);
  if (since) bits.push(daysBetween(since, today) === 1 ? t('today.pendingSinceYesterday') : t('today.pendingSince', { day: Number(since.slice(-2)) }));
  if (a.minimal && !logged) bits.push(t('today.minPrefix', { text: a.minimal }));
  return bits.join(' · ');
}

/**
 * A skipped row says when the next one is due, never "streak lost" (TR-128, TR-42): "the next one is
 * Thursday 27". "Times a week" has no set day while its week has room, so the user picks it. Null with
 * nothing ahead (the activity ends today).
 */
function skippedNext(a: Activity, today: string, L: LogLookup): string | null {
  const next = nextDue(a, today, L);
  if (next && a.freq.type === 'perWeek' && startOfWeek(next) === startOfWeek(today)) return t('today.skippedNextFlex');
  return next ? t('today.skippedNext', { when: formatRelativeDay(next, today) }) : null;
}

/** A skipped row's line: when the next one is due, then how to undo ("the next one is Thursday 27 · tap the circle to undo"). */
function skippedSubtitle(next: string | null): string {
  return [next, t('today.skippedUndo')].filter(Boolean).join(' · ');
}

/**
 * What a screen reader reads on a row (TR-75): the name and the line under it, each " · " a pause. The state's chip is
 * left to the check, read just before the row, whose label says it ("Walk: minimum, tap to mark as done"): read on the
 * row too, the state came twice. So is a skipped row's "tap the circle to undo": the check already says how to undo
 * ("Walk: skipped, tap to undo"), and it asked a screen-reader user to tap a circle, so the row reads only when the next
 * one is due (`spoken`). Its label used to be "More options for Walk", which left the line unread.
 */
function rowLabel(name: string, spoken: string): string {
  return [name, ...spoken.split(' · ')].filter(Boolean).join(', ');
}

/**
 * "Min" and "Skip" under a tile's check, as the canvas writes them: words alone, which turn the accent text pressed or
 * hovered as every control that is only words does (TR-150). The two share the tile's width, each taking taps over its
 * half and 44 points of height, with its word toward the middle (TR-75, TR-98).
 */
function TileAction({ label, accessibilityLabel, color, side, onPress, testID }: { label: string; accessibilityLabel: string; color: string; side: 'left' | 'right'; onPress: () => void; testID: string }) {
  const th = useTheme();
  const ui = usePressState();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} {...ui.handlers} style={[styles.tileAction, side === 'left' ? styles.tileActionLeft : styles.tileActionRight, ui.focused && focusRing(th, true)]}>
      <Text style={[styles.tileActionText, { color: stateInk(th, color, ui) }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * An activity due today: a row of the list, or a tile of the blocks layout (TR-98, canvas 1f). Both do the same things
 * with the same handlers: the check (a tap for done, or the value sheet; a hold for the minimum), the name and its
 * line (the menu: the minimum, skip, edit), and the sheets they open. A row also takes the swipe that skips; a tile
 * writes "Min" and "Skip" under its check instead, as the canvas does.
 */
function ActivityRow({ a, today, highlighted, layout }: { a: Activity; today: string; highlighted: boolean; layout: TodayLayout }) {
  const th = useTheme();
  const router = useRouter();
  const L = useLogLookup();
  const log = useLog(a.id, today);
  const st = log?.state ?? null;
  const color = activityColor(a.color, th);
  const [sheet, setSheet] = useState<SheetMode>(null);
  const [tx] = useState(() => new Animated.Value(0));
  const [checkScale] = useState(() => new Animated.Value(1));
  const reduceMotion = useReduceMotion();
  // Keyboard focus rings the check and the name inside, since the row clips (TR-150).
  const checkUi = usePressState();
  const menuUi = usePressState();
  const hit = st === 'done' || st === 'min';
  /** An activity logged in minutes can be timed (TR-168). */
  const openTimer = a.record === 'minutes' ? () => router.navigate({ pathname: '/timer', params: { activity: a.id } }) : undefined;

  const pan = useMemo(() => {
    // The row springs back once let go; under Reduce Motion it is put back at once (TR-75).
    const back = () => (reduceMotion ? tx.setValue(0) : Animated.spring(tx, { toValue: 0, useNativeDriver: true }).start());
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) => tx.setValue(Math.max(-110, Math.min(0, g.dx))),
      onPanResponderRelease: (_, g) => {
        back();
        if (g.dx < -70) setSheet('skip');
      },
      onPanResponderTerminate: back,
    });
  }, [tx, setSheet, reduceMotion]);

  /**
   * Done or the minimum, from the check, the menu or the value sheet: the canvas's pop and a light tap
   * (TR-40). Called by the handlers that log, not from an effect, so a Month edit of today stays quiet.
   * Under Reduce Motion there is only the tap.
   */
  const celebrate = () => {
    haptic.done();
    if (!reduceMotion) pop(checkScale);
  };
  const tap = () => {
    if (st === 'done' || st === 'skip') return appStore.setLog(a.id, today, null);
    if (a.record !== 'check' && st !== 'min') return setSheet('value');
    appStore.setLog(a.id, today, 'done', { value: log?.value ?? null });
    celebrate();
    track('complete', { type: a.freq.type });
  };
  const minimum = () => { appStore.setLog(a.id, today, 'min', { value: log?.value ?? null }); celebrate(); track('minimum', { type: a.freq.type }); };

  // The four check states the canvas draws: filled, bottom half, dashed, outlined.
  const check =
    st === 'done' ? { backgroundColor: color, borderColor: color }
    : st === 'min' ? { backgroundColor: 'transparent', borderColor: color }
    : st === 'skip' ? { backgroundColor: 'transparent', borderColor: th.faint, borderStyle: 'dashed' as const }
    : { backgroundColor: 'transparent', borderColor: color };
  // A pressed check shrinks (pressScale), which Reduce Motion turns off: under it a press showed nothing. Under Reduce
  // Motion its circle takes a secondary control's pressed tint instead, mixed into the hue of a done check; without
  // Reduce Motion nothing changes (TR-150, TR-75).
  const pressedTint = reduceMotion ? stateFill(th, 'secondary', { pressed: checkUi.pressed }, st === 'done' ? { ground: color } : {}) : undefined;
  const tag = st ? t(`states.${st}`) : '';
  const next = st === 'skip' ? skippedNext(a, today, L) : null;
  // A day the app logged from the phone's health store says so first, where the line is never cut (TR-101).
  const line = st === 'skip' ? skippedSubtitle(next) : [healthOrigin(log, Platform.OS), subtitle(a, today, L, !!st)].filter(Boolean).join(' · ');
  // Opaque: the swipe-to-skip label sits behind this row. A skipped row used to fade as a whole, which let "SKIP" show
  // through; now its ground is the faded colour, still opaque, and only its contents fade. The row a tapped reminder
  // points out (TR-152) takes the canvas's chosen look in its own colour: the whole colour on the border, 12 % of it on
  // the ground.
  const ground = highlighted ? mix(th.bg, color, 0.12) : hit ? mix(th.bg, color, 0.06) : st === 'skip' ? mix(th.surface2, th.bg, SKIPPED) : th.bg;

  const blocks = layout === 'blocks';
  // The check, the same in a row and in a tile, where the canvas draws it 44 across.
  const checkButton = (
    <Pressable
      testID={`check-${a.id}`}
      accessibilityRole="button"
      accessibilityLabel={t(CHECK_LABEL[st ?? 'none'], { name: a.name })}
      accessibilityActions={[{ name: 'minimum', label: t('today.didMinimum') }, { name: 'skip', label: t('today.skip') }]}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'minimum' ? minimum() : setSheet('skip'))}
      onPress={tap}
      onLongPress={minimum}
      delayLongPress={450}
      {...checkUi.handlers}
      style={({ pressed }) => [styles.checkHit, blocks && styles.tileCheckHit, st === 'skip' && styles.skipped, pressScale(PRESS_SCALE.check, pressed, reduceMotion), checkUi.focused && [styles.checkRing, focusRing(th, true)]]}>
      {/* The circle itself, so it can pop without moving the touch target. */}
      <Animated.View style={[styles.check, blocks && styles.tileCheck, check, !!pressedTint && { backgroundColor: pressedTint }, { transform: [{ scale: checkScale }] }]}>
        {/* The minimum fills the bottom half of the circle. */}
        {st === 'min' && <View style={[styles.checkHalf, { backgroundColor: color }]} />}
        {hit && <UIIcon name="check" color={st === 'done' ? th.onAccent : th.onHalf} size={19} />}
      </Animated.View>
    </Pressable>
  );
  // The sheets a row or a tile opens: the skip sheet or the value sheet, and the menu.
  const sheets = (
    <>
      {(sheet === 'skip' || sheet === 'value') && <LogSheet activity={a} date={today} mode={sheet} visible onClose={() => setSheet(null)} onDone={celebrate} onTimer={openTimer} />}
      <Sheet visible={sheet === 'menu'} onClose={() => setSheet(null)} title={a.name}>
        <Button testID="row-menu-minimum" label={t('today.didMinimum')} variant="secondary" onPress={() => { minimum(); setSheet(null); }} />
        {openTimer && <Button testID="row-menu-timer" label={t('timer.open')} variant="secondary" onPress={() => { setSheet(null); openTimer(); }} />}
        <Button testID="row-menu-skip" label={t('today.skip')} variant="secondary" onPress={() => setSheet('skip')} />
        <Button label={t('today.edit')} variant="ghost" onPress={() => { setSheet(null); router.push({ pathname: '/editor', params: { id: a.id } }); }} />
      </Sheet>
    </>
  );

  if (blocks) {
    // A tile, as the canvas draws it: the name and the line under it, the check, then "Min" and "Skip". Logged, it
    // takes its colour on the border, at 45 %, and at 6 % on the ground; skipped, it fades as a skipped row does;
    // pointed out by a reminder, it takes the whole colour on the border and 12 % of it on the ground, as a row (TR-152).
    const tileGround = highlighted ? mix(th.bg, color, 0.12) : hit ? mix(th.bg, color, 0.06) : th.bg;
    const tileLine = highlighted ? color : hit ? rgba(color, 0.45) : st === 'skip' ? mix(th.bg, th.surface2, SKIPPED) : th.surface2;
    return (
      <View style={[styles.tile, { borderColor: tileLine, backgroundColor: stateFill(th, 'secondary', menuUi, { ground: tileGround }) ?? tileGround }]}>
        <Pressable
          testID={`row-${a.id}`}
          onPress={() => setSheet('menu')}
          accessibilityRole="button"
          accessibilityLabel={rowLabel(a.name, st === 'skip' ? next ?? '' : line)}
          accessibilityHint={t('today.menuHint')}
          {...menuUi.handlers}
          style={[styles.tileHead, st === 'skip' && styles.skipped, menuUi.focused && focusRing(th, true)]}>
          <View style={styles.nameRow}>
            <ActivityIcon name={a.icon} color={color} size={16} />
            <Text style={[styles.tileName, { color: st === 'skip' ? th.subtle : th.text }]} numberOfLines={2}>{a.name}</Text>
          </View>
          {/* As in a row, a skipped tile's line ends with how to undo, so it is never cut off (TR-128). */}
          <Text style={[styles.tileSub, { color: th.subtle }]} numberOfLines={st === 'skip' ? undefined : 3}>
            {line}
          </Text>
        </Pressable>
        {checkButton}
        <View style={[styles.tileActions, st === 'skip' && styles.skipped]}>
          <TileAction testID={`tile-min-${a.id}`} side="left" label={t('today.minShort')} accessibilityLabel={t('today.tileMinimum', { name: a.name })} color={th.subtle} onPress={minimum} />
          <TileAction testID={`tile-skip-${a.id}`} side="right" label={t('today.skip')} accessibilityLabel={t('today.tileSkip', { name: a.name })} color={th.faint} onPress={() => setSheet('skip')} />
        </View>
        {sheets}
      </View>
    );
  }

  return (
    <View style={[styles.rowWrap, { backgroundColor: th.surface2 }]}>
      {/* The swipe's label, drawn under the row and seen only as it slides. A screen reader skips it: it names a gesture
          a screen-reader user does not make, who skips with the check's Skip action or the row's menu (TR-75). */}
      <Text style={[styles.skipHint, { color: th.muted }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{t('today.skip').toUpperCase()}</Text>
      <Animated.View style={{ transform: [{ translateX: tx }] }} {...pan.panHandlers}>
        <View
          style={[
            styles.row,
            // Pressed or hovered, the name and the line (the row's menu) tint the whole row, a secondary control's tint
            // mixed into its ground, so it stays opaque and keeps its look: done, skipped or pointed out (TR-150).
            { borderColor: highlighted ? color : hit ? rgba(color, 0.4) : th.surface2, backgroundColor: stateFill(th, 'secondary', menuUi, { ground }) ?? ground },
          ]}>
          {checkButton}
          <Pressable
            testID={`row-${a.id}`}
            onPress={() => setSheet('menu')}
            accessibilityRole="button"
            accessibilityLabel={rowLabel(a.name, st === 'skip' ? next ?? '' : line)}
            accessibilityHint={t('today.menuHint')}
            {...menuUi.handlers}
            style={[{ flex: 1 }, st === 'skip' && styles.skipped, menuUi.focused && focusRing(th, true)]}>
            <View style={styles.nameRow}>
              <ActivityIcon name={a.icon} color={color} size={15} />
              <Text style={[styles.name, { color: st === 'skip' ? th.subtle : th.text }]} numberOfLines={1}>{a.name}</Text>
              {!!tag && (
                <View style={[styles.tag, { borderColor: rgba(st === 'skip' ? th.muted : color, 0.45) }]}>
                  <Text style={[styles.tagText, { color: st === 'skip' ? th.muted : color }]}>{tag}</Text>
                </View>
              )}
            </View>
            {/* A skipped row's line ends with how to undo, so it wraps as far as the text size needs: at 130 % on a
                360-point phone it takes three lines, and a cap of two cut "undo" off (TR-128, TR-75). */}
            <Text style={[styles.sub, { color: th.subtle }]} numberOfLines={st === 'skip' ? undefined : 2}>
              {line}
            </Text>
          </Pressable>
        </View>
      </Animated.View>
      {sheets}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space[6], paddingBottom: space[12] },
  headRow: { flexDirection: 'row', alignItems: 'baseline', gap: space[4] },
  count: { fontFamily: font.family, fontSize: 11.5 },
  barWrap: { marginTop: space[5], marginBottom: space[6] },
  hint: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, marginTop: space[6] },
  hintText: { flex: 1, fontFamily: font.family, fontSize: font.size.xs, lineHeight: 17 },
  empty: { marginTop: space[8] },
  freeTitle: { fontFamily: font.medium, fontSize: font.size.xl, marginVertical: space[3] },
  rowWrap: { borderRadius: 12, marginBottom: space[3], overflow: 'hidden', justifyContent: 'center' },
  skipHint: { position: 'absolute', right: space[6], fontFamily: font.medium, fontSize: font.size.xs, letterSpacing: trackEm('label', font.size.xs) },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 12 },
  skipped: { opacity: SKIPPED },
  checkHit: { width: CHECK_TARGET, height: CHECK_TARGET, margin: -(CHECK_TARGET - CHECK) / 2, alignItems: 'center', justifyContent: 'center' },
  /** The focus ring round the 48-point target, 2 points out from the 40-point circle. */
  checkRing: { borderRadius: CHECK_TARGET / 2 },
  check: { width: CHECK, height: CHECK, borderRadius: CHECK / 2, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  checkHalf: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { fontFamily: font.medium, fontSize: 13.5, flexShrink: 1 },
  tag: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 2 },
  tagText: { fontFamily: font.medium, fontSize: 9 },
  sub: { fontFamily: font.family, fontSize: 11, marginTop: 3 },
  // The blocks layout (TR-98), in the canvas's measures: the ring 24 under the bar (the bar's own margin and this one)
  // and 18 over the tiles, which are 10 apart, each 12 round with 10 of padding at its sides.
  dayRing: { alignItems: 'center', marginTop: 24 - space[6], marginBottom: 18 },
  ringDone: { fontFamily: font.medium, fontSize: 26 },
  ringTotal: { fontFamily: font.medium, fontSize: 15 },
  ringWord: { fontFamily: font.family, fontSize: 10 },
  tileRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  // The empty half beside a last tile on its own. A view that shares a row starts from its line and its padding and
  // the room left is then split evenly, so an empty half with neither left that tile 11 points wider than the tiles
  // above it (iOS 26.5 simulator, 2026-12-02). It keeps a tile's sides, drawing nothing.
  tileSpace: { flex: 1, paddingHorizontal: TILE_PAD + TILE_LINE },
  tile: { flex: 1, borderWidth: TILE_LINE, borderRadius: 12, paddingHorizontal: TILE_PAD, overflow: 'hidden' },
  // The name and its line take the tile's top, its padding included, and grow, so the checks of a row of tiles line up.
  tileHead: { flexGrow: 1, paddingTop: 12, paddingBottom: 9 },
  tileName: { flex: 1, fontFamily: font.medium, fontSize: 12, lineHeight: 15.6 },
  tileSub: { fontFamily: font.family, fontSize: font.size.meta, marginTop: 9 },
  // A 44-point circle in the tile's middle; its target is the row's 48, 2 past it on each side.
  tileCheckHit: { alignSelf: 'center', margin: -(CHECK_TARGET - TILE_CHECK) / 2 },
  tileCheck: { width: TILE_CHECK, height: TILE_CHECK, borderRadius: TILE_CHECK / 2 },
  // "Min" and "Skip", 10 apart in the canvas: each takes its half of the tile and 44 points of height, starting
  // under the check's own target, so the tile ends about 12 points lower than the canvas draws it (TR-75).
  tileActions: { flexDirection: 'row', marginTop: (CHECK_TARGET - TILE_CHECK) / 2 },
  tileAction: { flex: 1, minHeight: TOUCH, justifyContent: 'center' },
  tileActionLeft: { alignItems: 'flex-end', paddingRight: 5 },
  tileActionRight: { alignItems: 'flex-start', paddingLeft: 5 },
  tileActionText: { fontFamily: font.medium, fontSize: font.size.meta },
  // A row of Today's shape and radius, with the least height of a touch target.
  routine: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: TOUCH, borderWidth: 1, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 12, marginBottom: space[3] },
  routineName: { flex: 1, fontFamily: font.medium, fontSize: 13.5 },
  routineDetail: { fontFamily: font.family, fontSize: 11 },
  pausedRow: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  pausedText: { flex: 1, fontFamily: font.family, fontSize: font.size.sm },
  pausedAction: { minHeight: TOUCH, justifyContent: 'center' },
  hourText: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19 },
  hourActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space[8] },
  upRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: space[4], borderBottomWidth: 1 },
  upName: { flex: 1, fontFamily: font.medium, fontSize: font.size.sm },
  upWhen: { fontFamily: font.family, fontSize: font.size.xs },
});
