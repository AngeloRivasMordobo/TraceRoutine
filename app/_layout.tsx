import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { useFonts } from 'expo-font';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import 'react-native-reanimated';
import { initPostHog } from '@/src/analytics/posthog';
import { initSentry, startSentry, wrapRoot } from '@/src/analytics/sentry';
import { watchStoreForAnalytics } from '@/src/analytics/watch';
import { watchHealth } from '@/src/health/watch';
import { editorScreenId } from '@/src/navigation/links';
import { applyQaSeeds } from '@/src/navigation/qaSeed';
import { startPurchases } from '@/src/purchases/service';
import { peekOpenRequest, subscribeOpenRequest, takeOpenRequest } from '@/src/reminders/openRequest';
import { configureNotifications, rescheduleReminders, watchStoreForReminders } from '@/src/reminders/service';
import { todayEntries } from '@/src/routines/routineModel';
import { startShortcuts } from '@/src/shortcuts/service';
import { startWidget } from '@/src/widget/service';
import { appStore, ensureStore, logLookup, useAppStore } from '@/src/store/appStore';
import { watchMidnight } from '@/src/store/midnight';
import { watchTimer } from '@/src/timer/watch';
import { ThemeProvider, useTheme } from '@/src/ui/theme';

export { ErrorBoundary } from 'expo-router';

// No DSN yet: nothing leaves the phone before the store has read the usage-stats switch (TR-163).
initSentry();

function RootLayout() {
  const themeMode = useAppStore((s) => s.themeMode);
  // The appearance choices of Settings ride on the theme, so every screen follows them as it follows the theme (TR-98).
  const cellStyle = useAppStore((s) => s.cellStyle);
  const accentMode = useAppStore((s) => s.accentMode);
  const ready = useAppStore((s) => s.ready);
  // Nocturne is set in Inter at 400 and 500 — the readme forbids heavier headings.
  // React Native picks a face by family name, so each weight registers under the
  // name src/ui/tokens.ts asks for. Each weight comes from its own entry point: the
  // package root would ship all 18 font files (TR-78, src/release/bundleSize.test.ts).
  const [fontsLoaded] = useFonts({
    Inter: Inter_400Regular,
    'Inter-Medium': Inter_500Medium,
  });

  useEffect(() => {
    let stopWatching: (() => void) | undefined;
    let stopAnalytics: (() => void) | undefined;
    let stopSeeds: (() => void) | undefined;
    let stopTimer: (() => void) | undefined;
    let stopHealth: (() => void) | undefined;
    let stopShortcuts: (() => void) | undefined;
    let stopWidget: (() => void) | undefined;
    let stopPurchases: (() => void) | undefined;
    // Shared with a reminder's background task, which may have loaded the store first (TR-151).
    void ensureStore(__DEV__, Platform.OS).then(async () => {
      // A QA build's seed link waits for the store, the one that launched the app included (TR-76); in any other
      // build none comes (app/+native-intent.tsx).
      stopSeeds = applyQaSeeds(appStore.seedForQa);
      // The store has applied the usage-stats switch: each starts only if analytics may run, the build has its key
      // and the switch is on.
      startSentry();
      initPostHog();
      stopAnalytics = watchStoreForAnalytics();
      // A timer that ended while the app was closed is logged now (TR-168).
      stopTimer = watchTimer(AppState);
      // Days marked from Siri, the Shortcuts app or the app icon (TR-172): logged before the reminders are planned.
      stopShortcuts = startShortcuts();
      // The home-screen widget (TR-91): the days marked on it are logged, and it is drawn again after each change.
      stopWidget = startWidget();
      // The Pro purchase (TR-96): what the store account owns, asked now and at each return to the app. A build that
      // sells nothing on this platform starts nothing and loads no purchase SDK.
      stopPurchases = startPurchases(Platform.OS, AppState);
      try {
        await configureNotifications();
        await rescheduleReminders();
      } finally {
        // Even when this first plan fails, every later change plans the reminders again.
        stopWatching = watchStoreForReminders();
        // Activities linked to the phone's health store (TR-101), once the reminders follow the store: a day it logs
        // loses its reminder. A build without the link starts nothing.
        stopHealth = watchHealth(Platform.OS, AppState);
      }
    });
    // "Today" follows the clock: just after midnight with the app on screen, and at each return to the foreground
    // (midnight, travel) (TR-160). A new day is a store change, which plans the reminders again.
    const stopMidnight = watchMidnight(AppState);
    // Foreground: reschedule reminders in local time.
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void rescheduleReminders();
    });
    return () => { sub.remove(); stopMidnight(); stopWatching?.(); stopAnalytics?.(); stopSeeds?.(); stopTimer?.(); stopHealth?.(); stopShortcuts?.(); stopWidget?.(); stopPurchases?.(); };
  }, []);

  if (!ready || !fontsLoaded) return null; // splash stays visible until the store and Inter have loaded
  return (
    <ThemeProvider mode={themeMode} cellStyle={cellStyle} accentMode={accentMode}>
      <RootStack />
    </ThemeProvider>
  );
}

/**
 * A reminder tapped on its body opens Today, pointing its activity out (TR-152). The request waits in
 * src/reminders/openRequest.ts until the navigator is up; it is taken then, and Today opens only if the tabs are on
 * top. With the editor or the first activity open it is dropped, so a draft is never lost.
 */
function useTodayFromReminders(onboarded: boolean) {
  const request = useSyncExternalStore(subscribeOpenRequest, peekOpenRequest, peekOpenRequest);
  const ready = !!useRootNavigationState()?.key;
  const [top] = useSegments();
  const router = useRouter();
  useEffect(() => {
    if (!request || !ready || !top) return;
    takeOpenRequest();
    if (!onboarded || top !== '(tabs)') return;
    // A routine's reminder opens its run (TR-170), or Today when nothing of it is left to do, or the routine is gone.
    const { routines, activities, logs, today } = appStore.getState();
    if (request.routine && todayEntries(routines, activities, today, logLookup(logs)).some((e) => e.routine.id === request.routine)) {
      router.navigate({ pathname: '/run', params: { id: request.routine } });
    } else {
      appStore.setArea(null); // what was tapped may be of another area than the one being shown (TR-169)
      router.navigate({ pathname: '/', params: request.focus ? { focus: request.focus } : {} });
    }
  }, [request, ready, onboarded, top, router]);
}

function RootStack() {
  const onboarded = useAppStore((s) => s.onboarded);
  const th = useTheme();
  useTodayFromReminders(onboarded);
  return (
    <>
      <StatusBar style={th.name === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ contentStyle: { backgroundColor: th.bg }, headerShown: false }}>
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="first-activity" />
          {/* The advanced stats (TR-97), pushed over the tabs from Stats; without Pro the screen shows nothing of them. */}
          <Stack.Screen name="advanced-stats" />
          {/* TraceRoutine Pro (TR-96), only in a build that sells it; in any other the route shows the not-found screen. */}
          <Stack.Screen name="pro" />
          {/* traceroutine://new over an edit opens a new activity's editor on top, and over a new activity's editor keeps that one (TR-144). */}
          <Stack.Screen name="editor" dangerouslySingular={editorScreenId} options={{ presentation: 'modal' }} />
          {/* Routines (TR-94): their list, opened from Settings, a routine's form, and a run, full screen, opened from Today. */}
          <Stack.Screen name="routines" />
          <Stack.Screen name="routine" />
          <Stack.Screen name="run" />
          {/* Pauses (TR-167), opened from Settings or from a row's menu in Month. */}
          <Stack.Screen name="pauses" />
          {/* The timer of an activity logged in minutes (TR-168), full screen, opened from Today. */}
          <Stack.Screen name="timer" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default wrapRoot(RootLayout);
