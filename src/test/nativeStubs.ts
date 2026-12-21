/**
 * Stand-ins for the React Native modules the screens import, so a screen can be rendered to static
 * markup in Node (react-dom/server) and a test can read what it shows and press what it offers.
 * Host components keep their children; of the native-only SVG, only a polyline (with its points and colours), a
 * gradient's stops (with their colours) and a line of text (with its colour) draw, inside an `svg` that keeps its
 * children, as a group does. Only for tests:
 * `vi.mock('react-native', async () => (await import('../test/nativeStubs')).reactNativeStub)`.
 */
import { createElement, Fragment, isValidElement, type ReactNode } from 'react';

type Props = {
  children?: ReactNode;
  accessibilityLabel?: string;
  /** What a screen reader adds after a control's label: what it does ("Opens Stats"). */
  accessibilityHint?: string;
  /** What a control is to a screen reader ("button", "switch"…) and its state, written out as role, aria-checked and aria-selected. */
  accessibilityRole?: string;
  accessibilityState?: { checked?: boolean | 'mixed'; selected?: boolean; disabled?: boolean };
  value?: unknown;
  onPress?: () => unknown;
  onLongPress?: () => unknown;
  /** The actions a screen reader offers on a control besides its tap ("Move earlier"…), and what runs them. */
  accessibilityActions?: readonly { name: string; label?: string }[];
  onAccessibilityAction?: (e: { nativeEvent: { actionName: string } }) => unknown;
  disabled?: boolean | null;
  visible?: boolean;
  /** Keyboard behaviour of scroll views and text fields, written out so a test can read it from the markup. */
  keyboardShouldPersistTaps?: string;
  keyboardDismissMode?: string;
  keyboardType?: string;
  autoCorrect?: boolean;
  placeholder?: string;
  /** How many characters a text field takes. */
  maxLength?: number;
  /** A scroll view that scrolls sideways. */
  horizontal?: boolean;
  /** How a KeyboardAvoidingView makes room for the keyboard, and how far it moves where it takes the keyboard to start. */
  behavior?: string;
  keyboardVerticalOffset?: number;
  /** How far past a control a tap still lands on it. */
  hitSlop?: unknown;
  /** The most lines a text takes before it is cut. */
  numberOfLines?: number;
  /** A view a screen reader skips, with all it holds: Android's and iOS's words for it. */
  importantForAccessibility?: string;
  accessibilityElementsHidden?: boolean;
  /** How the end-to-end flows find a control (TR-76). */
  testID?: string;
  underlineColorAndroid?: string | null;
  style?: unknown;
};

/** A prop as a data attribute, or nothing when the screen leaves it unset. */
const attr = (v: unknown) => (v === undefined ? undefined : String(v));
/** A hit slop as a data attribute: a number as it is, insets as "top:7 bottom:7". */
const slopAttr = (v: unknown) =>
  v && typeof v === 'object' ? Object.entries(v).map(([side, n]) => `${side}:${String(n)}`).join(' ') : attr(v);

/** A React Native style (object, nested arrays, falsy entries, or Pressable's function) as one object, unpressed. */
function flatStyle(style: unknown): Record<string, unknown> {
  if (typeof style === 'function') return flatStyle(style({ pressed: false }));
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flatStyle));
  return style && typeof style === 'object' ? (style as Record<string, unknown>) : {};
}

/**
 * Whether the hosts also write out a view's shape: its border's width, its style when it is not solid, and its
 * corners' radius (a Month day in each cell style, TR-98), and an SVG path its outline and paints (a shared image's
 * days, TR-92). Off unless a case turns it on, so the markup every other case reads stays as it is; `resetStubs`
 * leaves it alone.
 */
export const shapes = { on: false };

/**
 * The colours a test may check (a label against its background, a faded view, a focus ring's outline, a border such as
 * a Month day's outline or a focused field's), the bottom padding (a sheet that has to end above the Android
 * navigation bar), the z-index (a view that has to take taps before a later sibling) and the least height (a spacer
 * that keeps a slop off the control above it), as data attributes; and, while `shapes.on`, the view's shape.
 */
const colours = (style: unknown) => {
  const s = flatStyle(style);
  const shape = shapes.on ? { 'data-border-width': attr(s.borderWidth), 'data-border-style': attr(s.borderStyle), 'data-border-radius': attr(s.borderRadius) } : {};
  return { 'data-padding-bottom': attr(s.paddingBottom), 'data-bg': attr(s.backgroundColor), 'data-color': attr(s.color), 'data-opacity': attr(s.opacity), 'data-z-index': attr(s.zIndex), 'data-outline-color': attr(s.outlineColor), 'data-min-height': attr(s.minHeight), 'data-border-color': attr(s.borderColor), ...shape };
};

/** The text inside a node, as a screen reader would read a button without a label. */
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

const host = (tag: string) =>
  function Host({ children, accessibilityLabel, value, keyboardShouldPersistTaps, keyboardDismissMode, keyboardType, autoCorrect, placeholder, maxLength, horizontal, behavior, keyboardVerticalOffset, hitSlop, numberOfLines, importantForAccessibility, accessibilityElementsHidden, underlineColorAndroid, style }: Props) {
    return createElement(
      tag,
      {
        'aria-label': accessibilityLabel,
        'data-value': attr(value),
        'data-keyboard-should-persist-taps': attr(keyboardShouldPersistTaps),
        'data-keyboard-dismiss-mode': attr(keyboardDismissMode),
        'data-keyboard-type': attr(keyboardType),
        'data-auto-correct': attr(autoCorrect),
        'data-placeholder': attr(placeholder),
        'data-max-length': attr(maxLength),
        'data-horizontal': attr(horizontal),
        'data-behavior': attr(behavior),
        'data-keyboard-vertical-offset': attr(keyboardVerticalOffset),
        'data-hit-slop': slopAttr(hitSlop),
        'data-number-of-lines': attr(numberOfLines),
        'data-important-for-accessibility': attr(importantForAccessibility),
        'data-elements-hidden': attr(accessibilityElementsHidden),
        // React Native tints a field's background transparent unless it is told null (TR-173).
        'data-untinted': underlineColorAndroid === null ? 'true' : undefined,
        ...colours(style),
      },
      children,
    );
  };

type ListProps<T> = Props & {
  data: readonly T[];
  renderItem: (info: { item: T; index: number }) => ReactNode;
  keyExtractor?: (item: T, index: number) => string;
  ListHeaderComponent?: ReactNode;
  ListFooterComponent?: ReactNode;
};

const ListHost = host('div');

/** A FlatList that renders every row between its header and footer, inside the same host as a ScrollView. */
function FlatList<T>({ data, renderItem, keyExtractor, ListHeaderComponent, ListFooterComponent, ...rest }: ListProps<T>) {
  const rows = data.map((item, index) => createElement(Fragment, { key: keyExtractor?.(item, index) ?? index }, renderItem({ item, index })));
  return createElement(ListHost, rest, ListHeaderComponent, ...rows, ListFooterComponent);
}

/**
 * Animated values and springs that do nothing: the markup only needs the views. An interpolation is the output for
 * the value it starts at, so a test still reads the colour or the offset the view is drawn with.
 */
class AnimatedValue {
  constructor(public value = 0) {}
  setValue(v: number) { this.value = v; }
  interpolate({ inputRange, outputRange }: { inputRange: number[]; outputRange: (number | string)[] }) {
    const i = inputRange.indexOf(this.value);
    return outputRange[i >= 0 ? i : 0];
  }
}

/**
 * `Platform.OS` is mutable so one test file can render the same screen as iOS and as Android. `Platform.Version` is
 * Android 15's API level on Android and a version string on iOS, as React Native gives them.
 */
export const platform = {
  OS: 'ios' as string,
  get Version(): number | string { return platform.OS === 'android' ? 35 : '26.0'; },
  select: <T,>(o: Record<string, T>): T | undefined => o[platform.OS] ?? o.default,
};

/**
 * Every Pressable of the last renders, by its label (or its text), with its hint, its handlers, its style (unpressed,
 * flattened), its hit slop, the screen reader's actions on it and its test id, when it has one.
 */
export const pressables: {
  label: string;
  testID?: string;
  hint?: string;
  onPress?: () => unknown;
  onLongPress?: () => unknown;
  disabled: boolean;
  style: Record<string, unknown>;
  hitSlop?: unknown;
  actions: { name: string; label?: string }[];
  onAccessibilityAction?: Props['onAccessibilityAction'];
}[] = [];
type AlertButton = { text?: string; onPress?: () => unknown };
/** Every `Alert.alert` call, with the texts of its buttons (and their handlers, for `tapAlert`). */
export const alerts: { title: string; body?: string; buttons: string[]; actions: AlertButton[] }[] = [];

/**
 * Everything told to a screen reader since the last render (`AccessibilityInfo.announceForAccessibility*`), and on iOS
 * whether it was queued behind what VoiceOver was reading.
 */
export const announced: { message: string; queue?: boolean }[] = [];

/** Tap the button `text` of the last alert. */
export function tapAlert(text: string): unknown {
  const button = alerts.at(-1)?.actions.find((b) => b.text === text);
  if (!button) throw new Error(`The last alert has no "${text}" button`);
  return button.onPress?.();
}

/** Press the last rendered control labelled `label`, as a tap would. */
export function press(label: string): unknown {
  const target = [...pressables].reverse().find((p) => p.label === label);
  if (!target?.onPress || target.disabled) throw new Error(`Nothing to press labelled "${label}"`);
  return target.onPress();
}

/** Long-press the last rendered control labelled `label`. */
export function longPress(label: string): unknown {
  const target = [...pressables].reverse().find((p) => p.label === label);
  if (!target?.onLongPress || target.disabled) throw new Error(`Nothing to long-press labelled "${label}"`);
  return target.onLongPress();
}

/** Run the screen reader's action `name` on the last rendered control labelled `label`. */
export function accessibilityAction(label: string, name: string): unknown {
  const target = [...pressables].reverse().find((p) => p.label === label);
  if (!target?.actions.some((a) => a.name === name)) throw new Error(`"${label}" offers no "${name}" action`);
  return target.onAccessibilityAction?.({ nativeEvent: { actionName: name } });
}

/**
 * The URLs the screens handed to the system (`Linking.openURL`), in order, and the schemes of the apps on the fake
 * phone (`Linking.canOpenURL`, which answers for those; https pages always open). A test sets `installed` itself.
 */
export const linking = { opened: [] as string[], installed: new Set<string>() };

export function resetStubs(): void {
  pressables.length = 0;
  alerts.length = 0;
  announced.length = 0;
  linking.opened.length = 0;
}

export const reactNativeStub = {
  Platform: platform,
  View: host('div'),
  Text: host('span'),
  Pressable: function Pressable({ children, accessibilityLabel, accessibilityHint, accessibilityRole, accessibilityState, accessibilityActions, onAccessibilityAction, onPress, onLongPress, disabled, hitSlop, testID, style }: Props) {
    pressables.push({ label: accessibilityLabel ?? textOf(children), ...(testID ? { testID } : {}), hint: accessibilityHint, onPress, onLongPress, disabled: !!disabled, style: flatStyle(style), hitSlop, actions: [...(accessibilityActions ?? [])], onAccessibilityAction });
    return createElement(
      'button',
      { 'aria-label': accessibilityLabel, role: accessibilityRole, 'aria-checked': attr(accessibilityState?.checked), 'aria-selected': attr(accessibilityState?.selected), ...colours(style) },
      children,
    );
  },
  ScrollView: host('div'),
  FlatList,
  Animated: {
    View: host('div'),
    Value: AnimatedValue,
    spring: () => ({ start: () => {} }),
    timing: () => ({ start: () => {} }),
    sequence: () => ({ start: () => {} }),
  },
  Easing: { bezier: () => (t: number) => t },
  /** Reduce Motion off, as on most phones; what is announced is kept in `announced`. */
  AccessibilityInfo: {
    isReduceMotionEnabled: async () => false,
    addEventListener: () => ({ remove: () => {} }),
    announceForAccessibility: (message: string) => { announced.push({ message }); },
    announceForAccessibilityWithOptions: (message: string, options?: { queue?: boolean }) => { announced.push({ message, queue: options?.queue }); },
  },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  KeyboardAvoidingView: host('div'),
  TextInput: host('input'),
  Switch: host('input'),
  Modal: ({ visible, children }: Props) => (visible ? createElement('dialog', null, children) : null),
  StyleSheet: {
    create: <T,>(s: T): T => s,
    flatten: (s: unknown) => s,
    absoluteFill: {},
    absoluteFillObject: {},
    hairlineWidth: 1,
  },
  Alert: {
    alert: (title: string, body?: string, buttons: AlertButton[] = []) => {
      alerts.push({ title, body, buttons: buttons.map((b) => b.text ?? ''), actions: buttons });
    },
  },
  Linking: {
    openURL: async (url: string) => {
      const scheme = url.split(':')[0];
      if (scheme !== 'https' && scheme !== 'mailto' && scheme !== 'app-settings' && !linking.installed.has(scheme)) throw new Error(`No app handles ${url}`);
      linking.opened.push(url);
    },
    canOpenURL: async (url: string) => linking.installed.has(url.split(':')[0]),
    openSettings: async () => {},
  },
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  /** Android's back button, which nothing presses: the editor listens to it from an effect (TR-159). */
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  useColorScheme: () => 'dark',
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
};

/**
 * react-native-reanimated, for Month's rows (TR-116): an animated view is a plain view, and a layout animation is a
 * builder that animates nothing. Only for tests:
 * `vi.mock('react-native-reanimated', async () => (await import('../test/nativeStubs')).reanimatedStub)`.
 */
const layoutAnimation = { duration: () => layoutAnimation };
export const reanimatedStub = {
  default: { View: host('div') },
  LinearTransition: layoutAnimation,
  FadeOut: layoutAnimation,
  LayoutAnimationConfig: ({ children }: Props) => children,
};

const nothing = () => null;
/** An SVG keeps its children, so a test can read the lines of a chart, and writes out the width it was given. */
const svg = ({ children, width }: Props & { width?: string | number }) => createElement('svg', width === undefined ? null : { 'data-width': width }, children);
/** A rectangle given a width in per cent writes it out (the fill of Month's overall bar); any other draws nothing. */
const rect = ({ width }: { width?: string | number }) => (typeof width === 'string' && width.endsWith('%') ? createElement('rect', { width }) : null);
/** A polyline (Stats' trend, TR-57), with its points and colours written out. */
const polyline = ({ points, fill, stroke }: { points?: string; fill?: string; stroke?: string }) => createElement('polyline', { points, fill, stroke });
/** A gradient keeps its stops, and a stop writes out its colour (the Pro card's tint, TR-133). */
const defs = ({ children }: Props) => createElement('defs', null, children);
const gradient = ({ children }: Props) => createElement('linearGradient', null, children);
const stop = ({ offset, stopColor, stopOpacity }: { offset?: string; stopColor?: string; stopOpacity?: number }) => createElement('stop', { offset, stopColor, stopOpacity });
/** A group draws what it holds, and a line of SVG text keeps its words and its colour (a shared image, TR-92). */
const group = ({ children }: Props) => createElement(Fragment, null, children);
const svgText = ({ children, fill }: Props & { fill?: string }) => createElement('text', { fill }, children);
/**
 * A path draws nothing, as before, unless `shapes.on`: then it writes out its outline, its paints, its line's width
 * and its dashes (the days of a shared image in each cell style, TR-92, TR-98).
 */
const path = ({ d, fill, stroke, strokeWidth, strokeDasharray }: { d?: string; fill?: string; stroke?: string; strokeWidth?: number; strokeDasharray?: readonly number[] }) =>
  shapes.on ? createElement('path', { d, fill, stroke, strokeWidth, strokeDasharray: strokeDasharray?.join(' ') }) : null;
export const svgStub = { default: svg, Svg: svg, Circle: nothing, Defs: defs, LinearGradient: gradient, Rect: rect, Stop: stop, Path: path, G: group, Polyline: polyline, Text: svgText };
