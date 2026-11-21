import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { t } from '@/src/i18n';
import { useTheme } from '@/src/ui/theme';

/** A link the app has no screen for (traceroutine://today landed here until TR-145). */
export default function NotFoundScreen() {
  const th = useTheme();
  return (
    <>
      <Stack.Screen options={{ title: t('notFound.body') }} />
      <View style={[styles.container, { backgroundColor: th.bg }]}>
        <Text style={{ color: th.text }}>{t('notFound.body')}</Text>
        {/* Accent text on the ground takes a deep ramp step, never the base accent (Nocturne readme). */}
        <Link href="/" style={{ color: th.accentText, marginTop: 15 }}>{t('notFound.goToday')}</Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 } });
