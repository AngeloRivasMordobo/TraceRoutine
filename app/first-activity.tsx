import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '@/src/i18n';
import { useAppStore } from '@/src/store/appStore';
import { Eyebrow, TextLink } from '@/src/ui/components';
import { ActivityIcon } from '@/src/ui/icons';
import { usePressState } from '@/src/ui/states';
import { useTheme } from '@/src/ui/theme';
import { focusRing, font, radius, rgba, space, stateFill, TOUCH, track, type ActivityColor } from '@/src/ui/tokens';

/** `color` is what the editor is prefilled with; the list itself draws every tile in the accent. */
type Suggestion = { key: string; icon: string; color: ActivityColor; preset: string };
const SUGGESTIONS: Suggestion[] = [
  { key: 'train', icon: 'barbell', color: 'amber', preset: 'everyOtherDay' },
  { key: 'treatment', icon: 'pill', color: 'teal', preset: 'everyOtherDay' },
  { key: 'read', icon: 'book', color: 'accent', preset: 'threePerWeek' },
  { key: 'practice', icon: 'guitar', color: 'sky', preset: 'mwf' },
];

/**
 * Guided first activity (TR-71): one tap prefills the editor with a real, non-daily frequency. A suggestion says the
 * activity and its frequency ("Entrenar día por medio"); the editor's name is the activity alone, which has its own
 * text in each language (`firstActivity.names`). Cut from the suggestion at its frequency words, "Entrenar día por
 * medio" came whole into the name, since no word of "día por medio" was one to cut at.
 */
export default function FirstActivityScreen() {
  const th = useTheme();
  const router = useRouter();
  useAppStore((s) => s.lang);
  const open = (s?: Suggestion) => {
    const name = s ? t(`firstActivity.names.${s.key}`) : '';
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
            <Option key={s.key} testID={`first-${s.key}`} kind="secondary" onPress={() => open(s)}>
              <View style={[styles.icon, { backgroundColor: rgba(th.accent, 0.14) }]}><ActivityIcon name={s.icon} color={th.accent} /></View>
              <Text style={[styles.optText, { color: th.text }]}>{t(`firstActivity.${s.key}`)}</Text>
            </Option>
          ))}
          <Option testID="first-other" kind="primary" onPress={() => open()}>
            <Text style={[styles.optText, { color: th.accent, textAlign: 'center', flex: 1 }]}>{t('firstActivity.other')}</Text>
          </Option>
        </View>
        <View style={{ flex: 1, minHeight: NOT_NOW_SLOP.top }} />
        <TextLink testID="first-skip" label={t('firstActivity.skip')} color={th.subtle} onPress={() => router.replace('/(tabs)')} style={styles.skip} hitSlop={NOT_NOW_SLOP} />
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * "Not now" is 38 tall: its taps reach 4 above and below, over 44 (TR-75). The spacer above it keeps at least those 4,
 * so they never reach "Something else" when large text makes the page scroll and the spacer has no room left.
 */
const NOT_NOW_SLOP = { top: 4, bottom: 4 };

/**
 * A suggestion on its surface, or "Something else" in the accent's outline: hovered and pressed they take the tints of a
 * secondary and a primary button, the suggestion's mixed into its surface so it stays opaque (TR-150).
 */
function Option({ kind, onPress, testID, children }: { kind: 'secondary' | 'primary'; onPress: () => void; testID: string; children: ReactNode }) {
  const th = useTheme();
  const ui = usePressState();
  const primary = kind === 'primary';
  const rest = primary ? 'transparent' : th.surface;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      {...ui.handlers}
      style={[styles.opt, { borderColor: primary ? th.accent : th.line, backgroundColor: stateFill(th, kind, ui, primary ? {} : { ground: th.surface }) ?? rest }, ui.focused && focusRing(th)]}>
      {children}
    </Pressable>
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
