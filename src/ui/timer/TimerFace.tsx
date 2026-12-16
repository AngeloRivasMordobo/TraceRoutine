/**
 * A countdown as it is drawn (TR-94, TR-168): the time left, large, and under it "Time's up" or what its screen offers.
 * A routine's step and an activity's own timer share it.
 */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { t } from '../../i18n';
import { clock } from '../../routines/routineModel';
import { useTheme } from '../theme';
import { font, space } from '../tokens';

/** The readout, in the platform's monospace as every number the canvas draws. */
const CLOCK_SIZE = 44;

export function TimerFace({ left, ended, children }: { left: number; ended: boolean; children?: ReactNode }) {
  const th = useTheme();
  return (
    <View style={styles.timer}>
      <Text
        accessibilityRole="timer"
        accessibilityLabel={ended ? t('routines.timeUp') : t('routines.timeLeft', { time: clock(left) })}
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[styles.clock, { color: ended ? th.accentText : th.text }]}>
        {clock(left)}
      </Text>
      {ended ? <Text style={[styles.sub, { color: th.accentText }]}>{t('routines.timeUp')}</Text> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  timer: { alignItems: 'center', marginTop: space[8] },
  clock: { fontFamily: font.mono, fontWeight: '500', fontSize: CLOCK_SIZE, fontVariant: ['tabular-nums'] },
  sub: { fontFamily: font.family, fontSize: font.size.sm, textAlign: 'center', marginTop: space[2] },
});
