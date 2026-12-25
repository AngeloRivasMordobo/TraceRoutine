import { useLocalSearchParams, useNavigation, useRouter, type NativeStackNavigationProp } from 'expo-router';
import { track } from '@/src/analytics';
import { AREAS } from '@/src/areas/areas';
import { FAMILY } from '@/src/family/catalogue';
import { showsOpenIn } from '@/src/family/client';
import { linkedUrl, originApp, readHabitLink, readOrigin } from '@/src/family/links';
import { openOrigin, sendLinkedBack, useInstalled } from '@/src/family/native';
import { heldElsewhere, holdDraft, type Draft } from '@/src/navigation/links';
import { readTime } from '@/src/reminders/planner';
import { offerReminders } from '@/src/reminders/service';
import { editorVariant, type EditorVariant } from '@/src/store/experiments';
import { proAccess } from '@/src/store/entitlements';
import { frequencyHelp, isActive, passesActiveLimit, proRoute, warnsAtLimitOnOpen, type LimitRoute } from '@/src/store/limits';
import { fitNotice, templateActivities, templateFit, TEMPLATES, type Template } from '@/src/templates';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, type Insets, type LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  activePreset,
  applyPreset,
  daysInMonth,
  makeKey,
  monthRange,
  parseKey,
  PRESET_IDS,
  weekday,
  type Activity,
  type FamilyOrigin,
  type FrequencyRule,
  type FrequencyType,
  type RecordType,
} from '@/src/engine';
import { formatMonthYear, formatRelativeDay, LANGS, localizedCycleSteps, t, tCount, weekdayLetters, weekdayNames } from '@/src/i18n';
import { appStore, newId, useActivity, useAppStore, useLogLookup, usePro } from '@/src/store/appStore';
import { Button, Seg, ToastHost } from '@/src/ui/components';
import { Chip, ErrorText, FieldLabel, Help, Input, Sheet, Stepper, Toggle } from '@/src/ui/controls';
import { CycleStepChips } from '@/src/ui/editor/CycleStepChips';
import { WEEK_ORDER, WeekdayButton } from '@/src/ui/editor/WeekdayButton';
import { addCycleStep, anchorExamples, applyDuration, applyHabitLink, cycleLegend, DRAFT_ERROR_TEXT, editorHome, firstError, holdBack, holdStep, holdUnsaved, minimalSuggestions, moveCycleStep, newDraft, offScheduleDays, previewSummary, removeCycleStep, toggleWeekday, validateDraft, withType, type DraftError } from '@/src/ui/editor/editorModel';
import { SentenceEditor } from '@/src/ui/editor/SentenceEditor';
import { SENTENCE_ERRORS } from '@/src/ui/editor/sentenceModel';
import { haptic } from '@/src/ui/haptics';
import { HealthSection } from '@/src/ui/health/HealthSection';
import { ActivityIcon, ICON_KEYS } from '@/src/ui/icons';
import { shiftMonth } from '@/src/ui/month/gridModel';
import { alertActiveLimit } from '@/src/ui/limitAlert';
import { useReduceMotion } from '@/src/ui/motion';
import { usePressState } from '@/src/ui/states';
import { templatesFlow, useTemplatesFlow, type Pane } from '@/src/ui/templates/flow';
import { TemplateGallery, TemplateReview } from '@/src/ui/templates/TemplatesPane';
import { TimeField } from '@/src/ui/TimeField';
import { useTheme } from '@/src/ui/theme';
import { showToast, tellScreenReader } from '@/src/ui/toast';
import { ACTIVITY_COLOR_KEYS, accentRamp, focusRing, font, mix, radius, space, stateFill, TEXT_SCALE, TOUCH } from '@/src/ui/tokens';

/**
 * iOS: how long after a cycle's step is dropped a pull on the sheet is still put down to the drag. The sheet can take
 * the touch from a drag that runs downwards, and it reports the pull only once the finger lifts.
 */
const STEP_DRAG_GRACE_MS = 2000;
/**
 * iOS: the dates are typed as YYYY-MM-DD, so the number keyboard with the hyphen, and no autocorrect or
 * predictions ("I", "The" over a date). Android keeps the keyboard that is live on Google Play.
 */
const dateKeyboard = () => (Platform.OS === 'ios' ? ({ keyboardType: 'numbers-and-punctuation', autoCorrect: false, spellCheck: false } as const) : {});
/**
 * A colour ring is 37 across and 5.6 from the next one: its taps reach 4 past it, but toward a neighbour only halfway
 * across the gap, so no two rings share a point. Where two slops overlapped, the later ring took the tap (TR-75).
 */
const swatchSlop = (i: number, count: number) => ({ top: 4, bottom: 4, left: i === 0 ? 4 : space[2] / 2, right: i === count - 1 ? 4 : space[2] / 2 });
/**
 * The preview's arrows are 26 across and 8.4 apart: each takes taps over 44 points except toward the other, where it
 * stops halfway. With 9 on both sides, "Next month" took the whole gap and the edge of "Previous month" (TR-148).
 */
const PREVIEW_ARROW = 26;
const ARROW_SLOP = (TOUCH - PREVIEW_ARROW) / 2;
const PREV_SLOP = { top: ARROW_SLOP, bottom: ARROW_SLOP, left: ARROW_SLOP, right: space[3] / 2 };
const NEXT_SLOP = { top: ARROW_SLOP, bottom: ARROW_SLOP, left: space[3] / 2, right: ARROW_SLOP };

/**
 * Activity editor (TR-31 … TR-38). Everything the preview shows comes from the engine.
 *
 * What "+" opens has two tabs where templates may show (TR-93, a Pro feature: `proAccess`): "New", this form, and
 * "Templates", a gallery whose templates each create several activities at once. A template is reviewed before
 * anything is saved, and each of its activities can be opened in this same form to be changed; the form then edits
 * that activity instead of the new one (`part`), and its button goes back to the review. An edit, and the first
 * activity's editor, have no tabs.
 */
export default function EditorScreen() {
  // A link's query comes in as these params: TR-144's name, icon, color, preset and end, and the Trace family's ref, v,
  // days, time and from (docs/trace-family-v1.md §2, read by `readHabitLink`).
  const params = useLocalSearchParams<{ id?: string; first?: string; preset?: string; icon?: string; color?: string; name?: string; end?: string; ref?: string; v?: string; days?: string; time?: string; from?: string }>();
  // traceroutine://new while a new activity's editor is open (the "+"'s or the first activity's) comes to this same
  // screen: expo-router keeps it and swaps its params for the link's. The editor stays what it opened as, so the first
  // activity's arrow, and Android's Discard, still go back to the first-activity screen (TR-159), and its Create still
  // counts as the first activity. Over an edit the link opens a new editor on top (editorScreenId); one that did
  // reach an edit would still leave it an edit, never a create that takes the edited activity's id and history (TR-144).
  const [opened] = useState(params);
  const { id, first: firstParam, preset: presetParam, icon, color: colorParam, end: endParam } = opened;
  const existing = useActivity(id);
  // traceroutine://item/<id> (docs/trace-family-v1.md §2) opens an activity's editor by its id. One the app does not
  // have (deleted since, or never on this phone) closes the editor onto the tabs, the app's first screen, rather than
  // open a new activity's form; decided as the editor opens, so a Delete here is not taken for it.
  const [unknownId] = useState(() => !!id && !appStore.getState().activities.some((a) => a.id === id));
  const today = useAppStore((s) => s.today);
  const lang = useAppStore((s) => s.lang);
  const activities = useAppStore((s) => s.activities);
  const logs = useAppStore((s) => s.logs);
  const L = useLogLookup();
  const router = useRouter();
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const th = useTheme();
  const reduceMotion = useReduceMotion();

  // The tabs (TR-93): with Pro, both; without it, on Android "Templates" carries the Pro tag and leads to Settings, and
  // on iOS, which sells nothing, there are none and the screen is the editor as it was. Never on an edit (which has an
  // id) nor on the first activity's editor, a guided step of its own.
  usePro(); // bought or ended while the editor is open: the tabs and the health section follow
  const access = proAccess(Platform.OS);
  const tabbed = !id && firstParam !== '1' && access !== 'hidden';
  const flow = useTemplatesFlow();
  const pane: Pane = tabbed && access === 'open' ? flow.pane : 'new';
  /** The template being reviewed, and the one of its activities open in this form. */
  const review = tabbed && access === 'open' ? flow.review : null;
  const part = review?.part ?? null;
  // The new-activity screen is one at a time: it starts over as it closes.
  useEffect(() => (tabbed ? () => templatesFlow.reset() : undefined), [tabbed]);

  const [own, setOwn] = useState<Activity>(() => {
    if (existing) {
      // A reminder not written "HH:MM" ("7:30" in a hand-edited backup) opens as the time its field shows, so Save
      // keeps that time instead of refusing it; one that says no time stays as it is, and its error says so (TR-107).
      const time = existing.reminder ? readTime(existing.reminder) : null;
      return time && time !== existing.reminder ? { ...existing, reminder: time } : existing;
    }
    let d = newDraft(newId(), today);
    if (presetParam) d = { ...d, freq: applyPreset(d.freq, presetParam as Parameters<typeof applyPreset>[1], { cycleSteps: localizedCycleSteps(lang) }) };
    if (icon) d = { ...d, icon };
    if (colorParam) d = { ...d, color: colorParam };
    if (endParam === '21d') d = { ...d, end: applyDuration(today, '21d') };
    // The name (trimmed and cut to the field's 30 characters), and with the family contract the weekdays, the
    // reminder's time and the app that asked for it (docs/trace-family-v1.md §2). Nothing is saved until Create.
    return applyHabitLink(d, readHabitLink(opened));
  });
  const [ownTouched, setOwnTouched] = useState(false);
  /** What the form edits: this screen's own activity, or the template's activity opened in it. */
  const draft = part ? part.draft : own;
  /** Whether closing the screen would lose something: a change to its own activity, or to one of a template's. */
  const touched = ownTouched || !!review?.edited || !!part?.touched;
  // The errors, and a step's name being typed, belong to the activity in the form: each is kept with that activity's id,
  // so neither shows on another one when the form changes hands (TR-93).
  const [erring, setErring] = useState<string | null>(null);
  /** Whether Create (or Done) was tapped on this activity with something wrong: its errors show from then on. */
  const showErrors = erring === draft.id;
  // The conversational editor (TR-98, canvas 1h) is an experiment no store build shows: a new activity opens in it only
  // where the flag says so (src/store/experiments.ts), under a switch that goes back to the form. The draft is this
  // screen's whichever of the two shows it, so the switch keeps it, and Create validates and saves it the one way.
  const [experiment] = useState(() => !existing && editorVariant() === 'conversation');
  const [variant, setVariant] = useState<EditorVariant>(experiment ? 'conversation' : 'form');
  /** Whether the sentence is on screen: never for one of a template's activities, which opens in the form as an edit does (TR-93). */
  const sentence = variant === 'conversation' && !part;
  const [typedStep, setTypedStep] = useState({ id: draft.id, text: '' });
  const stepInput = typedStep.id === draft.id ? typedStep.text : '';
  const setStepInput = (text: string) => setTypedStep({ id: draft.id, text });
  // A cycle's step held to be dragged (TR-137): the form does not scroll under it, and on iOS the sheet holds on.
  const [draggingStep, setDraggingStep] = useState(false);
  const stepDragged = useRef({ now: false, endedAt: 0 });
  const onStepDrag = (on: boolean) => {
    stepDragged.current = { now: on, endedAt: on ? 0 : Date.now() };
    setDraggingStep(on);
  };
  const [iconSheet, setIconSheet] = useState(false);
  // The canvas shows eight icons at once; keep the chosen one visible even when it is not one of them.
  const inlineIcons = ICON_KEYS.slice(0, 8);
  const shownIcons = (inlineIcons as readonly string[]).includes(draft.icon) ? inlineIcons : [...ICON_KEYS.slice(0, 7), draft.icon as (typeof ICON_KEYS)[number]];
  const [pm, setPm] = useState(() => ({ y: parseKey(today).y, m: parseKey(today).m }));

  const errors = validateDraft(draft);
  /** The message of the first of these errors the draft has, once Create has been tapped. */
  const err = (...of: DraftError[]) => {
    const e = showErrors ? of.find((x) => errors.includes(x)) : undefined;
    return e ? t(DRAFT_ERROR_TEXT[e]) : null;
  };
  // Where each field that can be wrong sits in the form, so Create can scroll to the first error (TR-132).
  const scrollRef = useRef<ScrollView>(null);
  const [errorY, setErrorY] = useState<Partial<Record<DraftError, number>>>({});
  /**
   * onLayout for the field of these errors, one of the form's own children, so its y is the offset scrollTo takes.
   * The state only changes when the field has moved, so a layout never sets off another render.
   */
  const at = (...keys: DraftError[]) => ({
    onLayout: (e: LayoutChangeEvent) => {
      const y = e.nativeEvent.layout.y;
      setErrorY((was) => (keys.every((k) => was[k] === y) ? was : { ...was, ...Object.fromEntries(keys.map((k) => [k, y])) }));
    },
  });
  const change = (fn: (d: Activity) => Activity) => {
    if (part) return templatesFlow.change(fn);
    setOwn(fn);
    setOwnTouched(true);
  };
  const patch = (p: Partial<Activity>) => change((d) => ({ ...d, ...p }));
  const patchFreq = (fn: (f: FrequencyRule) => FrequencyRule) => change((d) => ({ ...d, freq: fn(d.freq) }));
  const f = draft.freq;
  const n = f.n ?? 2;
  const times = f.times ?? 3;
  // The P/U/L chip is lit for its own steps, in their order, in either language: a step dragged elsewhere turns it off (TR-33, TR-137).
  const preset = activePreset(f, { cycleSteps: LANGS.map((l) => localizedCycleSteps(l)) });
  const isCycle = f.type === 'cycle';
  const ex = anchorExamples(n);
  const letters = weekdayLetters(lang);
  // A screen reader says the day a letter stands for: "M" read as "M" said nothing (TR-75).
  const dayNames = weekdayNames(lang).map((d) => d.charAt(0).toUpperCase() + d.slice(1));
  const anchor = f.anchor ?? 'calendar';
  const freqHelp = frequencyHelp(Platform.OS);
  const suggestions = (draft.minimal ?? '').trim() ? [] : minimalSuggestions(draft.name);

  // The activity's own logs, so an edit previews the days Month will paint (TR-35).
  const summary = previewSummary(draft, pm.y, pm.m, today, L);
  // An edit keeps every log. When the frequency or the dates leave some of them on off days, the editor says how
  // many, under the preview, as it changes: no dialog, and the logs stay as they are (TR-131, TR-38).
  const loggedDates = useMemo(() => (existing ? Object.values(logs).filter((l) => l.activityId === existing.id).map((l) => l.date) : []), [logs, existing]);
  const offSchedule = existing ? offScheduleDays(existing, draft, loggedDates, L) : [];

  // The editor can be the only route in the stack: first-activity replaces into it,
  // and on web it can be opened directly by URL. back() would have nothing to pop.
  // `leaving` marks a close on purpose, which Android's back guard below lets through.
  const leaving = useRef(false);
  const dismiss = useCallback(() => {
    leaving.current = true;
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }, [router]);
  /** A button of the limit alert: close the editor and open where it leads. */
  const leaveTo = useCallback((to: NonNullable<LimitRoute>) => { dismiss(); router.push(to); }, [dismiss, router]);
  /** "You have unsaved changes": Keep editing stays (`keep`), Discard runs `discard`, by default closing the editor. */
  const askDiscard = useCallback((discard: () => void = dismiss, keep?: () => void) => {
    Alert.alert(t('editor.unsaved'), undefined, [
      { text: t('editor.keepEditing'), style: 'cancel', onPress: keep },
      { text: t('editor.discard'), style: 'destructive', onPress: discard },
    ], keep ? { onDismiss: keep } : undefined);
  }, [dismiss]);

  // A link that comes while the app is open closed the editor, changes and all, when it opened a tab: the tabs come up
  // without the navigator's beforeRemove, on both platforms (TR-158). From the first change, the editor holds its
  // changes against links (src/navigation/links.ts, app/+native-intent.tsx): such a link waits for this same question,
  // and only Discard lets it on, once every editor has let its changes go and closed back to the tabs.
  const hold = useMemo<Draft>(
    () => ({
      unsaved: () => !leaving.current,
      ask: () => new Promise<boolean>((answer) => askDiscard(() => answer(true), () => answer(false))),
      discard: () => { leaving.current = true; },
      close: () => navigation.popTo('(tabs)', undefined, { merge: true }),
    }),
    [askDiscard, navigation],
  );
  useEffect(() => (touched ? holdDraft(hold) : undefined), [touched, hold]);

  // iOS presents the editor as a sheet that a swipe down closes, and that swipe threw a draft away without
  // the question the back button asks. Once something has changed, the sheet holds on (it springs back)
  // and the same question appears. Android has no such gesture; its editor is unchanged.
  // While a cycle's step is dragged the sheet holds on too, and a pull that comes from the drag asks nothing (TR-137).
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    navigation.setOptions({ gestureEnabled: !touched && !draggingStep });
    if (!touched) return;
    return navigation.addListener('gestureCancel', () => {
      const drag = stepDragged.current;
      if (drag.now || Date.now() - drag.endedAt < STEP_DRAG_GRACE_MS) return;
      askDiscard();
    });
  }, [navigation, touched, draggingStep, askDiscard]);

  // Android's back button (and its back gesture) closed a changed draft without that question (TR-37). Once something
  // has changed, the editor holds on and asks; Discard, Save, Archive and Delete close it as before. With no screen
  // under the editor (the first activity's, or one a link opened with the app closed), back had nothing to close and
  // sent the app to the background, changes and all (TR-159): it asks there too, and Discard leaves for where the
  // editor belongs. With nothing changed, back does what it did.
  const leaveHome = useCallback(() => {
    leaving.current = true;
    router.replace(editorHome(firstParam === '1'));
  }, [router, firstParam]);
  useEffect(() => {
    if (Platform.OS !== 'android' || !touched) return;
    const stopRemove = navigation.addListener('beforeRemove', holdUnsaved(leaving, askDiscard));
    const back = BackHandler.addEventListener('hardwareBackPress', holdBack(navigation, () => askDiscard(leaveHome)));
    return () => {
      stopRemove();
      back.remove();
    };
  }, [navigation, touched, askDiscard, leaveHome]);

  // A template's review, and the form of one of its activities, are steps inside this screen (TR-93). The arrow goes one
  // step back: from the form to the review, from the review to all the templates, each asking first when it has
  // changes to lose. So does Android's back, which would otherwise close the whole screen: its listener is added after
  // the one above (again whenever that one is), so it hears the press first.
  const partTouched = !!part?.touched;
  const leavePart = useCallback(() => (partTouched ? askDiscard(templatesFlow.drop) : templatesFlow.drop()), [partTouched, askDiscard]);
  const reviewEdited = !!review?.edited;
  const leaveReview = useCallback(() => (reviewEdited ? askDiscard(templatesFlow.close) : templatesFlow.close()), [reviewEdited, askDiscard]);
  const stepBack = part ? leavePart : review && pane === 'templates' ? leaveReview : null;
  useEffect(() => {
    if (Platform.OS !== 'android' || !stepBack) return;
    const back = BackHandler.addEventListener('hardwareBackPress', holdStep(navigation, stepBack));
    return () => back.remove();
  }, [navigation, stepBack, touched]);

  // iOS: at the limit, say so as the editor opens for a new activity, not after the form is filled in.
  // Cancel then closes the editor too, since nothing can be created; Create still checks.
  const warnedAtOpen = useRef(false);
  useEffect(() => {
    if (warnedAtOpen.current) return;
    warnedAtOpen.current = true;
    if (!existing && !unknownId && warnsAtLimitOnOpen(Platform.OS) && passesActiveLimit(activities, draft, today)) alertActiveLimit(leaveTo, dismiss);
  }, [existing, unknownId, activities, draft, today, leaveTo, dismiss]);

  // An item link with an id the app does not have: back to the tabs (see `unknownId`).
  useEffect(() => {
    if (unknownId) dismiss();
  }, [unknownId, dismiss]);

  // traceroutine://item/<id> while an editor with no changes is on top can reach this same screen, its params swapped
  // for the link's (see above and editorScreenId). The editor stays what it opened as, so the activity the link names
  // opens in its place instead of the link doing nothing. An editor with changes asked first (TR-158).
  const linkedId = typeof params.id === 'string' && params.id !== '' ? params.id : undefined;
  useEffect(() => {
    if (!linkedId || linkedId === id) return;
    leaving.current = true;
    router.replace({ pathname: '/editor', params: { id: linkedId } });
  }, [linkedId, id, router]);

  /** After Create: the editor closes and the tabs under it turn to Month; with nothing under it, Month takes its place. */
  const landOnMonth = () => {
    leaving.current = true;
    if (router.canGoBack()) router.dismissTo('/(tabs)/month');
    else router.replace('/(tabs)/month');
  };
  const save = async () => {
    if (errors.length) {
      setErring(draft.id);
      // Create sits at the foot of the form: bring the first error into view, with its label above it.
      const first = firstError(errors);
      // The sentence has a blank for a name and for a frequency. Any other error (a unit, a date, a reminder's time)
      // is in a field only the form has, so the form opens on it (TR-98).
      if (sentence && first && !SENTENCE_ERRORS.includes(first)) setVariant('form');
      const y = first ? errorY[first] : undefined;
      if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 40), animated: !reduceMotion });
      // VoiceOver and TalkBack stay on the button, and neither the scroll nor the words under the field reach them: they
      // are told those words, on every tap, with nothing drawn. 1.0.0's dimmed button had "Add a name to save" read
      // after it (TR-132, TR-75).
      if (first) tellScreenReader(t(DRAFT_ERROR_TEXT[first]));
      return;
    }
    const next = { ...draft, name: draft.name.trim(), unit: draft.unit?.trim() || null, minimal: draft.minimal?.trim() || null, reminder: draft.reminder || null };
    if (part) {
      // One of a template's activities (TR-93): nothing is saved yet. The review takes it as the form has it, and its
      // own Create saves it with the others, where the limit is checked.
      return templatesFlow.keep(next);
    }
    if (passesActiveLimit(activities, next, today)) {
      // iOS v1 sells nothing: the alert states the limit and leads to the activities, with no Pro button (TR-69).
      track('free_limit_reached', { active: activities.filter((a) => isActive(a, today)).length });
      return alertActiveLimit(leaveTo);
    }
    appStore.upsertActivity(next);
    leaving.current = true; // saved: nothing is left to lose, so nothing asks again as the editor closes (TR-158)
    haptic.saved(); // a soft tap as the activity is saved (TR-37)
    // `editor_variant` says which editor it was created in, so the experiment can be read once analytics is on (docs/metrics.md).
    if (!existing) track('create_activity', { type: draft.freq.type, anchor: draft.freq.anchor ?? 'calendar', first_activity: firstParam === '1', editor_variant: variant });
    // A reminder only fires once the system allows notifications: the first time, explain and ask here (TR-58).
    if (draft.reminder) await offerReminders();
    // The same verb from the button to the toast: "Create activity" → "Activity created" (TR-37, TR-132).
    showToast(t(existing ? 'editor.saved' : 'editor.created'));
    // A new activity lands on Month, as the canvas does, wherever the editor was opened from (TR-37); an edit goes back
    // to where it was. Opened over another editor that still has changes (traceroutine://new over an edit, TR-144),
    // Create goes back to that one instead: Month would close it, changes and all.
    if (existing || heldElsewhere(hold)) dismiss();
    else landOnMonth();
    // The way back (docs/trace-family-v1.md §2): an activity created from another Trace app's link hands its id to
    // that app, once, now that it is saved. It brings that app to the front; Cancel, Discard or the limit send nothing.
    if (!existing && next.family) void sendLinkedBack(next.family, next.id);
  };
  // The back arrow (Cancel to a screen reader) leaves as Android's back does (TR-159): back to the screen under the
  // editor, or with nothing under it for where the editor belongs, the first-activity screen for the first activity's,
  // which landed on Today. With changes it asks first, and Discard leaves the same way.
  const close = () => (router.canGoBack() ? dismiss() : leaveHome());
  const cancel = () => (touched ? askDiscard(close) : close());
  const remove = () => {
    Alert.alert(t('editor.deleteConfirm', { name: draft.name }), undefined, [
      { text: t('editor.cancel'), style: 'cancel' },
      { text: t('editor.delete'), style: 'destructive', onPress: () => { appStore.deleteActivity(draft.id); dismiss(); } },
    ]);
  };
  // Bringing an archived activity back is refused at the limit, like creating one (setArchived says so).
  const archive = () => (appStore.setArchived(draft.id, !draft.archived) ? dismiss() : alertActiveLimit(leaveTo));

  /**
   * A tap on a tab (TR-93). Without Pro, "Templates" leads to where Pro is explained (`proRoute`: the Pro screen in a
   * build that sells it, Settings' Pro card in one that does not yet), as "About Pro" does;
   * that closes the editor, so it asks first when the form has changes. Tapped while a template is reviewed, it goes
   * back to all the templates.
   */
  const showPane = (to: Pane) => {
    if (to === 'templates' && access === 'locked') return touched ? askDiscard(() => leaveTo(proRoute(Platform.OS))) : leaveTo(proRoute(Platform.OS));
    if (to === 'templates' && pane === 'templates' && review) return leaveReview();
    templatesFlow.show(to);
  };
  /** A template is chosen: its activities, named in the app's language and starting today, go to the review. */
  const pickTemplate = (template: Template) => templatesFlow.open(template, templateActivities(template, { today, lang, newId }));
  const chosen = review ? review.drafts.filter((_, i) => review.chosen[i]) : [];
  /** How many of the chosen activities the limit of active ones has a place for: all of them, or the review says so. */
  const fit = templateFit(activities, chosen, today);
  /**
   * "Create" in a template's review (TR-93): the chosen activities, saved together, then Month with the toast, as
   * Create does (TR-37). While they do not all fit in the limit the store creates none of them: the review already
   * says how many fit, a screen reader is told so, and with no place left at all the limit's own alert shows the way
   * out (on iOS with no upsell, TR-69). The permission for reminders is offered once, after saving (TR-58).
   */
  const createFromTemplate = async () => {
    if (!review || !chosen.length) return;
    if (!appStore.createActivities(chosen)) {
      track('free_limit_reached', { active: activities.filter((a) => isActive(a, today)).length });
      const notice = fitNotice(fit, chosen.length);
      if (notice) tellScreenReader(notice);
      if (!fit) alertActiveLimit(leaveTo);
      return;
    }
    leaving.current = true; // saved: nothing is left to lose
    haptic.saved();
    for (const a of chosen) track('create_activity', { type: a.freq.type, anchor: a.freq.anchor ?? 'calendar', first_activity: false, template: review.template.id });
    if (chosen.some((a) => a.reminder)) await offerReminders();
    showToast(chosen.length > 1 ? t('templates.created', { n: chosen.length }) : t('editor.created'));
    if (heldElsewhere(hold)) dismiss();
    else landOnMonth();
  };


  if (unknownId) return null; // closing onto the tabs (see `unknownId`)
  const { first } = monthRange(pm.y, pm.m);
  const offset = (weekday(first) + 6) % 7;
  const daysN = daysInMonth(pm.y, pm.m);
  const monthName = formatMonthYear(pm.y, pm.m).split(' ')[0];
  // The canvas writes a short note on the right of the preview head; for a cycle it is
  // the legend that explains the letters painted into the cells.
  const previewNote = isCycle
    ? cycleLegend(f.steps ?? [])
    : summary.flexible
      ? t('editor.previewNoteFlex')
      : anchor === 'relative'
        ? t('editor.previewNoteRelative')
        : '';
  const summaryText = summary.flexible
    ? tCount('editor.previewFlex', summary.count, { month: monthName })
    : `${tCount('editor.previewDue', summary.count, { month: monthName })}${
        summary.dueToday
          ? ` · ${t('editor.previewToday')}${summary.next ? `, ${t('editor.previewThen', { date: formatRelativeDay(summary.next, today) })}` : ''}`
          : summary.next ? ` · ${t('editor.previewNext', { date: formatRelativeDay(summary.next, today) })}` : ''
      }`;

  // The pieces the form and the sentence share (TR-98): the head with its back arrow, the month's preview and Create.
  const head = (
    <View style={styles.head}>
      {/* On one of a template's activities, Cancel goes back to the review and keeps nothing the form changed. */}
      {part
        ? <Button variant="icon" icon="back" size={32} iconSize={14} glyph={th.textSoft} label={t('editor.cancel')} onPress={leavePart} />
        : <Button variant="icon" icon="back" size={32} iconSize={14} glyph={th.textSoft} label={t('editor.cancel')} onPress={cancel} />}
      <Text style={[styles.title, { color: th.text }]}>{existing || part ? t('editor.editTitle') : t('editor.newTitle')}</Text>
    </View>
  );
  const preview = (
    <View style={[styles.preview, { borderColor: th.line }]}>
      <View style={styles.previewHead}>
        <Text style={[styles.previewTitle, { color: th.textSoft }]}>{t('editor.preview', { month: monthName.toUpperCase() })}</Text>
        {!!previewNote && <Text style={[styles.previewNote, { color: th.subtle }]}>{previewNote}</Text>}
      </View>
      <View style={styles.mini}>
        {WEEK_ORDER.map((d) => <Text key={`h${d}`} maxFontSizeMultiplier={TEXT_SCALE.preview} style={[styles.miniHead, { color: th.subtle }]}>{letters[d]}</Text>)}
        {Array.from({ length: offset }).map((_, i) => <View key={`o${i}`} style={styles.miniSlot} />)}
        {Array.from({ length: daysN }).map((_, i) => {
          const date = makeKey(pm.y, pm.m, i + 1);
          const due = summary.dueDays.has(date);
          const inWin = date >= draft.start && (!draft.end || date <= draft.end);
          const flex = summary.flexDays.has(date);
          const isToday = date === today;
          return (
            <View key={date} style={styles.miniSlot}>
              <View
                style={[
                  styles.miniCell,
                  {
                    borderColor: isToday ? th.accent : 'transparent',
                    borderWidth: isToday ? 1.5 : 0,
                    backgroundColor: due ? accentRamp[700] : flex ? mix(th.bg, accentRamp[500], 0.1) : 'transparent',
                    opacity: inWin ? 1 : 0.3,
                  },
                ]}>
                <Text
                  maxFontSizeMultiplier={TEXT_SCALE.preview}
                  style={[
                    styles.miniText,
                    { fontFamily: due || flex ? font.medium : font.family, color: due ? accentRamp[100] : flex ? th.accentText : th.faint },
                  ]}>
                  {summary.letters.get(date) || i + 1}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
      <Text style={[styles.summary, { color: th.text }]}>{summaryText}</Text>
      <View style={styles.previewNav}>
        <Button variant="icon" icon="back" size={PREVIEW_ARROW} iconSize={13} label={t('month.prev')} hitSlop={PREV_SLOP} onPress={() => setPm(shiftMonth(pm.y, pm.m, -1))} />
        <Button variant="icon" icon="forward" size={PREVIEW_ARROW} iconSize={13} label={t('month.next')} hitSlop={NEXT_SLOP} onPress={() => setPm(shiftMonth(pm.y, pm.m, 1))} />
      </View>
    </View>
  );
  // Always active, as the canvas's: with no name, a tap stops at the Name field and its error (TR-132, TR-31).
  // On one of a template's activities, "Done" goes back to the review with it as the form has it (TR-93).
  // Over it, for a new activity from another Trace app's link: Create goes back to that app (docs/trace-family-v1.md §2,
  // TR-166), in the form and in the sentence alike. Not in the canvas (docs/backlog.md → Other decisions).
  const createButton = (
    <>
      {!existing && !part && <BackToOrigin origin={draft.family} id={draft.id} />}
      <Button testID="editor-save" label={part ? t('templates.done') : existing ? t('editor.save') : t('editor.create')} onPress={() => void save()} />
    </>
  );
  // The experiment's switch between the two editors, over either of them: the draft stays as it is. One of a
  // template's activities has none: it is in the form, as an edit is.
  const variantSwitch = experiment && !part && (
    <View style={styles.variant}>
      <Seg<EditorVariant>
        options={[{ value: 'conversation', label: t('conversation.asSentence') }, { value: 'form', label: t('conversation.asForm') }]}
        value={variant}
        onChange={setVariant}
      />
    </View>
  );

  // "New" and "Templates" (TR-93). Without Pro, on Android, "Templates" carries the Pro tag and a tap leads to Settings.
  const tabs = tabbed && (
    <View style={styles.tabs}>
      <Seg<Pane>
        tabs
        options={[
          { value: 'new', label: t('templates.tabNew'), testID: 'editor-tab-new' },
          { value: 'templates', label: t('templates.tabTemplates'), testID: 'editor-tab-templates', ...(access === 'locked' ? { tag: t('templates.pro'), hint: t(proRoute(Platform.OS) === '/pro' ? 'templates.proHintSold' : 'templates.proHint') } : {}) },
        ]}
        value={pane}
        onChange={showPane}
      />
    </View>
  );

  // The "Templates" tab: the gallery, or the review of the template chosen, whose arrow goes back to the gallery.
  if (pane === 'templates' && !part) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <Button variant="icon" icon="back" size={32} iconSize={14} glyph={th.textSoft} label={review ? t('templates.all') : t('editor.cancel')} onPress={review ? leaveReview : cancel} />
          <Text style={[styles.title, { color: th.text }]}>{t('editor.newTitle')}</Text>
        </View>
        {tabs}
        <View style={styles.frame}>
          {review
            ? <TemplateReview review={review} fit={fit} onToggle={templatesFlow.toggle} onEdit={templatesFlow.edit} onCreate={() => void createFromTemplate()} />
            : <TemplateGallery templates={TEMPLATES} onPick={pickTemplate} />}
          <ToastHost />
        </View>
      </SafeAreaView>
    );
  }

  // The sentence in the form's place: the same screen, tabs, draft, preview and Create. Its first error is written under it.
  if (sentence) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
        {head}
        {tabs}
        <KeyboardFrame>
          <ScrollView ref={scrollRef} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {variantSwitch}
            <SentenceEditor draft={draft} lang={lang} patch={patch} patchFreq={patchFreq} error={err(...SENTENCE_ERRORS)} />
            {preview}
            <View style={{ height: space[10] }} />
            {createButton}
            <View style={{ height: space[12] }} />
          </ScrollView>
          <ToastHost />
        </KeyboardFrame>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
      {head}
      {!part && tabs}
      {/* The keyboard never covers the field being typed in (see KeyboardFrame below). */}
      <KeyboardFrame>
        {/* iOS: dragging the form also lowers the keyboard, which otherwise stayed over half the form until return. */}
        <ScrollView
          ref={scrollRef}
          scrollEnabled={!draggingStep}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : undefined}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}>
          {variantSwitch}
          <FieldLabel style={{ marginTop: 0 }}>{t('editor.name')}</FieldLabel>
          <Input {...at('name')} testID="editor-name" value={draft.name} onChangeText={(v) => patch({ name: v })} placeholder={t('editor.namePlaceholder')} maxLength={30} autoFocus={!existing && !part}  accessibilityLabel={t('editor.name')} />
          <ErrorText>{err('name')}</ErrorText>

          <FieldLabel>{t('editor.icon')}</FieldLabel>
          <View style={[styles.rowGap, { gap: space[3] }]}>
            {shownIcons.map((k) => <IconTile key={k} icon={k} on={draft.icon === k} ground={th.bg} onPress={() => patch({ icon: k })} />)}
            <Chip label={t('editor.moreIcons')} on={!(inlineIcons as readonly string[]).includes(draft.icon)} onPress={() => setIconSheet(true)} />
          </View>
          <Sheet visible={iconSheet} onClose={() => setIconSheet(false)} title={t('editor.icon')}>
            <View style={[styles.rowGap, { gap: space[3] }]}>
              {ICON_KEYS.map((k) => <IconTile key={k} icon={k} on={draft.icon === k} ground={th.surface} onPress={() => { patch({ icon: k }); setIconSheet(false); }} />)}
            </View>
          </Sheet>

          <FieldLabel>{t('editor.color')}</FieldLabel>
          <View style={styles.rowGap}>
            {ACTIVITY_COLOR_KEYS.map((k, i) => (
              <Swatch key={k} hue={th.hues[k]} name={t(`colors.${k}`)} on={draft.color === k} hitSlop={swatchSlop(i, ACTIVITY_COLOR_KEYS.length)} onPress={() => patch({ color: k })} />
            ))}
          </View>
          {/* With Settings → Appearance → Colors on one colour, the colour picked here is kept but drawn nowhere else:
              say so, and where to bring the colours back (TR-98). */}
          {th.mono && <Help>{t('editor.colorMono', { choice: t('settings.accentActivity'), where: `${t('tabs.settings')} → ${t('settings.appearance')} → ${t('settings.accentMode')}` })}</Help>}

          {/* The area of life (TR-169): optional, and a tap on the one chosen takes it away. */}
          <FieldLabel>{t('areas.title')}</FieldLabel>
          <View style={styles.rowGap}>
            {AREAS.map((k) => <Chip key={k} testID={`editor-area-${k}`} label={t(`areas.${k}`)} on={draft.area === k} onPress={() => change(({ area, ...d }) => (area === k ? d : { ...d, area: k }))} />)}
          </View>
          <Help>{t('areas.help')}</Help>

          <FieldLabel>{t('editor.record')}</FieldLabel>
          <Seg<RecordType>
            options={[{ value: 'check', label: t('editor.recordCheck') }, { value: 'minutes', label: t('editor.recordMinutes') }, { value: 'amount', label: t('editor.recordAmount') }]}
            value={draft.record}
            onChange={(v) => patch({ record: v })}
          />
          {draft.record === 'amount' && (
            <>
              <Input {...at('unit')} value={draft.unit ?? ''} onChangeText={(v) => patch({ unit: v })} placeholder={t('editor.unitPlaceholder')} style={[{ marginTop: space[3] }]} />
              <ErrorText>{err('unit')}</ErrorText>
            </>
          )}

          <FieldLabel>{t('editor.minimal')}</FieldLabel>
          <Input value={draft.minimal ?? ''} onChangeText={(v) => patch({ minimal: v })} placeholder={t('editor.minimalPlaceholder')} maxLength={40}  />
          <Help>{t('editor.minimalHelp')}</Help>
          {/* A minimum that fits the name ("Run 5 km": "Walk 10 min"), while the field is empty: one tap fills it in,
              and nothing is filled in on its own (TR-32, TR-138). */}
          {suggestions.length > 0 && (
            <View style={[styles.rowGap, { marginTop: space[3] }]}>
              {suggestions.map((k) => (
                <Chip key={k} label={t(k)} accessibilityLabel={t('editor.minimalSuggestion', { text: t(k) })} onPress={() => patch({ minimal: t(k) })} />
              ))}
            </View>
          )}

          <View style={[styles.rule, { borderTopColor: th.surface2 }]} />
          <Text style={[styles.sectionHeading, { color: th.accentText }]}>{t('editor.frequency')}</Text>
          {!!freqHelp && <Help>{t(freqHelp)}</Help>}
          {/* The canvas wraps the presets onto a second line. A row that scrolled sideways cut the last ones off
              at the screen's edge, with nothing to say there were more (TR-33). */}
          <View style={styles.rowGap}>
            {PRESET_IDS.map((p) => (
              <Chip key={p} testID={`preset-${p}`} label={t(`presets.${p}`)} on={preset === p} onPress={() => patchFreq((r) => applyPreset(r, p, { cycleSteps: localizedCycleSteps(lang) }))} />
            ))}
          </View>
          <View style={{ marginTop: space[3] }}>
            <Seg<FrequencyType>
              options={[
                { value: 'daily', label: t('editor.typeDaily') },
                { value: 'everyN', label: t('editor.typeEveryN') },
                { value: 'weekdays', label: t('editor.typeWeekdays') },
                { value: 'perWeek', label: t('editor.typePerWeek') },
                { value: 'cycle', label: t('editor.typeCycle') },
              ]}
              value={f.type}
              onChange={(v) => patchFreq((r) => withType(r, v, localizedCycleSteps(lang)))}
            />
          </View>

          {f.type === 'everyN' && (
            <View {...at('everyN')} style={[styles.rowGap, { alignItems: 'center', gap: space[4], marginTop: space[4] }]}>
              <Text style={[styles.freqText, { color: th.icon }]}>{t('editor.every')}</Text>
              <Stepper value={n} min={1} max={30} onChange={(v) => patchFreq((r) => ({ ...r, n: v }))} accessibilityLabel={t('editor.days')} />
              <Text style={[styles.freqText, { color: th.icon }]}>{t('editor.days')}{n === 2 ? ` (${t('freq.everyOtherDay').toLowerCase()})` : n === 1 ? ` (${t('freq.daily').toLowerCase()})` : ''}</Text>
            </View>
          )}
          {f.type === 'everyN' && <ErrorText>{err('everyN')}</ErrorText>}
          {f.type === 'weekdays' && (
            <>
              <View {...at('days')} style={[styles.rowGap, { marginTop: space[4] }]}>
                {WEEK_ORDER.map((d) => (
                  <WeekdayButton key={d} name={dayNames[d]} letter={letters[d]} on={(f.days ?? []).includes(d)} onPress={() => patchFreq((r) => toggleWeekday(r, d))} />
                ))}
              </View>
              <ErrorText>{err('days')}</ErrorText>
            </>
          )}
          {f.type === 'perWeek' && (
            <>
              <View {...at('perWeek')} style={[styles.rowGap, { alignItems: 'center', gap: space[4], marginTop: space[4] }]}>
                <Stepper value={times} min={1} max={7} onChange={(v) => patchFreq((r) => ({ ...r, times: v }))} accessibilityLabel={t('editor.timesPerWeek')} />
                <Text style={[styles.freqText, { color: th.icon }]}>{t('editor.timesPerWeek')}</Text>
              </View>
              <ErrorText>{err('perWeek')}</ErrorText>
              <Help>{t('editor.youChoose')}</Help>
            </>
          )}
          {isCycle && (
            <>
              {/* A tap removes a step; a hold lifts it to drag it into another place (TR-137, TR-33). */}
              <View {...at('cycle')} style={{ marginTop: space[4] }}>
                <CycleStepChips
                  steps={f.steps ?? []}
                  onRemove={(i) => patchFreq((r) => removeCycleStep(r, i))}
                  onMove={(from, to) => patchFreq((r) => moveCycleStep(r, from, to))}
                  onDragChange={onStepDrag}
                />
              </View>
              {(f.steps ?? []).length > 0 && <Help>{t('editor.stepsHelp')}</Help>}
              <View style={[styles.rowGap, { marginTop: space[3], alignItems: 'center' }]}>
                <Input value={stepInput} onChangeText={setStepInput} placeholder={t('editor.stepPlaceholder')} maxLength={14} style={[{ flex: 1 }]} />
                <Chip label={t('editor.addStep')} onPress={() => { patchFreq((r) => addCycleStep(r, stepInput)); setStepInput(''); }} />
                <Chip label={t('editor.addRest')} onPress={() => patchFreq((r) => addCycleStep(r, t('cycleSteps.rest'), true))} />
              </View>
              <ErrorText>{err('cycle')}</ErrorText>
            </>
          )}

          {(f.type === 'everyN' || isCycle) && (
            <>
              <FieldLabel>{t('anchor.title')}</FieldLabel>
              <Seg<'calendar' | 'relative'>
                options={[
                  { value: 'calendar', label: isCycle ? t('anchor.cycleCalendarTitle') : t('anchor.calendarTitle') },
                  { value: 'relative', label: isCycle ? t('anchor.cycleRelativeTitle') : t('anchor.relativeTitle') },
                ]}
                value={anchor}
                onChange={(v) => patchFreq((r) => ({ ...r, anchor: v }))}
              />
              <Help>{`${
                anchor === 'calendar'
                  ? isCycle ? t('anchor.cycleCalendarBody') : t('anchor.calendarBody', { b: ex.b, c: ex.c })
                  : isCycle ? t('anchor.cycleRelativeBody') : t('anchor.relativeBody', { b: ex.b, d: ex.d, e: ex.e })
              }${!existing ? ` ${t('editor.anchorHelpNew')}` : ''}`}</Help>
            </>
          )}

          {preview}
          {offSchedule.length > 0 && <Help>{tCount('editor.offSchedule', offSchedule.length)}</Help>}

          <View {...at('start', 'endDate', 'end')} style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <FieldLabel>{t('editor.starts')}</FieldLabel>
              <Input value={draft.start} onChangeText={(v) => patch({ start: v })} placeholder="2026-08-27" autoCapitalize="none" {...dateKeyboard()} />
              <ErrorText>{err('start')}</ErrorText>
            </View>
            <View style={{ flex: 1 }}>
              <FieldLabel>{t('editor.ends')}</FieldLabel>
              <Input value={draft.end ?? ''} onChangeText={(v) => patch({ end: v || null })} placeholder="—" autoCapitalize="none" {...dateKeyboard()} />
              <ErrorText>{err('endDate', 'end')}</ErrorText>
            </View>
          </View>
          <View style={[styles.rowGap, { marginTop: space[3] }]}>
            <Chip label={t('editor.today')} on={draft.start === today} onPress={() => patch({ start: today })} />
            <Chip label={t('editor.duration21')} on={draft.end === applyDuration(draft.start, '21d')} onPress={() => patch({ end: applyDuration(draft.start, '21d') })} />
            <Chip label={t('editor.duration4w')} on={draft.end === applyDuration(draft.start, '4w')} onPress={() => patch({ end: applyDuration(draft.start, '4w') })} />
            <Chip label={t('editor.duration3m')} on={draft.end === applyDuration(draft.start, '3m')} onPress={() => patch({ end: applyDuration(draft.start, '3m') })} />
            <Chip label={t('editor.clearEnd')} on={!draft.end} onPress={() => patch({ end: null })} />
          </View>
          <Help>{`${t('editor.endsHelp')} ${t('editor.dateHelp')}`}</Help>

          <View style={[styles.rule, { borderTopColor: th.surface2 }]} />
          <View {...at('time')} style={styles.reminderRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.sectionLabel, { color: th.text }]}>{t('editor.reminder')}</Text>
              <Text style={[styles.sectionHelp, { color: th.subtle }]}>{t('editor.reminderHelp')}</Text>
            </View>
            {!!draft.reminder && (
              <TimeField value={draft.reminder} onChange={(reminder) => patch({ reminder })} accessibilityLabel={t('editor.reminder')} />
            )}
            <Toggle value={!!draft.reminder} onValueChange={(on) => patch({ reminder: on ? '08:00' : null })} accessibilityLabel={t('editor.reminder')} />
          </View>
          <ErrorText>{err('time')}</ErrorText>
          {/* The health goal that marks it done on its own (TR-101). Not on the first activity's editor, a guided step. */}
          {firstParam !== '1' && (
            <HealthSection activity={draft} onChange={(health) => patch({ health })} onLocked={() => (touched ? askDiscard(() => leaveTo(proRoute(Platform.OS))) : leaveTo(proRoute(Platform.OS)))} />
          )}

          <View style={{ height: space[10] }} />
          {createButton}
          {existing && (
            <View style={{ gap: space[3], marginTop: space[4] }}>
              {!!existing.family && <OpenInOrigin origin={existing.family} />}
              <Button label={t('editor.archive')} variant="secondary" onPress={archive} />
              <Button label={t('editor.delete')} variant="ghost" tone="danger" onPress={remove} />
            </View>
          )}
          <View style={{ height: space[12] }} />
        </ScrollView>
        {/* The app's toast, as each tab draws it. A Create that goes back to another editor (traceroutine://new over a
            changed edit) lands on that editor, which covers the tabs and their toast: "Activity created" went unseen
            (TR-37). In the frame it sits above the bottom inset, as a tab's sits above the tab bar, and on Android
            above the keyboard. An editor that closes onto a tab takes its copy with it, and the tab draws its own. */}
        <ToastHost />
      </KeyboardFrame>
    </SafeAreaView>
  );
}

/*
 * The editor's own small controls. Each one tracks its state, so keyboard focus draws Nocturne's ring round it, and a
 * press or a pointer a secondary control's tint, as every control does (TR-150); a chosen one keeps its chosen look
 * and takes the tint mixed into it. They are components of their own because a hook cannot run inside the lists' map.
 */

/**
 * An icon to pick: the chosen one in the accent, outlined and tinted, its accent at 12 % drawn opaque over `ground`,
 * what the tile sits on (the form's ground, the icon sheet's surface), so a press can mix its tint into it.
 */
function IconTile({ icon, on, ground, onPress }: { icon: string; on: boolean; ground: string; onPress: () => void }) {
  const th = useTheme();
  const ui = usePressState();
  const chosen = on ? mix(ground, th.accent, 0.12) : undefined;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('editor.chooseIcon', { name: t(`icons.${icon}`) })} accessibilityState={{ selected: on }} onPress={onPress} {...ui.handlers}
      style={[styles.iconBtn, { borderColor: on ? th.accent : th.line, borderWidth: on ? 1.5 : 1, backgroundColor: stateFill(th, 'secondary', ui, { ground: chosen }) ?? chosen ?? 'transparent' }, ui.focused && focusRing(th)]}>
      <ActivityIcon name={icon} color={on ? th.accentText : th.icon} />
    </Pressable>
  );
}

/** A colour to pick: a disc of the hue, ringed in it when chosen. Pressed or hovered, the tint fills the ring round the disc. */
function Swatch({ hue, name, on, hitSlop, onPress }: { hue: string; name: string; on: boolean; hitSlop: Insets; onPress: () => void }) {
  const th = useTheme();
  const ui = usePressState();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('editor.chooseColor', { name })} accessibilityState={{ selected: on }} onPress={onPress} hitSlop={hitSlop} {...ui.handlers}
      style={[styles.swatchRing, on && { borderColor: hue }, { backgroundColor: stateFill(th, 'secondary', ui) }, ui.focused && focusRing(th)]}>
      <View style={[styles.swatch, { backgroundColor: hue }]} />
    </Pressable>
  );
}

/** The name of the Trace app an origin names, or null when it is no catalogue origin. */
const originName = (origin: FamilyOrigin | null | undefined): string | null => {
  const o = readOrigin(origin);
  return o ? FAMILY[originApp(o)].name : null;
};

/**
 * Over Create, for a new activity a Trace app asked for: Create hands its id back to that app and brings it to the
 * front (docs/trace-family-v1.md §2), so the editor says so first. Nothing on the web, where nothing is sent (F5).
 */
function BackToOrigin({ origin, id }: { origin: FamilyOrigin | null | undefined; id: string }) {
  const name = originName(origin);
  if (!name || Platform.OS === 'web' || !linkedUrl(origin, id)) return null;
  return (
    <View style={{ marginBottom: space[3] }}>
      <Help>{t('editor.backTo', { app: name })}</Help>
    </View>
  );
}

/**
 * «Abrir en <app>» on an activity created from another Trace app's link (docs/trace-family-v1.md §2): opens what it
 * came from, in the build of that app it came from. Hidden once that app is known to be gone (§3); while nobody can
 * tell, it shows and falls back to the app's store page. Asking whether it is installed starts only here, with an
 * activity that has an origin, and the answer stays on the phone. Not in the canvas (docs/backlog.md → Other decisions).
 */
function OpenInOrigin({ origin }: { origin: FamilyOrigin }) {
  const installed = useInstalled(readOrigin(origin)?.scheme);
  const name = originName(origin);
  if (!name || !showsOpenIn(origin, installed, Platform.OS)) return null;
  return <Button label={t('editor.openIn', { app: name })} variant="secondary" onPress={() => void openOrigin(origin)} />;
}

/**
 * The frame of the form, so the keyboard never covers the field being typed in.
 * - iOS presents the editor as a page sheet that starts below the status bar. KeyboardAvoidingView measures itself
 *   against its parent, not the screen, so it fell short by that offset and the lower fields (unit, minimum, cycle
 *   step, dates) could stay under the keyboard. There the frame is a plain view, and the scroll view insets its
 *   content by the keyboard in screen coordinates and scrolls the focused field into view.
 * - Android draws the app edge to edge, so the window no longer shrinks when the keyboard opens: the minimum and
 *   the fields under it stayed behind the keyboard (TR-142). The editor fills the screen there, so
 *   KeyboardAvoidingView's own measure holds: the frame ends where the keyboard starts, and the scroll view keeps
 *   the focused field in sight as it shrinks.
 */
function KeyboardFrame({ children }: { children: ReactNode }) {
  if (Platform.OS === 'android') return <KeyboardAvoidingView behavior="height" style={styles.frame}>{children}</KeyboardAvoidingView>;
  return <View style={styles.frame}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  frame: { flex: 1 },
  /** The experiment's switch, over the form's first label or the sentence. */
  variant: { marginBottom: space[5] },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[4], paddingHorizontal: space[6], paddingVertical: space[4] },
  tabs: { paddingHorizontal: space[6], paddingBottom: space[3] },
  title: { fontFamily: font.medium, fontSize: font.size.lg },
  body: { padding: space[6] },
  rule: { borderTopWidth: 1, marginTop: space[8] },
  sectionHeading: { fontFamily: font.medium, fontSize: font.size.sm, marginTop: space[5] },
  sectionLabel: { fontFamily: font.medium, fontSize: font.size.body },
  sectionHelp: { fontFamily: font.family, fontSize: font.size.meta, lineHeight: 17, marginTop: 2 },
  reminderRow: { flexDirection: 'row', alignItems: 'center', gap: space[4], marginTop: space[5] },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  freqText: { fontFamily: font.family, fontSize: font.size.sm },
  iconBtn: { width: TOUCH, height: TOUCH, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  // The canvas marks the chosen colour with a ring set off from the ground by 2 px. Its taps reach 4 further, over 44.
  swatchRing: { width: 37, height: 37, borderRadius: 18.5, borderWidth: 1.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 30, height: 30, borderRadius: 15 },
  preview: { marginTop: space[8], borderWidth: 1, borderRadius: radius.md, paddingVertical: space[4], paddingHorizontal: space[5] },
  previewHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3], marginBottom: space[3] },
  previewTitle: { flexShrink: 1, fontFamily: font.medium, fontSize: font.size.xs },
  previewNote: { fontFamily: font.family, fontSize: font.size.xs, textAlign: 'right' },
  previewNav: { flexDirection: 'row', gap: space[3], marginTop: space[3] },
  mini: { flexDirection: 'row', flexWrap: 'wrap' },
  miniHead: { width: `${100 / 7}%`, textAlign: 'center', fontFamily: font.medium, fontSize: font.size.micro, marginBottom: space[1] },
  miniSlot: { width: `${100 / 7}%`, padding: 2 },
  miniCell: { width: '100%', aspectRatio: 1.15, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  miniText: { fontSize: font.size.cell },
  summary: { fontFamily: font.family, fontSize: font.size.sm, marginTop: space[3] },
  twoCol: { flexDirection: 'row', gap: space[3] },
});
