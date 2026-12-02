import { Link, Stack } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '@/src/i18n';
import { usePressState } from '@/src/ui/states';
import { useTheme } from '@/src/ui/theme';
import { focusRing, radius, stateFill } from '@/src/ui/tokens';

/** A link the app has no screen for (traceroutine://today landed here until TR-145). */
export default function NotFoundScreen() {
  const th = useTheme();
  const ui = usePressState();
  return (
    <>
      <Stack.Screen options={{ title: t('notFound.body') }} />
      <View style={[styles.container, { backgroundColor: th.bg }]}>
        <Text style={{ color: th.text }}>{t('notFound.body')}</Text>
        {/* Accent text on the ground takes a deep ramp step, never the base accent (Nocturne readme). dismissTo goes
            back to the tabs under this screen and onto Today: a plain link opened a second copy of the tabs over it,
            which jumped to the tab the app was left on (TR-146). Alone after a cold start, the tabs replace it.
            Accent words with no line, as a ghost button's: pressed or hovered they take its tint, and keyboard focus
            its ring (TR-150). asChild renders a Slot, which rejects an array style on its child. */}
        <Link href="/" dismissTo asChild>
          <Pressable accessibilityRole="link" {...ui.handlers} style={StyleSheet.flatten([styles.goToday, { backgroundColor: stateFill(th, 'ghost', ui) }, ui.focused && focusRing(th)])}>
            <Text style={{ color: th.accentText }}>{t('notFound.goToday')}</Text>
          </Pressable>
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  goToday: { marginTop: 15, borderRadius: radius.sm },
});
