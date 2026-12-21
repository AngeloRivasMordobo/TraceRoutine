/**
 * A cycle's steps as chips, in order (TR-137, TR-33). A tap removes a step. A hold of 300 ms lifts it (an accent ring
 * and the md shadow, over the others); it then follows the finger, the step it would be dropped on is ringed in the
 * accent, and letting go puts it there. While a step is lifted the row keeps the touch: the form does not scroll
 * (`onDragChange` tells the editor) and a hold let go without moving drops nothing, where it used to remove the step.
 * A screen reader gets "Move earlier" and "Move later" on each step instead of the drag.
 *
 * The gesture's logic is `stepDrag()` in editorModel.ts; this file draws it.
 */
import { useEffect, useState } from 'react';
import { Animated, PanResponder, StyleSheet, View, type AccessibilityActionEvent } from 'react-native';
import type { CycleStep } from '../../engine';
import { t } from '../../i18n';
import { Chip } from '../controls';
import { useReduceMotion } from '../motion';
import { useTheme } from '../theme';
import { elevation, space } from '../tokens';
import { stepDrag, type StepDrag } from './editorModel';

/** How long a step is held before it lifts: under the system's long press, so a drag starts without a long wait. */
export const LIFT_MS = 300;

type Props = {
  steps: CycleStep[];
  onRemove: (index: number) => void;
  onMove: (from: number, to: number) => void;
  /** True as a step lifts, false once it is dropped. */
  onDragChange: (dragging: boolean) => void;
};

/** Keys that stay with a step when the order changes: its label and which of the steps with that label it is. */
function stepKeys(steps: CycleStep[]): string[] {
  const seen = new Map<string, number>();
  return steps.map((s) => {
    const n = seen.get(s.label) ?? 0;
    seen.set(s.label, n + 1);
    return `${s.label}#${n}`;
  });
}

export function CycleStepChips({ steps, onRemove, onMove, onDragChange }: Props) {
  const th = useTheme();
  const reduceMotion = useReduceMotion();
  /** The drag as it is drawn: the lifted step and the one it would be dropped on. */
  const [shown, setShown] = useState<StepDrag | null>(null);
  const [x] = useState(() => new Animated.Value(0));
  const [y] = useState(() => new Animated.Value(0));
  // The touch handlers are made once, with the gesture; `sync` hands them the props of each render.
  const [gesture] = useState(() => {
    const drag = stepDrag();
    let props = { onMove, onDragChange, reduceMotion };
    /** Drops the lifted look, unless another step has been lifted since. */
    const settle = () => {
      if (!drag.lifted()) setShown(null);
    };
    /**
     * Puts the step where the drag ended: in its new place, or back in its own with a spring. The form is given back
     * at once; only the look waits for the spring.
     */
    const drop = (d: StepDrag | null) => {
      if (!d) return;
      props.onDragChange(false);
      if (d.to !== d.from) props.onMove(d.from, d.to);
      if (d.to !== d.from || props.reduceMotion) settle();
      else {
        Animated.parallel([
          Animated.spring(x, { toValue: 0, useNativeDriver: false }),
          Animated.spring(y, { toValue: 0, useNativeDriver: false }),
        ]).start(settle);
      }
    };
    const responder = PanResponder.create({
      // The row takes the touch over from the chip at the first move after a hold, and only then.
      onMoveShouldSetPanResponderCapture: () => drag.lifted(),
      onPanResponderGrant: () => drag.take(),
      onPanResponderMove: (_e, g) => {
        x.setValue(g.dx);
        y.setValue(g.dy);
        const next = drag.move(g.dx, g.dy);
        if (next) setShown(next);
      },
      // While a step is lifted nothing else gets the touch, so the form under it does not scroll.
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: () => drop(drag.end()),
      // The system took the touch anyway: the step goes where it was last over.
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
        x.setValue(0);
        y.setValue(0);
        setShown(d);
        props.onDragChange(true);
      },
      // The chip lets go of the touch both when a hold ends without moving and when the row takes the touch over.
      // React Native grants the row before it ends the chip's touch, react-native-web the other way round, so the
      // chip's end of touch is looked at once the hand-over is done.
      release: () => {
        setTimeout(() => drop(drag.release()), 0);
      },
    };
  });
  useEffect(() => {
    gesture.sync({ onMove, onDragChange, reduceMotion }, steps.length);
  });

  const keys = stepKeys(steps);
  return (
    <View style={styles.row} {...gesture.responder.panHandlers}>
      {steps.map((s, i) => {
        const lifted = shown?.from === i;
        const target = !!shown && !lifted && shown.to === i;
        const actions = [
          ...(i > 0 ? [{ name: 'moveEarlier', label: t('editor.moveStepEarlier') }] : []),
          ...(i < steps.length - 1 ? [{ name: 'moveLater', label: t('editor.moveStepLater') }] : []),
        ];
        const act = (e: AccessibilityActionEvent) => {
          if (e.nativeEvent.actionName === 'moveEarlier') onMove(i, i - 1);
          else if (e.nativeEvent.actionName === 'moveLater') onMove(i, i + 1);
        };
        return (
          <Animated.View
            key={keys[i]}
            onLayout={(e) => gesture.layout(i, e.nativeEvent.layout)}
            style={lifted ? [styles.lifted, { transform: [{ translateX: x }, { translateY: y }] }] : undefined}>
            <Chip
              label={`${s.label} ×`}
              on={!s.rest}
              accessibilityLabel={t('editor.removeStep', { label: s.label })}
              accessibilityActions={actions}
              onAccessibilityAction={act}
              onPress={() => onRemove(i)}
              onLongPress={() => gesture.lift(i)}
              delayLongPress={LIFT_MS}
              onPressOut={gesture.release}
              style={
                lifted
                  ? [elevation('md', th), { borderColor: th.accent, backgroundColor: s.rest ? th.surface : th.accentTint }]
                  : target
                    ? { borderColor: th.accent }
                    : undefined
              }
            />
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  lifted: { zIndex: 1 },
});
