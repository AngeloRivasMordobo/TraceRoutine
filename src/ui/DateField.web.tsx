/** Web build of DateField (TR-167): the browser's own date input, as TimeField.web.tsx does for an hour. */
import { createElement } from 'react';
import { isValidKey } from '../engine';
import type { DateFieldProps } from './DateField';
import { useTheme } from './theme';
import { font, radius, space, TOUCH } from './tokens';

export function DateField({ value, onChange, accessibilityLabel, min }: DateFieldProps) {
  const th = useTheme();
  return createElement('input', {
    type: 'date',
    required: true,
    value,
    min,
    'aria-label': accessibilityLabel,
    onChange: (e: { target: { value: string } }) => {
      if (isValidKey(e.target.value)) onChange(e.target.value);
    },
    style: {
      boxSizing: 'border-box',
      alignSelf: 'flex-start',
      minHeight: TOUCH,
      paddingLeft: space[4],
      paddingRight: space[3],
      borderRadius: radius.md,
      borderWidth: 1,
      borderStyle: 'solid',
      borderColor: th.line,
      backgroundColor: th.surface,
      color: th.text,
      colorScheme: th.name,
      fontFamily: font.family,
      fontSize: font.size.md,
    },
  });
}
