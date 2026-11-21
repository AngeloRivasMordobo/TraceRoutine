import { Tabs, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, type ColorValue } from 'react-native';
import { t } from '@/src/i18n';
import { isTab, noteTabsShown, tabHref, tabToRestore } from '@/src/navigation/links';
import { appStore, useAppStore } from '@/src/store/appStore';
import { UIIcon, type UIIconKey } from '@/src/ui/icons';
import { usePressState } from '@/src/ui/states';
import { useTheme } from '@/src/ui/theme';
import { accentRamp, focusRing, font, stateFill } from '@/src/ui/tokens';

const icon = (name: UIIconKey) =>
  function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <UIIcon name={name} color={color} size={19} weight={focused ? 'fill' : 'regular'} />;
  };

/**
 * The middle slot of the design's bottom bar: a raised circular "+" with an accent
 * ring and glow. It takes a tab slot so the four labelled tabs sit either side of
 * it, but it opens the editor rather than switching tab.
 */
function PlusTabButton() {
  const th = useTheme();
  const router = useRouter();
  // An accent ring, as a primary button is: hovered and pressed it takes a primary's tint, mixed into its ground (TR-150).
  const ui = usePressState();
  return (
    <View style={styles.plusSlot}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('editor.newTitle')}
        onPress={() => router.push('/editor')}
        hitSlop={2} // a 40-point circle, taking taps over 44 (TR-75)
        {...ui.handlers}
        style={[
          styles.plus,
          { backgroundColor: stateFill(th, 'primary', ui, { ground: th.bg }) ?? th.bg, borderColor: accentRamp[500], shadowColor: accentRamp[500] },
          ui.focused && focusRing(th),
        ]}>
        <UIIcon name="plus" color={th.navActive} size={18} />
      </Pressable>
    </View>
  );
}

export default function TabLayout() {
  const th = useTheme();
  const router = useRouter();
  useAppStore((s) => s.lang); // re-render on language change
  // The tab the app was left on (TR-146), read as the tabs first draw: Today's own focus, which comes next, saves
  // over it. A link the app was launched with chose the screen and wins (src/navigation/links.ts). Only the launch's
  // first tabs reopen on it: tabs that mount later, over another screen, open where they were sent.
  const [restore] = useState(() => tabToRestore(appStore.lastTab()));
  useEffect(() => {
    noteTabsShown(); // once the tabs are on screen, so a draw React throws away uses nothing up
    // On the web the address bar says where the app is.
    if (restore && Platform.OS !== 'web') router.navigate(tabHref(restore));
  }, [restore, router]);
  return (
    <Tabs
      screenListeners={({ route }) => ({
        focus: () => {
          if (isTab(route.name)) appStore.setLastTab(route.name);
        },
      })}
      screenOptions={{
        headerShown: false,
        // The canvas's accent-300 and neutral-600 on the dark bar; deeper steps on the light one, where the tabs read at
        // 4.5:1 or more and the shown one stands apart (TR-134).
        tabBarActiveTintColor: th.navActive,
        tabBarInactiveTintColor: th.navInactive,
        tabBarStyle: { backgroundColor: th.chrome, borderTopColor: th.surface2 },
        tabBarLabelStyle: { fontFamily: font.medium, fontSize: 9.5 },
        sceneStyle: { backgroundColor: th.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: t('tabs.today'), tabBarIcon: icon('today') }} />
      <Tabs.Screen name="month" options={{ title: t('tabs.month'), tabBarIcon: icon('month') }} />
      <Tabs.Screen name="new" options={{ title: '', tabBarButton: () => <PlusTabButton /> }} />
      <Tabs.Screen name="stats" options={{ title: t('tabs.stats'), tabBarIcon: icon('stats') }} />
      <Tabs.Screen name="settings" options={{ title: t('tabs.settings'), tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  plusSlot: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  plus: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -14, // the canvas lifts the plus above the bar
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
});
