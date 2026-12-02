/**
 * Rows the user puts in order (TR-94): the steps of a routine, and the routines themselves. A tap opens a row. A hold
 * of 300 ms lifts it (an accent line and the md shadow, over the others); it then follows the finger up and down, the
 * row it would be dropped on is underlined in the accent, and letting go puts it there. While a row is lifted the list
 * keeps the touch, so the screen does not scroll (`onDragChange` tells it), and a hold let go without moving changes
 * nothing. A screen reader gets "Move earlier" and "Move later" on each row instead of the drag.
 *
 * The canvas draws no such list. It is the drag of a cycle's steps (TR-137) laid out as rows: the same gesture, played
 * by the same logic, `stepDrag()` in editor/editorModel.ts, which CycleStepChips.tsx draws as chips.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View, type AccessibilityActionEvent } from 'react-native';
import { t } from '../i18n';
import { LIFT_MS } from './editor/CycleStepChips';
import { stepDrag, type StepDrag } from './editor/editorModel';
import { useReduceMotion } from './motion';
import { usePressState } from './states';
import { useTheme } from './theme';
import { elevation, focusRing, radius, space, stateFill, TOUCH } from './tokens';

export type ReorderRow = {
  /** Stays with the row when the order changes. */
  key: string;
  /** What a screen reader says for the row, and after it what a tap does. */
  label: string;
  hint?: string;
  testID?: string;
  content: ReactNode;
};

type Props = {
  rows: ReorderRow[];
  onPress: (index: number) => void;
  onMove: (from: number, to: number) => void;
  /** True as a row lifts, false once it is dropped. */
  onDragChange?: (dragging: boolean) => void;
};

export function ReorderRows({ rows, onPress, onMove, onDragChange }: Props) {
  const reduceMotion = useReduceMotion();
  /** The drag as it is drawn: the lifted row and the one it would be dropped on. */
  const [shown, setShown] = useState<StepDrag | null>(null);
  const [y] = useState(() => new Animated.Value(0));
  // The touch handlers are made once, with the gesture; `sync` hands them the props of each render.
  const [gesture] = useState(() => {
    const drag = stepDrag();
    let props = { onMove, onDragChange, reduceMotion };
    /** Drops the lifted look, unless another row has been lifted since. */
    const settle = () => {
      if (!drag.lifted()) setShown(null);
    };
    /** Puts the row where the drag ended: in its new place, or back in its own with a spring. */
    const drop = (d: StepDrag | null) => {
      if (!d) return;
      props.onDragChange?.(false);
      if (d.to !== d.from) props.onMove(d.from, d.to);
      if (d.to !== d.from || props.reduceMotion) settle();
      else Animated.spring(y, { toValue: 0, useNativeDriver: false }).start(settle);
    };
    const responder = PanResponder.create({
      // The list takes the touch over from the row at the first move after a hold, and only then.
      onMoveShouldSetPanResponderCapture: () => drag.lifted(),
      onPanResponderGrant: () => drag.take(),
      onPanResponderMove: (_e, g) => {
        y.setValue(g.dy);
        const next = drag.move(0, g.dy);
        if (next) setShown(next);
      },
      // While a row is lifted nothing else gets the touch, so the screen under it does not scroll.
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: () => drop(drag.end()),
      // The system took the touch anyway: the row goes where it was last over.
      onPanResponderTerminate: () => drop(drag.end()),
    });
    return {
      responder,
      sync: (next: typeof props, count: number) => {
        props = next;
        drag.count(count);
      },
      layout: drag.layout,
      lift: (i: number) => {
        const d = drag.lift(i);
        y.setValue(0);
        setShown(d);
        props.onDragChange?.(true);
      },
      // The row lets go of the touch both when a hold ends without moving and when the list takes the touch over, in
      // an order that differs between React Native and the web: its end of touch is looked at once that is settled.
      release: () => {
        setTimeout(() => drop(drag.release()), 0);
      },
    };
  });
  useEffect(() => {
    gesture.sync({ onMove, onDragChange, reduceMotion }, rows.length);
  });

  return (
    <View {...gesture.responder.panHandlers}>
      {rows.map((row, i) => {
        const lifted = shown?.from === i;
        return (
          <Animated.View key={row.key} onLayout={(e) => gesture.layout(i, e.nativeEvent.layout)} style={lifted ? [styles.lifted, { transform: [{ translateY: y }] }] : undefined}>
            <Row
              row={row}
              lifted={lifted}
              target={!!shown && !lifted && shown.to === i}
              first={i === 0}
              last={i === rows.length - 1}
              onPress={() => onPress(i)}
              onLift={() => gesture.lift(i)}
              onRelease={gesture.release}
              onStep={(by) => onMove(i, i + by)}
            />
          </Animated.View>
        );
      })}
    </View>
  );
}

type RowProps = {
  row: ReorderRow;
  lifted: boolean;
  /** The row a lifted one would be dropped on. */
  target: boolean;
  first: boolean;
  last: boolean;
  onPress: () => void;
  onLift: () => void;
  onRelease: () => void;
  /** One place earlier (-1) or later (1), for a screen reader. */
  onStep: (by: -1 | 1) => void;
};

/**
 * One row: a hairline under it, as Settings' rows have. Pressed or hovered it takes a secondary control's tint, mixed
 * into its surface while it is lifted, and keyboard focus rings it inside, as a row (TR-150).
 */
function Row({ row, lifted, target, first, last, onPress, onLift, onRelease, onStep }: RowProps) {
  const th = useTheme();
  const ui = usePressState({ onPressOut: onRelease });
  const actions = [
    ...(first ? [] : [{ name: 'moveEarlier', label: t('editor.moveStepEarlier') }]),
    ...(last ? [] : [{ name: 'moveLater', label: t('editor.moveStepLater') }]),
  ];
  const act = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'moveEarlier') onStep(-1);
    else if (e.nativeEvent.actionName === 'moveLater') onStep(1);
  };
  const ground = lifted ? th.surface : undefined;
  return (
    <Pressable
      testID={row.testID}
      accessibilityRole="button"
      accessibilityLabel={row.label}
      accessibilityHint={row.hint}
      accessibilityActions={actions}
      onAccessibilityAction={act}
      onPress={onPress}
      onLongPress={onLift}
      delayLongPress={LIFT_MS}
      {...ui.handlers}
      style={[
        styles.row,
        { borderBottomColor: target ? th.accent : th.surface2, backgroundColor: stateFill(th, 'secondary', ui, { ground }) ?? ground },
        // The accent on every side: the hairline under a row has a colour of its own, which the line all round would not replace.
        lifted && [styles.liftedRow, elevation('md', th), { borderColor: th.accent, borderBottomColor: th.accent }],
        ui.focused && focusRing(th, true),
      ]}>
      {row.content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lifted: { zIndex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[4], minHeight: TOUCH, paddingVertical: space[4], borderBottomWidth: 1 },
  // A lifted row is a surface of its own: its line all round, with room inside it that its words do not move for.
  liftedRow: { borderRadius: radius.md, paddingHorizontal: space[3], marginHorizontal: -space[3] },
});
