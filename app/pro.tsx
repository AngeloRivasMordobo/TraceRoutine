import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { privacyPolicyUrl } from '@/src/about/links';
import { adsSupported } from '@/src/ads/runtime';
import { track } from '@/src/analytics';
import { HEALTH_BUILD } from '@/src/health/flag';
import { t } from '@/src/i18n';
import { demoStoreOn, sellsPro } from '@/src/purchases/config';
import { proBenefits, type Plan, type PlanId } from '@/src/purchases/model';
import { buyPro, loadPlans, refreshPurchases, restorePro, useShop } from '@/src/purchases/service';
import { useAppStore, usePro } from '@/src/store/appStore';
import { hasPro } from '@/src/store/entitlements';
import { FREE_ACTIVE_LIMIT } from '@/src/store/limits';
import { Button, Eyebrow, Tag, TextLink, ToastHost } from '@/src/ui/components';
import { haptic } from '@/src/ui/haptics';
import { UIIcon } from '@/src/ui/icons';
import { Logo } from '@/src/ui/Logo';
import { APPLE_TERMS_URL, buyLabel, manageUrl, ownedLine, planPrice, planTerms, storeName } from '@/src/ui/pro/proText';
import { usePressState } from '@/src/ui/states';
import { useTheme } from '@/src/ui/theme';
import { showToast } from '@/src/ui/toast';
import { focusRing, font, mix, radius, space, stateFill, TOUCH } from '@/src/ui/tokens';
import { widgetNative } from '@/src/widget/native';
import NotFoundScreen from './+not-found';

/**
 * TraceRoutine Pro (TR-96), opened from Settings' Pro card, from "About Pro" at the limit and from a locked Pro entry:
 * what Pro adds, the two ways to get it (a year that renews, with the free days the store offers this account, or one
 * payment), "Restore purchases", and for someone who has it, what they have and where to manage it. Every price is
 * the store's own, in the account's currency, and what the button commits to is said above it, never after.
 *
 * Only in a build that sells Pro on this platform (`sellsPro`): in any other the screen does not exist, and a link to
 * it shows what any link the app has no screen for shows. The canvas draws none of it: it is built from Settings' Pro
 * card, Stats' rows and the editor's buttons.
 */
export default function ProRoute() {
  // A QA seed can turn the demo store on or off under the screen; the seed changes the day with it.
  useAppStore((s) => s.today);
  return sellsPro(Platform.OS) ? <ProScreen /> : <NotFoundScreen />;
}

function ProScreen() {
  const th = useTheme();
  const router = useRouter();
  const lang = useAppStore((s) => s.lang);
  usePro(); // drawn again the moment the purchase ends
  const pro = hasPro();
  const { plans, owned } = useShop();
  const [picked, setPicked] = useState<PlanId | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    track('pro_screen');
    void loadPlans();
    // What the account owns, for the lines someone who has Pro reads; a no-op's cost when the launch already asked.
    void refreshPurchases();
  }, []);

  const os = Platform.OS;
  const plan = plans?.find((p) => p.id === picked) ?? plans?.[0] ?? null;
  // Only what this build has: the iPhone widget and the health link are switched on per build.
  const benefits = proBenefits({ ads: adsSupported(), widget: widgetNative !== null, health: HEALTH_BUILD });

  const buy = async () => {
    if (!plan || busy) return;
    setBusy(true);
    const outcome = await buyPro(plan.id);
    setBusy(false);
    if (outcome.status === 'owned') {
      haptic.saved();
      showToast(t('pro.bought'));
    } else if (outcome.status === 'pending') showToast(t('pro.pending'));
    else if (outcome.status === 'failed') showToast(t('pro.failed'));
    // Backed out of the store's sheet: nothing to say.
  };
  const restore = async () => {
    if (busy) return;
    setBusy(true);
    const outcome = await restorePro();
    setBusy(false);
    if (outcome.status === 'owned') {
      haptic.saved();
      showToast(t('pro.bought'));
    } else if (outcome.status === 'none') showToast(t('pro.restoreNone', { store: storeName(os) }));
    else if (outcome.status === 'pending') showToast(t('pro.pending'));
    else if (outcome.status === 'failed') showToast(t('pro.restoreFailed'));
  };
  const open = (url: string) => void Linking.openURL(url).catch(() => {});

  // Opened over the tabs; alone after a link, Settings takes its place.
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/settings'));
  const line = ownedLine(owned);
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: th.bg }]} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Button variant="icon" icon="back" size={32} iconSize={14} glyph={th.textSoft} label={t('pro.back')} onPress={back} testID="pro-back" />
        <Logo size={8} gap={2.5} variant="compact" />
        <Text style={[styles.title, { color: th.text }]} accessibilityRole="header">{t('settings.pro')}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {demoStoreOn() && <Tag label={t('pro.demo')} tone="outline" style={styles.demo} />}
        {pro ? (
          <View testID="pro-owned">
            <Text style={[styles.owned, { color: th.text }]}>{t('pro.bought')}</Text>
            {line && <Text style={[styles.lead, { color: th.muted }]}>{line}</Text>}
            {/* Only a subscription is managed; one payment has nothing to cancel. */}
            {owned?.until && <Button variant="secondary" label={t('pro.manage')} onPress={() => open(manageUrl(os, owned))} style={styles.manage} testID="pro-manage" />}
          </View>
        ) : (
          <Text style={[styles.lead, { color: th.muted }]}>{t('pro.lead')}</Text>
        )}

        <View style={styles.section}>
          <Eyebrow>{t('pro.benefitsTitle')}</Eyebrow>
          {benefits.map((key) => (
            <View key={key} style={styles.benefit}>
              <UIIcon name="check" color={th.accentText} size={14} />
              <Text style={[styles.benefitText, { color: th.text }]}>{t(key, { limit: FREE_ACTIVE_LIMIT })}</Text>
            </View>
          ))}
        </View>

        {!pro && (
          <View style={styles.section}>
            {plans === null ? (
              <Text style={[styles.note, { color: th.subtle }]}>{t('pro.loading')}</Text>
            ) : !plan ? (
              <>
                <Text style={[styles.note, { color: th.subtle }]}>{t('pro.unavailable')}</Text>
                <Button variant="secondary" label={t('pro.retry')} onPress={() => void loadPlans()} style={styles.retry} testID="pro-retry" />
              </>
            ) : (
              <>
                <View accessibilityRole="radiogroup" accessibilityLabel={t('pro.plansLabel')} style={styles.plans}>
                  {plans.map((p) => (
                    <PlanCard key={p.id} plan={p} on={p.id === plan.id} onPress={() => setPicked(p.id)} />
                  ))}
                </View>
                {/* What the button commits to, before the button. */}
                <Text style={[styles.terms, { color: th.muted }]}>{planTerms(plan, os)}</Text>
                <Button label={buyLabel(plan)} onPress={() => void buy()} disabled={busy} style={styles.buy} testID="pro-buy" />
              </>
            )}
            <TextLink label={t('pro.restore')} color={th.accentText} onPress={() => void restore()} style={styles.link} testID="pro-restore" />
          </View>
        )}

        <View style={styles.legal}>
          {/* Apple applies its standard licence to an app with none of its own, and asks a subscription's screen to link it. */}
          {os === 'ios' && <TextLink label={t('pro.terms')} color={th.subtle} onPress={() => open(APPLE_TERMS_URL)} style={styles.link} testID="pro-terms" />}
          <TextLink label={t('pro.privacy')} color={th.subtle} onPress={() => open(privacyPolicyUrl(lang))} style={styles.link} testID="pro-privacy" />
        </View>
      </ScrollView>
      <ToastHost />
    </SafeAreaView>
  );
}

/**
 * One way to get Pro: its name and what it costs, in the store's words. A radio: the chosen one takes the accent line
 * and a tint of it, mixed into the ground so a press can mix its own tint in (TR-150).
 */
function PlanCard({ plan, on, onPress }: { plan: Plan; on: boolean; onPress: () => void }) {
  const th = useTheme();
  const ui = usePressState();
  const ground = on ? mix(th.bg, th.accent, 0.1) : undefined;
  const name = t(plan.id === 'annual' ? 'pro.planAnnual' : 'pro.planLifetime');
  const price = planPrice(plan);
  return (
    <Pressable
      testID={`pro-plan-${plan.id}`}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={`${name}, ${price}`}
      accessibilityState={{ checked: on, selected: on }}
      {...ui.handlers}
      style={[styles.plan, { borderColor: on ? th.accent : th.line, backgroundColor: stateFill(th, 'secondary', ui, { ground }) ?? ground }, ui.focused && focusRing(th)]}>
      <View style={[styles.radio, { borderColor: on ? th.accent : th.line }]}>{on && <View style={[styles.dot, { backgroundColor: th.accent }]} />}</View>
      <View style={styles.planText}>
        <Text style={[styles.planName, { color: th.text }]}>{name}</Text>
        <Text style={[styles.planPrice, { color: th.muted }]}>{price}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[4], paddingHorizontal: space[6], paddingVertical: space[4] },
  title: { fontFamily: font.medium, fontSize: font.size.lg },
  body: { padding: space[6], paddingBottom: space[12] },
  demo: { marginBottom: space[4] },
  lead: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19 },
  owned: { fontFamily: font.medium, fontSize: font.size.body, marginBottom: space[2] },
  manage: { marginTop: space[5] },
  section: { marginTop: space[8] },
  benefit: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3], marginTop: space[3] },
  benefitText: { flex: 1, fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19 },
  note: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19 },
  retry: { marginTop: space[4] },
  plans: { gap: space[3] },
  plan: { flexDirection: 'row', alignItems: 'center', gap: space[4], minHeight: TOUCH, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space[5], paddingVertical: space[4] },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  planText: { flex: 1 },
  planName: { fontFamily: font.medium, fontSize: font.size.body },
  planPrice: { fontFamily: font.family, fontSize: font.size.sm, lineHeight: 19, marginTop: 2 },
  terms: { fontFamily: font.family, fontSize: font.size.meta, lineHeight: 17, marginTop: space[5] },
  buy: { marginTop: space[4] },
  link: { minHeight: TOUCH, justifyContent: 'center', alignSelf: 'flex-start' },
  legal: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space[6], marginTop: space[6] },
});
