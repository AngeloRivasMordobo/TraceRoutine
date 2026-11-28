import { useRouter } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { track } from '@/src/analytics';
import { t } from '@/src/i18n';
import { appStore, useAppStore } from '@/src/store/appStore';
import { Button, TextLink } from '@/src/ui/components';
import { UIIcon, type UIIconKey } from '@/src/ui/icons';
import { Logo } from '@/src/ui/Logo';
import { useReduceMotion } from '@/src/ui/motion';
import { usePressState } from '@/src/ui/states';
import { useTheme } from '@/src/ui/theme';
import { focusRing, font, radius, space, stateInk, stateLine, track as trackEm } from '@/src/ui/tokens';

/**
 * Three-step onboarding, as the design canvas lays it out: a brand cover, the
 * frequencies the app understands, and the minimum version. Skippable; shown once.
 */
export default function OnboardingScreen() {
  const th = useTheme();
  const router = useRouter();
  const lang = useAppStore((s) => s.lang);
  const { width } = useWindowDimensions();
  const [step, setStep] = useState(0);
  const scroll = useRef<ScrollView>(null);
  // The language pill, as the canvas hovers it: an accent-600 line and accent-300 words; pressed, the shared pressed line.
  const langUi = usePressState();
  // Next slides to the next page; under Reduce Motion it is there at once (TR-75).
  const reduceMotion = useReduceMotion();
  const goTo = (i: number) => { setStep(i); scroll.current?.scrollTo({ x: i * width, animated: !reduceMotion }); };
  const finish = (skipped: boolean) => {
    track(skipped ? 'onboarding_skipped' : 'onboarding_completed');
    appStore.completeOnboarding();
    router.replace('/first-activity');
  };

  const freqs: { icon: UIIconKey; name: string; ex: string }[] = [
    { icon: 'repeat', name: t('onboarding.everyOther'), ex: t('onboarding.exTraining') },
    { icon: 'calendar', name: t('onboarding.mwf'), ex: t('onboarding.exPhysio') },
    { icon: 'shuffle', name: t('onboarding.threePerWeek'), ex: t('onboarding.exReading') },
    { icon: 'cycle', name: t('onboarding.cycles'), ex: t('onboarding.exCycles') },
  ];

  /** The two circles from the canvas: a full day and a minimum day. */
  const dayRow = (full: boolean, label: string, example: string) => (
    <View style={styles.dayRow}>
      <View style={[styles.circle, full ? { backgroundColor: th.hues.sky } : { borderWidth: 1.5, borderColor: th.hues.sky }]}>
        {!full && <View style={[styles.circleHalf, { backgroundColor: th.hues.sky }]} />}
        <UIIcon name="check" color={full ? th.onAccent : th.onHalf} size={full ? 17 : 15} weight="bold" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.dayLabel, { color: th.text }]}>{label}</Text>
        <Text style={[styles.dayExample, { color: th.subtle }]}>{example}</Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]}>
      <View style={styles.top}>
        <Pressable
          onPress={() => appStore.setLang(lang === 'es' ? 'en' : 'es')}
          accessibilityRole="button"
          accessibilityLabel={t('onboarding.language')}
          hitSlop={9} // 26 tall: taps over 44 (TR-75)
          {...langUi.handlers}
          style={[styles.lang, { borderColor: stateLine(th, langUi) }, langUi.focused && focusRing(th)]}>
          <UIIcon name="globe" color={stateInk(th, th.icon, langUi)} size={13} />
          <Text style={[styles.langLabel, { color: stateInk(th, th.icon, langUi) }]}>{lang.toUpperCase()}</Text>
        </Pressable>
      </View>

      <ScrollView
        ref={scroll}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setStep(Math.round(e.nativeEvent.contentOffset.x / width))}
        style={{ flex: 1 }}>
        <Page width={width} cover>
          <Logo size={16} gap={5} />
          <Text style={[styles.brand, { color: th.text }]}>{t('app.name')}</Text>
          <Text style={[styles.tagline, { color: th.accentText }]}>{t('app.tagline')}</Text>
          <Text style={[styles.promise, { color: th.muted }]}>{t('app.promise')}</Text>
        </Page>

        <Page width={width}>
          <Text style={[styles.h, { color: th.text }]}>{t('onboarding.freqTitle')}</Text>
          <Text style={[styles.body, { color: th.muted }]}>{t('onboarding.step1Body')}</Text>
          <View style={{ gap: space[3] }}>
            {freqs.map((f) => (
              <View key={f.name} style={[styles.freqRow, { borderColor: th.line }]}>
                <UIIcon name={f.icon} color={th.kicker} size={16} />
                <Text style={[styles.freqName, { color: th.text }]}>{f.name}</Text>
                <Text style={[styles.freqEx, { color: th.subtle }]}>{f.ex}</Text>
              </View>
            ))}
          </View>
        </Page>

        <Page width={width}>
          <Text style={[styles.h, { color: th.text }]}>{t('onboarding.step2Title')}</Text>
          <Text style={[styles.body, { color: th.muted }]}>{t('onboarding.step2Body')}</Text>
          <View style={[styles.dayCard, { borderColor: th.line }]}>
            {dayRow(true, t('onboarding.normalDay'), t('onboarding.normalExample'))}
            {dayRow(false, t('onboarding.badDay'), t('onboarding.badExample'))}
          </View>
          <Text style={[styles.note, { color: th.accentText }]}>{t('onboarding.step2Note')}</Text>
        </Page>
      </ScrollView>

      <View style={styles.bottom}>
        <View style={styles.dots} accessible accessibilityRole="progressbar" accessibilityLabel={t('onboarding.step', { n: step + 1 })} accessibilityValue={{ min: 1, max: 3, now: step + 1 }}>
          {[0, 1, 2].map((i) => <View key={i} style={[styles.dot, { backgroundColor: i === step ? th.kicker : th.line }]} />)}
        </View>
        {step === 2
          ? <Button testID="onboarding-start" label={t('onboarding.start')} onPress={() => finish(false)} />
          : <Button testID="onboarding-next" label={t('onboarding.next')} onPress={() => goTo(step + 1)} />}
        <TextLink testID="onboarding-skip" label={t('onboarding.skip')} color={th.subtle} onPress={() => finish(true)} style={styles.skip} hitSlop={SKIP_SLOP} />
      </View>
    </SafeAreaView>
  );
}

/** Skip is 32 tall: its taps reach 7 above and below, over 44, short of Next above it (TR-75). */
const SKIP_SLOP = { top: 7, bottom: 7 };

/**
 * One page of the three, as wide as the screen. It scrolls on its own, so text the system makes larger scrolls instead
 * of being cut off (TR-75); with the usual text size it sits centred, as the canvas lays it out.
 */
function Page({ width, cover, children }: { width: number; cover?: boolean; children: ReactNode }) {
  return <ScrollView style={{ width }} contentContainerStyle={[styles.page, cover && styles.cover]}>{children}</ScrollView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // Above the pages, which start where it ends: the language pill's slop reaches 9 below it, and the pager, a later
  // sibling, would take those taps first (TR-75). It draws nothing of its own, so nothing moves on screen.
  top: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: space[6], paddingTop: space[4], zIndex: 1 },
  lang: { flexDirection: 'row', alignItems: 'center', gap: space[1], borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space[4], paddingVertical: space[2] },
  langLabel: { fontFamily: font.medium, fontSize: font.size.xs },
  page: { paddingHorizontal: space[10], paddingTop: space[8], justifyContent: 'center', flexGrow: 1 },
  cover: { alignItems: 'center' },
  brand: { fontFamily: font.medium, fontSize: font.size.brand, letterSpacing: trackEm('title', font.size.brand), marginTop: space[10] },
  tagline: { fontFamily: font.family, fontSize: font.size.md, marginTop: space[4], textAlign: 'center' },
  promise: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 20, marginTop: space[6], maxWidth: 250, textAlign: 'center' },
  h: { fontFamily: font.medium, fontSize: font.size.title, letterSpacing: trackEm('title', font.size.title) },
  body: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 20, marginTop: space[4], marginBottom: space[8] },
  freqRow: { flexDirection: 'row', alignItems: 'center', gap: space[4], borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space[5], paddingVertical: space[4] },
  freqName: { flex: 1, fontFamily: font.medium, fontSize: font.size.sm },
  freqEx: { fontFamily: font.mono, fontSize: font.size.xs },
  dayCard: { borderWidth: 1, borderRadius: radius.md, padding: space[5], gap: space[4] },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  circle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  circleHalf: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%' },
  dayLabel: { fontFamily: font.medium, fontSize: font.size.sm },
  dayExample: { fontFamily: font.family, fontSize: font.size.xs, marginTop: 2 },
  note: { fontFamily: font.family, fontSize: font.size.label, lineHeight: 18, marginTop: space[6] },
  bottom: { paddingHorizontal: space[10], paddingVertical: space[6], gap: space[4], alignItems: 'stretch' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: space[2] },
  dot: { width: 6, height: 6, borderRadius: 3 },
  skip: { alignItems: 'center', paddingVertical: space[3], borderRadius: radius.md },
});
