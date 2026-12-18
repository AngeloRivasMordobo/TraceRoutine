import { useLocalSearchParams, useNavigation, useRouter, type NativeStackNavigationProp } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, BackHandler, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '@/src/i18n';
import { holdDraft, type Draft } from '@/src/navigation/links';
import { offerReminders } from '@/src/reminders/service';
import { ROUTINE_ERROR_TEXT, routineErrors, type Routine } from '@/src/routines/routineModel';
import { appStore, newRoutineId, useAppStore, useRoutine } from '@/src/store/appStore';
import { Button } from '@/src/ui/components';
import { holdBack, holdUnsaved } from '@/src/ui/editor/editorModel';
import { haptic } from '@/src/ui/haptics';
import { useReduceMotion } from '@/src/ui/motion';
import { RoutineForm } from '@/src/ui/routines/RoutineForm';
import { useTheme } from '@/src/ui/theme';
import { showToast, tellScreenReader } from '@/src/ui/toast';
import { font, space } from '@/src/ui/tokens';

/**
 * A routine being made or changed (TR-94). The screen holds the draft and what the activity editor holds for its own:
 * the question for unsaved changes on the back arrow, on Android's back and before a link (TR-37, TR-158, TR-159).
 * The form itself is src/ui/routines/RoutineForm.tsx.
 */
export default function RoutineScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  // A link to this same screen while it is open swaps its params: the screen stays what it opened as.
  const [opened] = useState(params);
  const existing = useRoutine(opened.id);
  const activities = useAppStore((s) => s.activities);
  useAppStore((s) => s.lang);
  const router = useRouter();
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const th = useTheme();
  const reduceMotion = useReduceMotion();

  const [stored, setDraft] = useState<Routine>(() => existing ?? { id: newRoutineId(), name: '', activityIds: [], stepMinutes: {} });
  const [touched, setTouched] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  // A step held to be dragged: the form does not scroll under it, and iOS's swipe back holds on.
  const [dragging, setDragging] = useState(false);
  /** The step whose sheet is open, by its activity's id. */
  const [openStep, setOpenStep] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  // The draft's steps are only activities that exist: one deleted since the routine was opened is no step of it.
  const draft = useMemo(() => {
    const known = new Set(activities.map((a) => a.id));
    return stored.activityIds.every((id) => known.has(id)) ? stored : { ...stored, activityIds: stored.activityIds.filter((id) => known.has(id)) };
  }, [stored, activities]);
  const change = (next: Routine) => {
    setDraft(next);
    setTouched(true);
  };
  const errors = routineErrors(draft);

  // `leaving` marks a close on purpose, which the guards below let through.
  const leaving = useRef(false);
  /** Back to the list under this screen; alone after a link, the list takes its place. */
  const dismiss = useCallback(() => {
    leaving.current = true;
    if (router.canGoBack()) router.back();
    else router.replace('/routines');
  }, [router]);
  /** "You have unsaved changes": Keep editing stays (`keep`), Discard runs `discard`, by default closing the screen. */
  const askDiscard = useCallback((discard: () => void = dismiss, keep?: () => void) => {
    Alert.alert(t('editor.unsaved'), undefined, [
      { text: t('editor.keepEditing'), style: 'cancel', onPress: keep },
      { text: t('editor.discard'), style: 'destructive', onPress: discard },
    ], keep ? { onDismiss: keep } : undefined);
  }, [dismiss]);

  // A link that comes while the app is open would close this screen, changes and all, as it does the activity
  // editor: from the first change it waits for the same question (src/navigation/links.ts, TR-158).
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

  // iOS: a swipe from the edge goes back without the question the arrow asks, so once something has changed, and
  // while a step is dragged, the swipe is off and the arrow is the way back.
  useEffect(() => {
    if (Platform.OS === 'ios') navigation.setOptions({ gestureEnabled: !touched && !dragging });
  }, [navigation, touched, dragging]);

  // Android's back button and back gesture ask too, as in the activity editor (TR-37), also with nothing under this
  // screen, where back would send the app to the background (TR-159).
  useEffect(() => {
    if (Platform.OS !== 'android' || !touched) return;
    const stopRemove = navigation.addListener('beforeRemove', holdUnsaved(leaving, askDiscard));
    const back = BackHandler.addEventListener('hardwareBackPress', holdBack(navigation, () => askDiscard()));
    return () => {
      stopRemove();
      back.remove();
    };
  }, [navigation, touched, askDiscard]);

  const save = () => {
    if (errors.length) {
      setShowErrors(true);
      // Both fields that can be wrong are above the button: bring them into view, and tell a screen reader, which
      // stays on the button, the first error's words (as the activity editor does, TR-132).
      scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
      tellScreenReader(t(ROUTINE_ERROR_TEXT[errors[0]]));
      return;
    }
    appStore.upsertRoutine(draft);
    haptic.saved();
    // The same verb from the button to the toast, which the list under this screen draws.
    showToast(t(existing ? 'editor.saved' : 'routines.created'));
    dismiss();
    // A reminder only fires once the system allows notifications: the first time, explain and ask (TR-58).
    if (draft.reminder) void offerReminders();
  };
  const cancel = () => (touched ? askDiscard() : dismiss());
  const remove = () => {
    Alert.alert(t('routines.deleteConfirm', { name: draft.name }), undefined, [
      { text: t('editor.cancel'), style: 'cancel' },
      { text: t('routines.delete'), style: 'destructive', onPress: () => { appStore.deleteRoutine(draft.id); showToast(t('routines.deleted')); dismiss(); } },
    ]);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Button variant="icon" icon="back" size={32} iconSize={14} glyph={th.textSoft} label={t('editor.cancel')} onPress={cancel} />
        <Text style={[styles.title, { color: th.text }]}>{existing ? t('routines.edit') : t('routines.new')}</Text>
      </View>
      <KeyboardFrame>
        <RoutineForm
          draft={draft}
          activities={activities}
          existing={!!existing}
          shown={showErrors ? errors : []}
          openStep={openStep}
          scrollEnabled={!dragging}
          scrollRef={scrollRef}
          onChange={change}
          onOpenStep={setOpenStep}
          onDragChange={setDragging}
          onSave={save}
          onDelete={remove}
        />
      </KeyboardFrame>
    </SafeAreaView>
  );
}

/** The frame of the form, so the keyboard never covers the name being typed: as the activity editor's (TR-142). */
function KeyboardFrame({ children }: { children: ReactNode }) {
  if (Platform.OS === 'android') return <KeyboardAvoidingView behavior="height" style={styles.frame}>{children}</KeyboardAvoidingView>;
  return <View style={styles.frame}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  frame: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[4], paddingHorizontal: space[6], paddingVertical: space[4] },
  title: { fontFamily: font.medium, fontSize: font.size.lg },
});
