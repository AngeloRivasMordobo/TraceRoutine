/**
 * A reminder time the user picks rather than types (TR-107), so the stored value is
 * always "HH:MM". Android opens the system clock dialog from a field styled like the
 * other inputs; iOS uses the system's compact picker. Web: TimeField.web.tsx.
 */
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';
import { t } from '../i18n';
import { inputStyle } from './controls';
import { readTime } from '../reminders/planner';
import { dateToTime, timeToDate } from './editor/editorModel';
import { usePressState } from './states';
import { useTheme } from './theme';
import { fieldFocus, font } from './tokens';

export interface TimeFieldProps {
  value: string;
  onChange: (time: string) => void;
  accessibilityLabel: string;
  width?: number;
}

export function TimeField({ value, onChange, accessibilityLabel, width = 96 }: TimeFieldProps) {
  const th = useTheme();
  const ui = usePressState();
  // A time not written "HH:MM", as a hand-edited backup may bring, shows as the time it says ("7:30" as 07:30), and as it is when it says none.
  const shown = readTime(value) ?? value;
  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        value={timeToDate(value)}
        mode="time"
        display="compact"
        timeZoneName="UTC"
        themeVariant={th.name}
        accentColor={th.accent}
        onValueChange={(_, date) => onChange(dateToTime(date))}
      />
    );
  }
  // The dialog's buttons come in the app's language: the system's own are in the phone's (TR-135).
  const open = () =>
    DateTimePickerAndroid.open({
      value: timeToDate(value),
      mode: 'time',
      timeZoneName: 'UTC',
      positiveButton: { label: t('dates.pickerOk') },
      negativeButton: { label: t('dates.pickerCancel') },
      onValueChange: (_, date) => onChange(dateToTime(date)),
    });
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`${accessibilityLabel}, ${shown}`}
      {...ui.handlers}
      // Pressed, the accent border of a field in use; holding keyboard focus, a focused field's border and ring. A
      // button that only looks like a field, so its ring stays the keyboard's (TR-150).
      style={[inputStyle(th), styles.field, { width }, ui.pressed && { borderColor: th.accent }, ui.focused && fieldFocus(th)]}>
      <Text style={[styles.text, { color: th.text }]}>{shown}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { justifyContent: 'center' },
  text: { fontFamily: font.family, fontSize: font.size.md, textAlign: 'center' },
});
