/**
 * The banner's slot (TR-165): one adaptive banner as wide as the screen's content, a small "Ad" label above it and
 * "Report this ad" under it. It goes after everything a screen lists, inside its scroll, and takes no space until an
 * ad has loaded: before that, and when none comes, it draws nothing at all, so nothing the user taps moves.
 *
 * The rules are in src/ads/policy.ts: never before onboarding is complete, never on Today while a reminder opened it
 * (until the user leaves Today), asked for the first time only while its screen is on show. Consent and the SDK's
 * start come next (src/ads/runtime.ts); with no consent there is no request. A build without a banner unit, the web
 * and the tests draw nothing and never reach the SDK.
 */
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, Linking, Platform, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Constants from 'expo-constants';
import { SUPPORT_EMAIL } from '../about/links';
import { BANNER_MAX_HEIGHT, adRequestOptions, bannerArmed, type AdPlacement } from '../ads/policy';
import { adReportMailto } from '../ads/report';
import { adsSupported, bannerUnit, ensureAdsReady } from '../ads/runtime';
import { loadAdsSdk } from '../ads/sdk';
import { getLang, t } from '../i18n';
import { reminderOpens, subscribeOpenRequest } from '../reminders/openRequest';
import { useAppStore, usePro } from '../store/appStore';
import { TextLink } from './components';
import { font, space, track } from './tokens';
import { useTheme } from './theme';

/** Reminder opens counted when the user last left Today: Today's banner waits until it is left after a newer one. */
let todayLeftAtOpens = 0;

export function AdSlot({ placement }: { placement: AdPlacement }) {
  // Constant for the session: a build has a unit and the SDK, or never does. Nothing below runs without them.
  if (!adsSupported()) return null;
  return <Banner placement={placement} />;
}

interface Loaded {
  responseId: string | null;
}

function Banner({ placement }: { placement: AdPlacement }) {
  const th = useTheme();
  const focused = useIsFocused();
  const onboarded = useAppStore((s) => s.onboarded);
  usePro(); // bought while the banner is up: it goes at once (`isAdFree`)
  const opens = useSyncExternalStore(subscribeOpenRequest, reminderOpens);
  const [width, setWidth] = useState(0);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [armed, setArmed] = useState(false);
  const failed = useRef(false);

  useEffect(() => {
    if (placement === 'today' && !focused) todayLeftAtOpens = reminderOpens();
  }, [placement, focused]);

  // Armed once asked for in view; kept while the tab sits behind the editor or another tab (no new request then).
  const isArmed = bannerArmed(armed, placement, {
    supported: true,
    onboarded,
    focused,
    fromReminder: placement === 'today' && opens > todayLeftAtOpens,
  });
  if (isArmed !== armed) setArmed(isArmed);

  useEffect(() => {
    if (!isArmed) return;
    let live = true;
    void ensureAdsReady().then((ok) => {
      if (live) setReady(ok);
    });
    return () => {
      live = false;
    };
  }, [isArmed, attempt]);

  // A banner that failed, or had no consent, is asked for again the next time its screen comes into view.
  useEffect(() => {
    if (focused && (failed.current || !ready)) {
      failed.current = false;
      setAttempt((n) => n + 1);
    }
    // Only on coming into view: `ready` and a failure are read as they are then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused]);

  const sdk = loadAdsSdk();
  const unitId = bannerUnit();
  if (!isArmed || !sdk || !unitId) return null;

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && w !== width) setWidth(w);
  };
  const report = () => {
    const url = adReportMailto(
      { format: 'banner', unitId, responseId: loaded?.responseId ?? null, seenAt: Date.now() },
      { lang: getLang(), appVersion: Constants.expoConfig?.version ?? '', platform: `${Platform.OS} ${Platform.Version}` },
    );
    Linking.openURL(url).catch(() => Alert.alert(t('ads.report'), t('ads.reportNoMail', { email: SUPPORT_EMAIL })));
  };

  return (
    <View onLayout={onLayout} style={loaded ? styles.slot : styles.collapsed} testID={`ad-${placement}`}>
      {loaded && <Text style={[styles.label, { color: th.faint }]}>{t('ads.label')}</Text>}
      {ready && width > 0 && (
        <sdk.BannerAd
          key={attempt}
          unitId={unitId}
          size={sdk.BannerAdSize.INLINE_ADAPTIVE_BANNER}
          width={width}
          maxHeight={BANNER_MAX_HEIGHT}
          requestOptions={adRequestOptions()}
          onAdLoaded={(info) => setLoaded({ responseId: info.responseInfo?.responseId ?? null })}
          onAdFailedToLoad={() => {
            failed.current = true;
            setLoaded(null);
          }}
        />
      )}
      {loaded && <TextLink label={t('ads.report')} color={th.subtle} onPress={report} style={styles.report} testID={`ad-${placement}-report`} />}
    </View>
  );
}

const styles = StyleSheet.create({
  // Before an ad loads: as wide as the content (the banner needs the width), no height, no margins.
  collapsed: { alignSelf: 'stretch', overflow: 'hidden', maxHeight: 0 },
  slot: { alignSelf: 'stretch', alignItems: 'center', marginTop: space[8] },
  label: { alignSelf: 'flex-start', fontFamily: font.medium, fontSize: font.size.micro, letterSpacing: track('label', font.size.micro), marginBottom: space[2] },
  report: { alignSelf: 'flex-start', marginTop: space[2], paddingVertical: space[2] },
});
