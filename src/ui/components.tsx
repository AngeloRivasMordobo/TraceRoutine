/**
 * Base components (Nocturne): outlined buttons (an icon one too), cards, tags, segmented control, the toast.
 * Every color comes from the theme; every size from the tokens.
 */
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { t } from '../i18n';
import { UIIcon, type UIIconKey } from './icons';
import { useReduceMotion } from './motion';
import { usePressState } from './states';
import { useTheme } from './theme';
import { useToast } from './toast';
import { DISABLED_OPACITY, elevation, focusRing, font, neutral, radius, space, stateFill, stateInk, stateLine, TOUCH, track } from './tokens';

type ButtonProps = PressableProps & { label: string; tone?: 'accent' | 'danger'; style?: StyleProp<ViewStyle> } & (
  | { variant?: 'primary' | 'secondary' | 'ghost'; icon?: never; glyph?: never; size?: never; iconSize?: never }
  | {
      /** A round outlined button round one glyph; `label` is what a screen reader says. */
      variant: 'icon';
      icon: UIIconKey;
      /** The glyph's colour: the theme's icon grey unless the button names its own (the editor's back). */
      glyph?: string;
      /** The circle's width, as the canvas draws each one (Month's 34, the editor's back 32, Stats' arrows 26). */
      size: number;
      iconSize?: number;
    }
);

/**
 * Nocturne's button, outlined and never filled: primary (an accent outline), secondary (a hairline, in the text
 * colour), ghost (no line) or icon (a hairline circle round a glyph, TR-148). `tone="danger"` draws a primary or a
 * ghost in the danger colour (Delete all data, Delete). Hovered, pressed, focused and disabled, it looks as every
 * control does (tokens.ts, TR-150): an icon button changes its line, as the canvas hovers its round buttons. An icon
 * button smaller than the touch target takes taps over the rest of it (`TOUCH`).
 */
export function Button({ label, variant = 'primary', tone = 'accent', icon, glyph, size = 0, iconSize, disabled, style, onPressIn, onPressOut, onHoverIn, onHoverOut, onFocus, onBlur, ...rest }: ButtonProps) {
  const th = useTheme();
  const ui = usePressState({ onPressIn, onPressOut, onHoverIn, onHoverOut, onFocus, onBlur });
  const state = disabled ? {} : ui;
  if (variant === 'icon') {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        hitSlop={Math.max(0, (TOUCH - size) / 2)}
        {...ui.handlers}
        style={[styles.iconButton, { width: size, height: size, borderColor: stateLine(th, state), opacity: disabled ? DISABLED_OPACITY : 1 }, ui.focused && focusRing(th), style]}
        {...rest}>
        {icon && <UIIcon name={icon} color={glyph ?? th.icon} size={iconSize} />}
      </Pressable>
    );
  }
  const ink = variant === 'secondary' ? th.text : tone === 'danger' ? th.danger : th.accent;
  const border = variant === 'primary' ? ink : variant === 'secondary' ? th.line : 'transparent';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      {...ui.handlers}
      style={[
        styles.button,
        { borderColor: border, backgroundColor: stateFill(th, variant, state, { ink }) ?? 'transparent', opacity: disabled ? DISABLED_OPACITY : 1 },
        ui.focused && focusRing(th),
        style,
      ]}
      {...rest}>
      <Text style={[styles.buttonLabel, { color: ink }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * A control that is only words (Unarchive, Skip, Not now): in `color` at rest, the accent text hovered or pressed, as
 * the canvas hovers Settings' rows (TR-150).
 */
export function TextLink({ label, color, onPress, style, hitSlop, testID, accessibilityLabel }: { label: string; color: string; onPress: () => void; style?: StyleProp<ViewStyle>; hitSlop?: PressableProps['hitSlop']; testID?: string; accessibilityLabel?: string }) {
  const th = useTheme();
  const ui = usePressState();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} hitSlop={hitSlop} {...ui.handlers} style={[style, ui.focused && focusRing(th)]}>
      <Text style={[styles.link, { color: stateInk(th, color, ui) }]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const th = useTheme();
  return <View style={[styles.card, { backgroundColor: th.surface, borderColor: th.line }, style]}>{children}</View>;
}

export function Tag({ label, tone = 'neutral', style }: { label: string; tone?: 'accent' | 'neutral' | 'outline'; style?: StyleProp<ViewStyle> }) {
  const th = useTheme();
  const bg = tone === 'accent' ? th.accentTint : tone === 'neutral' ? th.surface2 : 'transparent';
  const color = tone === 'accent' ? th.accentTagText : tone === 'neutral' ? th.text : th.accent;
  return (
    <View style={[styles.tag, { backgroundColor: bg, borderColor: tone === 'outline' ? th.accent : 'transparent' }, style]}>
      <Text style={[styles.tagLabel, { color }]}>{label}</Text>
    </View>
  );
}

/** A section label inside a screen — muted, as the design draws its group labels. */
export function Eyebrow({ children }: { children: string }) {
  const th = useTheme();
  return <Text style={[styles.eyebrow, { color: th.muted }]}>{children.toUpperCase()}</Text>;
}

/** The screen kicker above each title: accent, 10.5 px, wide tracking. */
export function Kicker({ children }: { children: string }) {
  const th = useTheme();
  return <Text style={[styles.kicker, { color: th.kicker }]}>{children.toUpperCase()}</Text>;
}

/** The screen title under a Kicker. */
export function Title({ children }: { children: string }) {
  const th = useTheme();
  return <Text style={[styles.title, { color: th.text }]}>{children}</Text>;
}

/**
 * Progress bar. The month's global bar is the accent gradient the design uses;
 * `solid` gives Today's flat accent fill. Both are the theme's meter colours (TR-147).
 *
 * The gradient is drawn by an SVG as wide as the track, and the fill is the width of the rectangle inside it. On iOS
 * an SVG whose own frame changes keeps the picture it drew first, so a fill sized by a view around the SVG stayed at
 * the length Month first showed while the number beside it moved on (TR-80's video, 2026-12-02). The SVG's frame
 * now never changes with the percentage: only the rectangle's width does, and a changed prop is drawn again.
 */
export function Bar({ pct, height = 5, solid }: { pct: number; height?: number; solid?: boolean }) {
  const th = useTheme();
  const w = Math.max(0, Math.min(100, pct));
  return (
    <View style={[styles.barTrack, { backgroundColor: th.surface2, height, borderRadius: height / 2 }]}>
      {solid ? (
        <View style={{ width: `${w}%`, height: '100%', borderRadius: height / 2, overflow: 'hidden' }}>
          <View style={{ flex: 1, backgroundColor: th.meter }} />
        </View>
      ) : (
        <Svg width="100%" height={height}>
          <Defs>
            <LinearGradient id="barFill" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={th.meterGradient[0]} />
              <Stop offset="1" stopColor={th.meterGradient[1]} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={`${w}%`} height={height} rx={height / 2} fill="url(#barFill)" />
        </Svg>
      )}
    </View>
  );
}

/** The consistency donut the design puts on Stats. */
export function Ring({ pct, size = 104, stroke = 7, radius: radius_, children }: { pct: number | null; size?: number; stroke?: number; radius?: number; children?: React.ReactNode }) {
  const th = useTheme();
  // The canvas draws r = 44 in a 104 box; keep that ratio at any size.
  const r = radius_ ?? size * (44 / 104);
  const c = 2 * Math.PI * r;
  const on = (Math.max(0, Math.min(100, pct ?? 0)) / 100) * c;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={th.surface2} strokeWidth={stroke} />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={th.meter}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${on} ${c - on}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={StyleSheet.absoluteFill}>
        <View style={styles.ringCenter}>{children}</View>
      </View>
    </View>
  );
}

/** One option of a Seg: its test id is for the end-to-end flows and changes nothing on screen. */
interface SegChoice<T extends string> {
  value: T;
  label: string;
  /** A small label after the option's words: the "Pro" of an option that needs TraceRoutine Pro (src/store/entitlements.ts). */
  tag?: string;
  /** What a screen reader adds after the option's name: where a tap leads when it is not to the option itself. */
  hint?: string;
  testID?: string;
}

/**
 * Nocturne's segmented control. With `tabs` its options are the tabs of a screen (the new-activity screen's "New" and
 * "Templates", TR-93): they look the same, and a screen reader names them tabs instead of choices. iOS has no tab
 * role for a view, so there each is named as the tab bar names its own, "New, tab, 1 of 2", in the app's language
 * (app/(tabs)/_layout.tsx); TalkBack says the role itself.
 */
export function Seg<T extends string>({
  options,
  value,
  onChange,
  tabs,
}: {
  options: SegChoice<T>[];
  value: T;
  onChange: (v: T) => void;
  tabs?: boolean;
}) {
  const th = useTheme();
  return (
    <View style={[styles.seg, { borderColor: th.line }]} accessibilityRole={tabs ? 'tablist' : 'radiogroup'}>
      {options.map((o, i) => {
        const said = o.tag ? `${o.label}, ${o.tag}` : o.label;
        const name = tabs && Platform.OS === 'ios' ? t('tabs.named', { name: said, n: i + 1, count: options.length }) : o.tag ? said : undefined;
        return <SegOption key={o.value} label={o.label} name={name} tag={o.tag} hint={o.hint} testID={o.testID} role={tabs ? 'tab' : 'radio'} on={o.value === value} first={i === 0} onPress={() => onChange(o.value)} />;
      })}
    </View>
  );
}

/**
 * One option of a Seg: the chosen one on the accent tint. Hovered and pressed each takes the secondary tints, the chosen
 * one's mixed into its accent tint (TR-150), and the focus ring inside. A tagged option draws its tag beside its words,
 * and a screen reader hears both ("Templates, Pro"): `name` is what it says when that is more than the words drawn.
 */
function SegOption({ label, name, tag, hint, testID, role, on, first, onPress }: { label: string; name?: string; tag?: string; hint?: string; testID?: string; role: 'radio' | 'tab'; on: boolean; first: boolean; onPress: () => void }) {
  const th = useTheme();
  const ui = usePressState();
  const ground = on ? th.accentTint : undefined;
  const words = <Text style={[styles.segLabel, { color: on ? th.onAccentTint : th.muted }]}>{label}</Text>;
  return (
    <Pressable
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={name}
      accessibilityHint={hint}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      {...ui.handlers}
      style={[
        styles.segItem,
        !first && [styles.segDivider, { borderLeftColor: th.line }],
        { backgroundColor: stateFill(th, 'secondary', ui, { ground }) ?? ground },
        ui.focused && focusRing(th, true),
      ]}>
      {tag ? (
        <View style={styles.segTagged}>
          {words}
          <Tag label={tag} tone="accent" style={styles.segTag} />
        </View>
      ) : (
        words
      )}
    </Pressable>
  );
}

/**
 * The toast of `showToast` (src/ui/toast.ts), as the canvas draws it: one line on a neutral-900 pill with a
 * neutral-700 ring and the md shadow, neutral-200 text at 11.5, at the foot of the screen, rising in over 0.25 s
 * (`trToast`; it simply appears under Reduce Motion). It never takes a tap. Every tab renders one, last in its
 * SafeAreaView, and the editor one over its form, for a Create that goes back to another editor (TR-37).
 * The canvas cuts a line too long for its 340 points with an ellipsis. With a larger text size the words wrap
 * instead, up to 3 lines, centred, on corners of the cards' radius, since the pill's round ends would run into them
 * (TR-132, TR-75): the toast is the only place those words are, and it takes no tap to read the rest.
 */
export function ToastHost() {
  const th = useTheme();
  const toast = useToast();
  const reduceMotion = useReduceMotion();
  const [rise] = useState(() => new Animated.Value(0));
  /** The toast whose words took more than one line, by its id: a new one starts as a pill again. */
  const [wrapped, setWrapped] = useState<number | null>(null);
  const shown = toast !== null;
  useEffect(() => {
    if (!shown) rise.setValue(0);
    else if (reduceMotion) rise.setValue(1);
    else Animated.timing(rise, { toValue: 1, duration: 250, easing: Easing.bezier(0.25, 0.1, 0.25, 1), useNativeDriver: true }).start();
  }, [rise, shown, reduceMotion]);
  if (!toast) return null;
  return (
    <View style={styles.toastSlot}>
      <Animated.View
        style={[
          styles.toast,
          wrapped === toast.id && styles.toastWrapped,
          { backgroundColor: th.surface2 },
          elevation('md', th),
          { opacity: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }), transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] },
        ]}>
        <Text
          style={[styles.toastText, { color: th.name === 'dark' ? neutral[200] : th.text }]}
          numberOfLines={3}
          ellipsizeMode="tail"
          onTextLayout={(e) => {
            const id = e.nativeEvent.lines.length > 1 ? toast.id : null;
            if (id !== wrapped) setWrapped(id);
          }}>
          {toast.message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  toastSlot: { position: 'absolute', left: 0, right: 0, bottom: space[8], alignItems: 'center', paddingHorizontal: space[6], pointerEvents: 'none' },
  toast: { maxWidth: 340, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill },
  toastWrapped: { borderRadius: radius.lg },
  toastText: { fontFamily: font.family, fontSize: font.size.label, lineHeight: 17, textAlign: 'center' },
  button: {
    minHeight: TOUCH,
    paddingHorizontal: space[3] * 1.2,
    paddingVertical: space[3],
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: { fontFamily: font.medium, fontSize: font.size.control },
  iconButton: { borderRadius: radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  link: { fontFamily: font.family, fontSize: font.size.sm },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: space[6] },
  tag: { alignSelf: 'flex-start', borderRadius: radius.tag, borderWidth: 1, paddingHorizontal: space[3], paddingVertical: space[1] },
  tagLabel: { fontFamily: font.medium, fontSize: font.size.xs, letterSpacing: 0.22 },
  eyebrow: { fontFamily: font.medium, fontSize: font.size.xs, letterSpacing: track('label', font.size.xs) },
  kicker: { fontFamily: font.medium, fontSize: font.size.meta, letterSpacing: track('kicker', font.size.meta) },
  title: { fontFamily: font.medium, fontSize: font.size.xl, letterSpacing: track('title', font.size.xl), marginTop: 4 },
  barTrack: { width: '100%', overflow: 'hidden' },
  ringCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  segItem: { flex: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[2] },
  segDivider: { borderLeftWidth: 1 },
  segLabel: { fontFamily: font.medium, fontSize: font.size.label },
  segTagged: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  segTag: { alignSelf: 'center' },
});
