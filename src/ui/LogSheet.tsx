/**
 * Bottom sheet to edit one log (TR-42 skip with reason, TR-44 value, TR-51 full edit, TR-121 note).
 * mode: 'skip' → reasons only · 'value' → number only · 'full' → state + value + reason + note.
 */
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import type { Activity, DateKey, LogState } from '../engine';
import { formatNumber, formatShortDate, t } from '../i18n';
import { track } from '../analytics';
import { lastValue } from '../stats/statsModel';
import { appStore, useAppStore, useLog } from '../store/appStore';
import { Button } from './components';
import { Chip, Help, Input, Sheet } from './controls';
import { haptic } from './haptics';
import { healthOrigin } from './health/healthText';
import { useTheme } from './theme';
import { space } from './tokens';

type Mode = 'skip' | 'value' | 'full';
const REASONS = ['noTime', 'sick', 'travel', 'other'] as const;
/** A day's note is a few words (TR-121): it is capped at the length of a short message. */
const NOTE_MAX = 140;

/**
 * `onDone` runs after the sheet logs done or the minimum: Today pops its check (TR-40); Month passes nothing. `onTimer`
 * opens the activity's timer in place of writing the minutes (TR-168): Today passes it for one logged in minutes.
 */
export function LogSheet({ activity, date, mode, visible, onClose, onDone, onTimer }: { activity: Activity; date: DateKey; mode: Mode; visible: boolean; onClose: () => void; onDone?: () => void; onTimer?: () => void }) {
  const th = useTheme();
  const log = useLog(activity.id, date);
  // The sheet is mounted only while open, so initial state is read once per opening.
  const [state, setState] = useState<LogState | null>(() => (mode === 'skip' ? 'skip' : mode === 'value' ? 'done' : (log?.state ?? null)));
  const [value, setValue] = useState(() => (log?.value != null ? String(log.value) : ''));
  const [reason, setReason] = useState<string | null>(() => log?.reason ?? null);
  const [note, setNote] = useState(() => log?.note ?? '');
  // Where the sheet asks for words: the day's note in the full edit (TR-121), and in the skip sheet once "Other"
  // is picked (TR-42). Either way they are the log's note; the reason stays a key, and the key is all analytics sees.
  const otherWords = mode === 'skip' && reason === 'other';
  const dayNote = mode === 'full' && state !== null;

  const hasValue = activity.record !== 'check';
  // "Minutes" has no unit of its own (Activity.unit belongs to "An amount"), so the field said nothing
  // about what the number was. It now reads "min", as an amount reads its unit.
  const unit = activity.record === 'minutes' ? t('today.minutesUnit') : activity.unit;
  // The value of the last time before this day, offered as one tap (TR-44). Only an activity with a value reads it.
  const logs = useAppStore((s) => s.logs);
  const last = useMemo(() => (hasValue ? lastValue(Object.values(logs), activity.id, date) : null), [hasValue, logs, activity.id, date]);
  // Done from Today's value sheet, with a number or without one, is the check's Done for an activity logged in minutes
  // or an amount: it sends the same event, with the frequency type alone (TR-163). It used to send nothing.
  const trackDone = () => track('complete', { type: activity.freq.type });
  const confirm = () => {
    const n = value.trim() === '' ? null : Number(value.replace(',', '.'));
    // The words on screen become the day's note, and a blank field means no note. With no field on screen (the
    // value sheet, a skip for another reason) the day keeps the note it had: setLog passes it on.
    const words = otherWords || dayNote ? { note: note.trim() || null } : {};
    // A skip has no value (see setLog). Its sheet hides the field, but the field still holds the minutes or amount
    // the day was logged with, and they used to be saved into the skip.
    appStore.setLog(activity.id, date, state, { value: state === 'skip' || !Number.isFinite(n as number) ? null : n, reason: state === 'skip' ? reason : null, ...words });
    // Month's day sheet feels like a tap on the cell (TR-51); Today's sheets leave the feel to the row (onDone).
    if (mode === 'full') haptic.tick();
    if (state === 'done' || state === 'min') onDone?.();
    if (state === 'skip') track('skip', { reason: reason ?? 'none' });
    else if (mode === 'full') track('edit_past', { state: state ?? 'empty' });
    else if (mode === 'value') trackDone();
    onClose();
  };
  const title = mode === 'skip' ? t('today.skipTitle', { name: activity.name }) : mode === 'value' ? t('today.valueTitle') : t('month.editCell', { name: activity.name, date: formatShortDate(date) });

  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      {mode === 'full' && (
        <View style={styles.row}>
          {([null, 'done', 'min', 'skip'] as (LogState | null)[]).map((s) => (
            <Chip key={s ?? 'empty'} testID={`log-state-${s ?? 'empty'}`} label={s ? t(`states.${s}`) : t('month.empty')} on={state === s} onPress={() => setState(s)} />
          ))}
        </View>
      )}
      {/* A day the app logged from the health store (TR-101). Saving the sheet makes it the user's. */}
      {mode === 'full' && state === log?.state && log?.origin === 'health' && <Help>{t('health.logged', { from: healthOrigin(log, Platform.OS) ?? '' })}</Help>}
      {/* Which minimum a minimum day stands for, in the words Today shows under the name (TR-140, TR-32). */}
      {mode === 'full' && state === 'min' && !!activity.minimal && <Help>{t('today.minPrefix', { text: activity.minimal })}</Help>}
      {mode !== 'skip' && hasValue && state !== 'skip' && (
        <View>
          <Help>{`${t('today.valueHelp')}${unit ? ` · ${unit}` : ''}`}</Help>
          <Input
            testID="log-value"
            value={value}
            onChangeText={setValue}
            keyboardType="decimal-pad"
            placeholder={unit ?? ''}
            placeholderTextColor={th.faint}
            style={[{ marginTop: space[3] }]}
            accessibilityLabel={t('month.value')}
          />
          {(last != null || activity.record === 'minutes') && (
            <View style={[styles.row, { marginTop: space[3] }]}>
              {last != null && <Chip label={t('today.lastValue', { value: `${formatNumber(last)}${unit ? ` ${unit}` : ''}` })} onPress={() => setValue(String(last))} />}
              {/* A Spanish keypad types "2,5": add to that number, not to nothing. */}
              {activity.record === 'minutes' && [5, 10, 15, 30].map((n) => <Chip key={n} label={`+${n}`} onPress={() => setValue(String((Number(value.replace(',', '.')) || 0) + n))} />)}
            </View>
          )}
        </View>
      )}
      {(mode === 'skip' || state === 'skip') && (
        <View>
          <Help>{t('today.skipHelp')}</Help>
          <View style={[styles.row, { marginTop: space[3] }]}>
            {REASONS.map((r) => (
              <Chip key={r} testID={`log-reason-${r}`} label={t(`today.reason${r.charAt(0).toUpperCase()}${r.slice(1)}`)} on={reason === r} onPress={() => setReason(reason === r ? null : r)} />
            ))}
          </View>
          {/* "Other" takes a short free text (TR-42). The full edit asks for it in its own note field below. */}
          {otherWords && (
            <Input
              testID="log-other-words"
              value={note}
              onChangeText={setNote}
              maxLength={NOTE_MAX}
              placeholder={t('today.reasonOtherPlaceholder')}
              style={[{ marginTop: space[3] }]}
              accessibilityLabel={t('today.reasonOther')}
            />
          )}
        </View>
      )}
      {/* A few words about the day, whatever its state (TR-121). An empty day has no log to keep them in. */}
      {dayNote && (
        <View>
          <Help>{t('month.note')}</Help>
          <Input
            value={note}
            onChangeText={setNote}
            maxLength={NOTE_MAX}
            placeholder={t('month.notePlaceholder')}
            style={[{ marginTop: space[3] }]}
            accessibilityLabel={t('month.note')}
          />
        </View>
      )}
      <Button testID="log-confirm" label={mode === 'skip' ? t('today.confirmSkip') : t('today.confirm')} onPress={confirm} style={{ marginTop: space[6] }} />
      {mode === 'value' && onTimer && <Button testID="log-timer" label={t('timer.open')} variant="secondary" onPress={() => { onClose(); onTimer(); }} />}
      {mode === 'value' && <Button label={t('today.noValue')} variant="ghost" onPress={() => { appStore.setLog(activity.id, date, 'done', { value: null }); onDone?.(); trackDone(); onClose(); }} />}
      <Text style={{ height: 0 }} />
    </Sheet>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] } });
