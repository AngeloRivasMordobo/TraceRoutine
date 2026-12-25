/**
 * Small controls shared by the editor, Today, Month and Settings: bottom sheet, stepper, chip, on/off toggle, field
 * label, error text.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Switch, Text, TextInput, View, type PressableProps, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../i18n';
import { useReduceMotion } from './motion';
import { useFieldFocus, usePressState } from './states';
import { useTheme } from './theme';
import { accentRamp, DISABLED_OPACITY, elevation, fieldFocus, fieldRest, focusRing, font, neutral, radius, rgba, space, stateFill, stateLine, TOUCH, track } from './tokens';

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const th = useTheme();
  // Under Reduce Motion the sheet fades in instead of sliding up (TR-75).
  const reduceMotion = useReduceMotion();
  // Android modals are edge to edge: while the app is, React Native draws every modal under the system bars too.
  // A sheet anchored to the bottom ran on behind the navigation bar, so its last button had no room on screen
  // ("Delete anyway", the row menu's "Edit": TR-112, TR-114). Its padding now clears the bar. iOS is unchanged.
  const navBar = useSafeAreaInsets().bottom;
  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? 'fade' : 'slide'} onRequestClose={onClose}>
      {/* The keyboard covered a field in a sheet (the value, a day's note, the words for "Other", the typed DELETE)
          and the button under it: iOS lays the keyboard over the modal, and Android no longer shrinks a window drawn
          edge to edge (TR-121, TR-42). The sheet now rides up on top of the keyboard and the backdrop shrinks. On both
          the modal fills the screen, so the view measures the keyboard in screen coordinates. On Android the space it
          measures counts the navigation bar under the keyboard, which the sheet's padding already clears, so the
          offset takes the bar off once. */}
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={Platform.OS === 'android' ? -navBar : 0} style={styles.fill}>
        {/* A screen reader finds the backdrop as a button that closes, in the app's language (TR-75). */}
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('app.close')} />
        <View style={[styles.sheet, { backgroundColor: th.surface, paddingBottom: space[12] + (Platform.OS === 'android' ? navBar : 0) }, elevation('lg', th)]}>
          <View style={[styles.grab, { backgroundColor: th.line }]} />
          {!!title && <Text style={[styles.sheetTitle, { color: th.text }]}>{title}</Text>}
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** `by` is what each tap adds or takes away, and `text` the number as it is written ("7,5"). */
export function Stepper({ value, min, max, by = 1, text = String(value), onChange, accessibilityLabel }: { value: number; min: number; max: number; by?: number; text?: string; onChange: (v: number) => void; accessibilityLabel: string }) {
  const th = useTheme();
  const step = (delta: number) => () => onChange(Math.min(max, Math.max(min, value + delta)));
  return (
    <View style={styles.stepper}>
      <StepButton glyph="−" label={`${accessibilityLabel} −`} disabled={value <= min} onPress={step(-by)} />
      <Text style={[styles.stepValue, { color: th.accentText }]} accessibilityLabel={`${accessibilityLabel}: ${text}`}>{text}</Text>
      <StepButton glyph="+" label={`${accessibilityLabel} +`} disabled={value >= max} onPress={step(by)} />
    </View>
  );
}

/** A stepper's − or +: the canvas's 26-point outlined circle, its line the shared pressed one, dimmed at the end of the range. */
function StepButton({ glyph, label, disabled, onPress }: { glyph: string; label: string; disabled: boolean; onPress: () => void }) {
  const th = useTheme();
  const ui = usePressState();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={9}
      {...ui.handlers}
      style={[styles.stepBtn, { borderColor: stateLine(th, disabled ? {} : ui) }, disabled && { opacity: DISABLED_OPACITY }, ui.focused && focusRing(th)]}>
      <Text style={[styles.stepGlyph, { color: th.textSoft }]}>{glyph}</Text>
    </Pressable>
  );
}

type ChipProps = Pick<PressableProps, 'onPress' | 'onLongPress' | 'delayLongPress' | 'onPressOut' | 'accessibilityActions' | 'onAccessibilityAction' | 'accessibilityHint' | 'testID'> & {
  label: string;
  on?: boolean;
  accessibilityLabel?: string;
  /** Laid over the chip's own look, as a cycle step does while it is dragged (TR-137). */
  style?: StyleProp<ViewStyle>;
};

/**
 * A chip: chosen, on the accent tint; otherwise a hairline. Hovered and pressed it takes the secondary tints, a chosen
 * one's mixed into its accent tint, so it still reads as chosen (a cycle's step, which a tap removes, TR-150). It is 36
 * tall, and lines of chips are 5.6 apart: it takes taps above and below it halfway to the next line, over 41.6 points
 * (TR-75). With 4 on each side, two lines shared 2.4 points, and the lower chip took a tap nearer the upper one.
 */
const CHIP_SLOP = { top: space[2] / 2, bottom: space[2] / 2 };
export function Chip({ label, on, accessibilityLabel, style, onPressOut, ...handlers }: ChipProps) {
  const th = useTheme();
  const ui = usePressState({ onPressOut });
  const ground = on ? th.accentTint : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!on }}
      hitSlop={CHIP_SLOP}
      {...handlers}
      {...ui.handlers}
      style={[
        styles.chip,
        { borderColor: on ? th.accentLine : th.line, backgroundColor: stateFill(th, 'secondary', ui, { ground }) ?? ground ?? 'transparent' },
        ui.focused && focusRing(th),
        style,
      ]}>
      <Text style={[styles.chipLabel, { color: on ? th.onAccentTint : th.icon }]}>{label}</Text>
    </Pressable>
  );
}

/** The canvas's toggle: a 40 × 23 track with 2.5 of padding around an 18-point knob. */
const TOGGLE = { width: 40, height: 23, padding: 2.5, knob: 18 } as const;
/** Around the toggle, so a tap lands on a 48 × 48 area. */
const TOGGLE_SLOP = { top: 12.5, bottom: 12.5, left: 4, right: 4 };

/**
 * An on/off switch, named for the screen reader by `accessibilityLabel` (the editor's reminder, Settings' morning
 * summary and usage stats).
 * - iOS: the system switch, in the accent colours.
 * - Android: the canvas's toggle, drawn here: a 40 × 23 pill track (accent-600 when on) with an 18-point knob. The
 *   system switch there is a SwitchCompat, which names its state in the phone's language rather than the app's:
 *   with the app in English on a Spanish phone it read "ACTIVAR" / "DESACTIVAR" (TR-135, TR-111), and it had no
 *   label. This one is still a switch to TalkBack (role "switch", checked or not) and its name is the app's;
 *   TalkBack's own words for the role and the state follow the phone's language, as they do for every switch.
 */
export function Toggle(props: ToggleProps) {
  const th = useTheme();
  if (Platform.OS === 'android') return <CanvasToggle {...props} />;
  const { value, onValueChange, accessibilityLabel } = props;
  return <Switch value={value} onValueChange={onValueChange} trackColor={{ true: accentRamp[600], false: th.line }} thumbColor={knobColor(th)} accessibilityLabel={accessibilityLabel} />;
}

type ToggleProps = { value: boolean; onValueChange: (on: boolean) => void; accessibilityLabel: string };
const knobColor = (th: ReturnType<typeof useTheme>) => (th.name === 'dark' ? neutral[100] : th.text);

/**
 * Android's toggle: the track and the knob slide over the canvas's 0.2 s with CSS `ease`, or jump under Reduce Motion.
 * Hovered or pressed, the track takes a secondary control's tint, mixed into its colour off or on; the knob stays (TR-150).
 */
function CanvasToggle({ value, onValueChange, accessibilityLabel }: ToggleProps) {
  const th = useTheme();
  const reduceMotion = useReduceMotion();
  const [on] = useState(() => new Animated.Value(value ? 1 : 0));
  useEffect(() => {
    if (reduceMotion) on.setValue(value ? 1 : 0);
    else Animated.timing(on, { toValue: value ? 1 : 0, duration: 200, easing: Easing.bezier(0.25, 0.1, 0.25, 1), useNativeDriver: false }).start();
  }, [on, value, reduceMotion]);
  const ui = usePressState();
  const track = (ground: string) => stateFill(th, 'secondary', ui, { ground }) ?? ground;
  const backgroundColor = on.interpolate({ inputRange: [0, 1], outputRange: [track(th.line), track(accentRamp[600])] });
  const translateX = on.interpolate({ inputRange: [0, 1], outputRange: [0, TOGGLE.width - 2 * TOGGLE.padding - TOGGLE.knob] });
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={accessibilityLabel}
      hitSlop={TOGGLE_SLOP}
      {...ui.handlers}
      style={ui.focused ? [styles.toggleFrame, focusRing(th)] : undefined}>
      <Animated.View style={[styles.toggle, { backgroundColor }]}>
        <Animated.View style={[styles.knob, { backgroundColor: knobColor(th), transform: [{ translateX }] }]} />
      </Animated.View>
    </Pressable>
  );
}

export function FieldLabel({ children, style }: { children: string; style?: object }) {
  const th = useTheme();
  return <Text style={[styles.label, { color: th.muted }, style]}>{children.toUpperCase()}</Text>;
}

export function Help({ children }: { children: string }) {
  const th = useTheme();
  return <Text style={[styles.help, { color: th.subtle }]}>{children}</Text>;
}

export function ErrorText({ children }: { children?: string | null }) {
  const th = useTheme();
  if (!children) return null;
  return <Text style={[styles.error, { color: th.danger }]}>{children}</Text>;
}

export const inputStyle = (th: ReturnType<typeof useTheme>) => ({
  minHeight: TOUCH,
  paddingHorizontal: space[4],
  paddingVertical: space[3],
  borderRadius: radius.md,
  borderWidth: 1,
  borderColor: th.line,
  backgroundColor: th.surface,
  color: th.text,
  fontSize: font.size.control,
  fontFamily: font.family,
});

/**
 * React Native hides the line Android draws under a text field by tinting the field's whole background transparent, and
 * the tint takes the ring too once the ring is there from the start (`fieldRest`, TR-173). With no tint the line is
 * drawn, under the field's own opaque ground, where nobody sees it. Null, since undefined means "transparent".
 */
const UNTINTED = null as unknown as undefined;

/**
 * The canvas's `.input`: an accent caret, and while it holds focus (it is typed in) the accent border with Nocturne's
 * 2-point accent ring round it, from a tap as from a keyboard (`fieldFocus`, TR-150). Every text field of the app is
 * one. One that can't be edited is dimmed, as a disabled control is.
 */
export function Input({ style, onFocus, onBlur, placeholderTextColor, ...props }: TextInputProps) {
  const th = useTheme();
  const field = useFieldFocus({ onFocus, onBlur });
  return (
    <TextInput
      {...props}
      selectionColor={th.accent}
      cursorColor={th.accent}
      placeholderTextColor={placeholderTextColor ?? th.faint}
      underlineColorAndroid={UNTINTED}
      {...field.handlers}
      style={[inputStyle(th), fieldRest(th), field.focused && fieldFocus(th), props.editable === false && { opacity: DISABLED_OPACITY }, style]}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: rgba(neutral[900], 0.5) },
  sheet: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space[6], gap: space[3] },
  grab: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: space[3] },
  sheetTitle: { fontFamily: font.medium, fontSize: font.size.lg, marginBottom: space[2] },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space[4], alignSelf: 'flex-start' },
  stepBtn: { width: 26, height: 26, borderRadius: radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stepGlyph: { fontFamily: font.medium, fontSize: font.size.md },
  stepValue: { fontFamily: font.mono, fontWeight: '500', minWidth: space[8], textAlign: 'center', fontSize: font.size.md },
  chip: { minHeight: 36, paddingHorizontal: space[4], paddingVertical: space[2], borderRadius: radius.pill, borderWidth: 1, justifyContent: 'center' },
  chipLabel: { fontFamily: font.medium, fontSize: font.size.meta },
  toggleFrame: { borderRadius: radius.pill },
  toggle: { width: TOGGLE.width, height: TOGGLE.height, borderRadius: radius.pill, padding: TOGGLE.padding, justifyContent: 'center' },
  knob: { width: TOGGLE.knob, height: TOGGLE.knob, borderRadius: radius.pill },
  label: { fontFamily: font.medium, fontSize: font.size.meta, letterSpacing: track('label', font.size.meta), marginTop: space[5], marginBottom: space[3] },
  help: { fontFamily: font.family, fontSize: font.size.meta, lineHeight: 17, marginTop: space[2] },
  error: { fontFamily: font.family, fontSize: font.size.sm, marginTop: space[2] },
});
