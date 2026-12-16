/**
 * The form of a routine (TR-94): its name, its steps in order, each with a timer or none, and the activities it can
 * still take. It keeps nothing itself: `app/routine.tsx` holds the draft and hands it each change, so the form can be
 * drawn in any state.
 *
 * A tap on a step opens its sheet (its timer, and the way out of the routine); a hold and a drag changes the order,
 * as a cycle's steps do in the activity editor, and a screen reader gets "Move earlier" and "Move later". The canvas
 * draws no routines: the form is built from the activity editor's fields, labels, chips and buttons.
 */
import type { RefObject } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Activity } from '../../engine';
import { t } from '../../i18n';
import { minutesOfStep, ROUTINE_ERROR_TEXT, ROUTINE_NAME_MAX, STEP_MINUTES_MAX, withoutStep, withStep, withStepMinutes, withStepMoved, type Routine, type RoutineError } from '../../routines/routineModel';
import { timerText } from '../../routines/routineText';
import { Button } from '../components';
import { Chip, ErrorText, FieldLabel, Help, Input, Sheet, Stepper, Toggle } from '../controls';
import { ActivityIcon, UIIcon } from '../icons';
import { ReorderRows } from '../ReorderRows';
import { useTheme } from '../theme';
import { TimeField } from '../TimeField';
import { activityColor, font, space } from '../tokens';

/** The timers one tap sets, in minutes; the stepper under them sets any other. */
export const TIMER_PRESETS = [1, 2, 5, 10, 15, 20, 30, 45, 60];
/** The time a routine's reminder starts at: the activity editor's. */
const ROUTINE_TIME = '08:00';

type Props = {
  /** The routine as it stands, its steps only activities that exist. */
  draft: Routine;
  activities: readonly Activity[];
  /** A routine being changed, which can be deleted; a new one is created. */
  existing: boolean;
  /** The errors to say under their fields: none until Save has been tapped. */
  shown: readonly RoutineError[];
  /** The step whose sheet is open, by its activity's id, or null. */
  openStep: string | null;
  /** False while a step is held to be dragged: the form does not scroll under it. */
  scrollEnabled: boolean;
  scrollRef?: RefObject<ScrollView | null>;
  onChange: (next: Routine) => void;
  onOpenStep: (activityId: string | null) => void;
  onDragChange: (dragging: boolean) => void;
  onSave: () => void;
  onDelete: () => void;
};

export function RoutineForm({ draft, activities, existing, shown, openStep, scrollEnabled, scrollRef, onChange, onOpenStep, onDragChange, onSave, onDelete }: Props) {
  const th = useTheme();
  const byId = new Map(activities.map((a) => [a.id, a] as const));
  const steps = draft.activityIds.map((id) => byId.get(id)).filter((a): a is Activity => !!a);
  /** What the routine can still take: each activity that is not archived and is not a step yet. */
  const toAdd = activities.filter((a) => !a.archived && !draft.activityIds.includes(a.id));
  const err = (of: RoutineError) => (shown.includes(of) ? t(ROUTINE_ERROR_TEXT[of]) : null);

  const rows = steps.map((a, i) => {
    // An archived activity stays a step, passed over while it is archived: its row says so in place of its timer.
    const timer = a.archived ? t('stats.archived') : timerText(minutesOfStep(draft, a.id));
    return {
      key: a.id,
      label: t('routines.stepLabel', { n: i + 1, name: a.name, timer }),
      hint: t('routines.stepHint'),
      testID: `routine-step-${a.id}`,
      content: (
        <>
          <Text style={[styles.stepNumber, { color: th.accentText }]}>{i + 1}</Text>
          <ActivityIcon name={a.icon} color={activityColor(a.color, th)} size={16} />
          <Text style={[styles.stepName, { color: th.text }]} numberOfLines={1}>{a.name}</Text>
          <Text style={[styles.stepTimer, { color: th.subtle }]}>{timer}</Text>
          <UIIcon name="forward" color={th.faint} size={13} />
        </>
      ),
    };
  });
  const sheetActivity = openStep === null ? undefined : byId.get(openStep);
  const sheetMinutes = sheetActivity ? minutesOfStep(draft, sheetActivity.id) : null;
  const setMinutes = (minutes: number | null) => {
    if (sheetActivity) onChange(withStepMinutes(draft, sheetActivity.id, minutes));
  };

  return (
    <>
      <ScrollView
        ref={scrollRef}
        scrollEnabled={scrollEnabled}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : undefined}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}>
        <FieldLabel style={{ marginTop: 0 }}>{t('editor.name')}</FieldLabel>
        <Input testID="routine-name" value={draft.name} onChangeText={(name) => onChange({ ...draft, name })} placeholder={t('routines.namePlaceholder')} maxLength={ROUTINE_NAME_MAX} accessibilityLabel={t('editor.name')} />
        <ErrorText>{err('name')}</ErrorText>

        <FieldLabel>{t('routines.stepsTitle')}</FieldLabel>
        {rows.length > 0 ? (
          <>
            <ReorderRows rows={rows} onPress={(i) => onOpenStep(steps[i].id)} onMove={(from, to) => onChange(withStepMoved(draft, from, to))} onDragChange={onDragChange} />
            <Help>{t('routines.stepsHelp')}</Help>
          </>
        ) : (
          <Text style={[styles.empty, { color: th.subtle }]}>{t('routines.stepsEmpty')}</Text>
        )}
        <ErrorText>{err('steps')}</ErrorText>

        <FieldLabel>{t('routines.addTitle')}</FieldLabel>
        {toAdd.length > 0 ? (
          <View style={styles.chips}>
            {toAdd.map((a) => (
              <Chip key={a.id} testID={`routine-add-${a.id}`} label={a.name} accessibilityLabel={t('routines.addStep', { name: a.name })} onPress={() => onChange(withStep(draft, a.id))} />
            ))}
          </View>
        ) : (
          <Text style={[styles.empty, { color: th.subtle }]}>{t(activities.some((a) => !a.archived) ? 'routines.allAdded' : 'routines.needActivity')}</Text>
        )}

        {/* One reminder for the whole routine (TR-170): what it replaces is said here, where it is turned on. */}
        <View style={styles.reminder}>
          <View style={styles.reminderText}>
            <Text style={[styles.stepName, styles.reminderTitle, { color: th.text }]}>{t('editor.reminder')}</Text>
            <Text style={[styles.reminderHelp, { color: th.subtle }]}>{t('routines.reminderHelp')}</Text>
          </View>
          {!!draft.reminder && <TimeField value={draft.reminder} onChange={(reminder) => onChange({ ...draft, reminder })} accessibilityLabel={t('editor.reminder')} />}
          <Toggle value={!!draft.reminder} onValueChange={(on) => onChange({ ...draft, reminder: on ? ROUTINE_TIME : null })} accessibilityLabel={t('editor.reminder')} />
        </View>

        <View style={{ height: space[10] }} />
        {/* Always active, as the activity editor's: with something missing, a tap says what (TR-132). */}
        <Button testID="routine-save" label={existing ? t('editor.save') : t('routines.create')} onPress={onSave} />
        {existing && <Button label={t('routines.delete')} variant="ghost" tone="danger" onPress={onDelete} style={{ marginTop: space[4] }} />}
        <View style={{ height: space[12] }} />
      </ScrollView>

      {/* A step's sheet: its timer, in minutes or none, and the way out of the routine. Each change is the draft's at once. */}
      <Sheet visible={!!sheetActivity} onClose={() => onOpenStep(null)} title={sheetActivity?.name}>
        <Help>{t('routines.timerHelp')}</Help>
        <View style={styles.chips}>
          <Chip label={t('routines.noTimer')} on={sheetMinutes === null} onPress={() => setMinutes(null)} />
          {TIMER_PRESETS.map((n) => <Chip key={n} label={timerText(n)} on={sheetMinutes === n} onPress={() => setMinutes(n)} />)}
        </View>
        {sheetMinutes !== null && (
          <View style={styles.exact}>
            <Stepper value={sheetMinutes} min={1} max={STEP_MINUTES_MAX} onChange={setMinutes} accessibilityLabel={t('routines.timer')} />
            <Text style={[styles.unit, { color: th.icon }]}>{t('today.minutesUnit')}</Text>
          </View>
        )}
        <Button label={t('app.close')} onPress={() => onOpenStep(null)} style={{ marginTop: space[4] }} />
        <Button
          label={t('routines.removeStep')}
          variant="ghost"
          tone="danger"
          onPress={() => {
            if (sheetActivity) onChange(withoutStep(draft, sheetActivity.id));
            onOpenStep(null);
          }}
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  body: { padding: space[6] },
  empty: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  stepNumber: { fontFamily: font.mono, fontWeight: '500', fontSize: font.size.mono, minWidth: space[5] },
  stepName: { flex: 1, fontFamily: font.medium, fontSize: font.size.body },
  stepTimer: { fontFamily: font.family, fontSize: font.size.xs },
  exact: { flexDirection: 'row', alignItems: 'center', gap: space[4], marginTop: space[3] },
  unit: { fontFamily: font.family, fontSize: font.size.sm },
  reminder: { flexDirection: 'row', alignItems: 'center', gap: space[4], marginTop: space[8] },
  reminderText: { flex: 1 },
  reminderTitle: { flex: 0 },
  reminderHelp: { fontFamily: font.family, fontSize: font.size.meta, lineHeight: 16, marginTop: 2 },
});
