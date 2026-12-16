/**
 * A day the user picks rather than types (TR-167), as TimeField picks an hour: Android opens the system's calendar
 * from a field styled like the other inputs, iOS uses the system's compact picker. Web: DateField.web.tsx.
 */
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';
import type { DateKey } from '../engine';
import { formatShortDate, getLang, t } from '../i18n';
import { inputStyle } from './controls';
import { dateToKey, keyToDate } from './editor/editorModel';
import { usePressState } from './states';
import { useTheme } from './theme';
import { fieldFocus, font } from './tokens';

export interface DateFieldProps {
  value: DateKey;
  onChange: (date: DateKey) => void;
  accessibilityLabel: string;
  /** The earliest day it takes. */
  min?: DateKey;
  testID?: string;
}

export function DateField({ value, onChange, accessibilityLabel, min, testID }: DateFieldProps) {
  const th = useTheme();
  const ui = usePressState();
  const minimumDate = min ? keyToDate(min) : undefined;
  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        testID={testID}
        value={keyToDate(value)}
        minimumDate={minimumDate}
        mode="date"
        display="compact"
        timeZoneName="UTC"
        locale={getLang()}
        themeVariant={th.name}
        accentColor={th.accent}
        accessibilityLabel={accessibilityLabel}
        onValueChange={(_, date) => onChange(dateToKey(date))}
        style={styles.ios}
      />
    );
  }
  const open = () =>
    DateTimePickerAndroid.open({
      value: keyToDate(value),
      minimumDate,
      mode: 'date',
      timeZoneName: 'UTC',
      positiveButton: { label: t('dates.pickerOk') },
      negativeButton: { label: t('dates.pickerCancel') },
      onValueChange: (_, date) => onChange(dateToKey(date)),
    });
  return (
    <Pressable
      testID={testID}
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`${accessibilityLabel}, ${formatShortDate(value)}`}
      {...ui.handlers}
      style={[inputStyle(th), styles.field, ui.pressed && { borderColor: th.accent }, ui.focused && fieldFocus(th)]}>
      <Text style={[styles.text, { color: th.text }]}>{formatShortDate(value)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ios: { alignSelf: 'flex-start' },
  field: { alignSelf: 'flex-start', minWidth: 112, justifyContent: 'center' },
  text: { fontFamily: font.family, fontSize: font.size.md, textAlign: 'center' },
});
