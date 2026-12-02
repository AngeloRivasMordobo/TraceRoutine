import { Tabs, useRouter } from 'expo-router';
import type { BottomTabBarButtonProps } from 'expo-router/tabs';
import { createContext, useContext, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ColorValue } from 'react-native';
import { track } from '@/src/analytics';
import { t } from '@/src/i18n';
import { isTab, noteTabsShown, tabHref, tabToRestore } from '@/src/navigation/links';
import { appStore, useAppStore } from '@/src/store/appStore';
import { UIIcon, type UIIconKey } from '@/src/ui/icons';
import { usePressState } from '@/src/ui/states';
import { useTheme } from '@/src/ui/theme';
import { accentRamp, focusRing, font, stateFill, stateInk, type InteractionState } from '@/src/ui/tokens';

/** Whether the button a tab's icon and label are drawn in is pressed, hovered or holding keyboard focus (TabButton). */
const TabState = createContext<InteractionState>({});

/**
 * The ink of a tab's icon or label: the bar's at rest, and always on the tab shown; hovered or pressed, a tab not
 * shown turns the accent text, as the canvas hovers the tab bar (TR-150).
 */
function useTabInk(rest: ColorValue, shown: boolean): ColorValue {
  const th = useTheme();
  const state = useContext(TabState);
  return shown || typeof rest !== 'string' ? rest : stateInk(th, rest, state);
}

/** React Navigation draws a tab's icon twice, shown and not, and fades between them; `focused` says which copy. */
const icon = (name: UIIconKey) =>
  function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <TabGlyph name={name} color={color} shown={focused} />;
  };

function TabGlyph({ name, color, shown }: { name: UIIconKey; color: ColorValue; shown: boolean }) {
  return <UIIcon name={name} color={useTabInk(color, shown)} size={19} weight={shown ? 'fill' : 'regular'} />;
}

/**
 * A tab's label, drawn here so it can take its button's state, as React Navigation draws one: a line, centred, in the
 * bar's 9.5, beside the icon where the bar is wide (a tablet). On iOS it keeps that size at any text size, since
 * holding the tab shows its name large.
 */
function TabLabel({ color, shown, position, children }: { color: ColorValue; shown: boolean; position: 'beside-icon' | 'below-icon'; children: string }) {
  return (
    <Text numberOfLines={1} allowFontScaling={Platform.OS !== 'ios'} style={[styles.label, position === 'beside-icon' && styles.labelBeside, { color: useTabInk(color, shown) }]}>
      {children}
    </Text>
  );
}

/**
 * A labelled tab's button. React Navigation's own showed nothing pressed on iOS and a black ripple on Android, and left
 * keyboard focus to the platform; this one takes the app's states (TR-150). Its icon and label read them (TabState),
 * and keyboard focus rings it 2 inside, since the tabs touch. React Navigation's press looks and its web link are
 * dropped; the rest it gives the button is kept: its name for a screen reader, its role, its selected state and the
 * large name iOS shows while it is held.
 */
function TabButton({ children, style, ref, href, android_ripple, pressColor, pressOpacity, hoverEffect, onPressIn, onPressOut, onHoverIn, onHoverOut, onFocus, onBlur, ...rest }: BottomTabBarButtonProps) {
  const th = useTheme();
  const ui = usePressState({ onPressIn, onPressOut, onHoverIn, onHoverOut, onFocus, onBlur });
  return (
    <TabState.Provider value={ui}>
      <Pressable {...rest} {...ui.handlers} style={[style, ui.focused && focusRing(th, true)]}>
        {children}
      </Pressable>
    </TabState.Provider>
  );
}

/** The bar's slots in order, the "+" among them, and the title and glyph of each labelled tab. */
const SLOTS = ['index', 'month', 'new', 'stats', 'settings'] as const;
const LABELLED = {
  index: { title: 'tabs.today', glyph: 'today' },
  month: { title: 'tabs.month', glyph: 'month' },
  stats: { title: 'tabs.stats', glyph: 'stats' },
  settings: { title: 'tabs.settings', glyph: 'settings' },
} as const;

/**
 * A labelled tab's options. iOS has no tab role for a view, so React Navigation names a tab "Today, tab, 1 of 5" for
 * VoiceOver, the "+" counted, but only while it draws the label itself. TabLabel draws it now, so the tab is given that
 * name here, in the app's language. Its button's test id (`tab-today`, `tab-month`…) is how the end-to-end flows of
 * .maestro/ find it in either language (TR-76); it changes nothing on screen.
 */
function tab(slot: keyof typeof LABELLED) {
  const title = t(LABELLED[slot].title);
  const named = t('tabs.named', { name: title, n: SLOTS.indexOf(slot) + 1, count: SLOTS.length });
  return {
    title,
    tabBarIcon: icon(LABELLED[slot].glyph),
    tabBarAccessibilityLabel: Platform.OS === 'ios' ? named : undefined,
    tabBarButtonTestID: `tab-${slot === 'index' ? 'today' : slot}`,
  };
}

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
        testID="tab-new"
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
          // Month comes into view: the "open_grid" docs/metrics.md counts, once each time (TR-163).
          if (route.name === 'month') track('open_grid');
        },
      })}
      screenOptions={{
        headerShown: false,
        // The canvas's accent-300 on the dark bar, and neutral-500 for the other tabs, where its neutral-600 read under
        // 4.5:1; deeper steps on the light one. Every tab reads at 4.5:1 or more and the shown one stands apart (TR-134).
        tabBarActiveTintColor: th.navActive,
        tabBarInactiveTintColor: th.navInactive,
        tabBarStyle: { backgroundColor: th.chrome, borderTopColor: th.surface2 },
        // The four labelled tabs; the "+" brings its own button.
        tabBarButton: (props) => <TabButton {...props} />,
        tabBarLabel: ({ color, focused, position, children }) => <TabLabel color={color} shown={focused} position={position}>{children}</TabLabel>,
        sceneStyle: { backgroundColor: th.bg },
      }}>
      <Tabs.Screen name="index" options={tab('index')} />
      <Tabs.Screen name="month" options={tab('month')} />
      <Tabs.Screen name="new" options={{ title: '', tabBarButton: () => <PlusTabButton /> }} />
      <Tabs.Screen name="stats" options={tab('stats')} />
      <Tabs.Screen name="settings" options={tab('settings')} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: font.medium, fontSize: 9.5, textAlign: 'center' },
  /** React Navigation's spacing for a label beside its icon. */
  labelBeside: { marginStart: 5, marginEnd: 12, lineHeight: 24 },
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
