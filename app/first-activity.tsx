import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '@/src/i18n';
import { useAppStore } from '@/src/store/appStore';
import { Eyebrow } from '@/src/ui/components';
import { ActivityIcon } from '@/src/ui/icons';
import { useTheme } from '@/src/ui/theme';
import { font, radius, rgba, space, TOUCH, track, type ActivityColor } from '@/src/ui/tokens';

/** `color` is what the editor is prefilled with; the list itself draws every tile in the accent. */
type Suggestion = { key: string; icon: string; color: ActivityColor; preset: string };
const SUGGESTIONS: Suggestion[] = [
  { key: 'train', icon: 'barbell', color: 'amber', preset: 'everyOtherDay' },
  { key: 'treatment', icon: 'pill', color: 'teal', preset: 'everyOtherDay' },
  { key: 'read', icon: 'book', color: 'accent', preset: 'threePerWeek' },
  { key: 'practice', icon: 'guitar', color: 'sky', preset: 'mwf' },
];

/** Guided first activity (TR-71): one tap prefills the editor with a real, non-daily frequency. */
export default function FirstActivityScreen() {
  const th = useTheme();
  const router = useRouter();
  useAppStore((s) => s.lang);
  const open = (s?: Suggestion) => {
    const name = s ? t(`firstActivity.${s.key}`).split(/ (every|cada|3 |tres |lunes|Monday)/)[0] : '';
    router.replace({ pathname: '/editor', params: { first: '1', ...(s ? { preset: s.preset, icon: s.icon, color: s.color, name, end: s.key === 'treatment' ? '21d' : '' } : {}) } });
  };
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Eyebrow>{t('app.name')}</Eyebrow>
        <Text style={[styles.display, { color: th.text }]}>{t('firstActivity.title')}</Text>
        <Text style={[styles.lead, { color: th.muted }]}>{t('firstActivity.body')}</Text>
        <View style={{ marginTop: space[8], gap: space[3] }}>
          {SUGGESTIONS.map((s) => (
            <Pressable key={s.key} onPress={() => open(s)} accessibilityRole="button" style={({ pressed }) => [styles.opt, { borderColor: th.line, backgroundColor: pressed ? th.surface2 : th.surface }]}>
              <View style={[styles.icon, { backgroundColor: rgba(th.accent, 0.14) }]}><ActivityIcon name={s.icon} color={th.accent} /></View>
              <Text style={[styles.optText, { color: th.text }]}>{t(`firstActivity.${s.key}`)}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => open()} accessibilityRole="button" style={({ pressed }) => [styles.opt, { borderColor: th.accent, backgroundColor: pressed ? th.surface2 : 'transparent' }]}>
            <Text style={[styles.optText, { color: th.accent, textAlign: 'center', flex: 1 }]}>{t('firstActivity.other')}</Text>
          </Pressable>
        </View>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => router.replace('/(tabs)')} accessibilityRole="button" style={styles.skip}>
          {({ pressed }) => <Text style={{ color: pressed ? th.text : th.subtle, fontFamily: font.family, fontSize: font.size.sm }}>{t('firstActivity.skip')}</Text>}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  /** flexGrow, not flex: when everything fits, the spacer still keeps "Not now" at the bottom; large text scrolls instead of being cut off (TR-108). */
  content: { flexGrow: 1, padding: space[6] },
  display: { fontFamily: font.medium, fontSize: font.size.title, letterSpacing: track('title', font.size.title), marginTop: space[2] },
  lead: { fontFamily: font.family, fontSize: font.size.md, marginTop: space[3] },
  opt: { flexDirection: 'row', alignItems: 'center', gap: space[4], minHeight: TOUCH + 12, padding: space[4], borderRadius: radius.md, borderWidth: 1 },
  icon: { width: TOUCH, height: TOUCH, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  optText: { flex: 1, fontFamily: font.medium, fontSize: font.size.md },
  skip: { alignItems: 'center', paddingVertical: space[4] },
});
