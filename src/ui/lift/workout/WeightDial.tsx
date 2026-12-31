import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import type { WeightUnit } from '@/domain/log';
import { feel } from '@/ui/feel';
import { Text } from '@/ui/kit';
import { usePalette } from '@/ui/theme';
import { radius, size, space } from '@/ui/tokens';
import { useReduceMotion } from '@/ui/useReduceMotion';

import { dragged, GAP, placeOf, written } from './dial';
import { began, ended, type Editing } from './settle';

/** How many weights are drawn to each side of the mark: more than the widest phone shows. */
const SIDE = 18;
const CATCH_MS = 140;
/** Faster than this the ticks under the finger become one buzz. */
const FEEL_MS = 40;
const LABEL = GAP * 3;

const UNIT_SPOKEN: Readonly<Record<WeightUnit, string>> = { lb: 'pounds', kg: 'kilograms' };

/**
 * Every weight that can be loaded, side by side: drag to the left for heavier, to the right for lighter. It only ever
 * stops on one of them, and it does not roll on by itself, so it is where the finger left it.
 */
export function WeightDial({
  loads,
  value,
  unit,
  onPass,
  onChange,
  onStep,
}: {
  loads: readonly number[];
  value: number | null;
  unit: WeightUnit;
  /** The weight under the mark while it turns. Null when it stopped. */
  onPass: (w: number | null) => void;
  onChange: (w: number) => void;
  /** One key lighter or heavier, for VoiceOver. */
  onStep: (way: 'down' | 'up') => void;
}) {
  const p = usePalette();
  const still = useReduceMotion();
  const [width, setWidth] = useState(0);
  const home = placeOf(loads, value);
  /** The one under the mark while it turns. */
  const [turning, setTurning] = useState<number | null>(null);
  const near = turning ?? Math.round(home);
  const [place] = useState(() => new Animated.Value(home));
  const drag = useRef<{ start: number; i: number | null; felt: number; editing: Editing } | null>(null);

  // A key or the field changed the weight. Far away it is not drawn yet, so there is nothing to slide past.
  const before = useRef(home);
  useEffect(() => {
    const far = Math.abs(home - before.current) > SIDE / 2;
    before.current = home;
    if (drag.current) return;
    if (still || far) place.setValue(home);
    else
      Animated.timing(place, {
        toValue: home,
        duration: CATCH_MS,
        easing: Easing.out(Easing.ease),
        useNativeDriver: false,
      }).start();
  }, [home, place, still]);

  const finish = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (d.i !== null) {
      if (still) place.setValue(d.i);
      else Animated.timing(place, { toValue: d.i, duration: CATCH_MS, useNativeDriver: false }).start();
      if (loads[d.i] !== value) onChange(loads[d.i]!);
    }
    setTurning(null);
    onPass(null);
    ended(d.editing);
  };
  // The set can go while the finger is still on it.
  useEffect(() => () => drag.current?.editing.save(), []);

  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-6, 6],
    failOffsetY: [-14, 14],
    onActivate: () => {
      place.stopAnimation();
      const editing = { stop: finish, save: finish };
      drag.current = { start: home, i: null, felt: 0, editing };
      began(editing);
    },
    onUpdate: (e) => {
      const d = drag.current;
      if (!d) return;
      const to = dragged(loads, d.start, e.translationX);
      place.setValue(to);
      const i = Math.round(to);
      if (i === d.i) return;
      const now = Date.now();
      if (d.i !== null && now - d.felt >= FEEL_MS) {
        feel.passed();
        d.felt = now;
      }
      d.i = i;
      setTurning(i);
      onPass(loads[i]!);
    },
    onFinalize: finish,
  });

  const every = written(loads, near, unit);
  const shown = [];
  for (let i = Math.max(0, near - SIDE); i <= Math.min(loads.length - 1, near + SIDE); i++) shown.push(i);
  return (
    <GestureDetector gesture={pan}>
      <View
        testID="weight-dial"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Weight dial"
        accessibilityHint="Swipe up for heavier, down for lighter"
        accessibilityValue={{ text: value === null ? 'No weight yet' : `${value} ${UNIT_SPOKEN[unit]}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === 'increment' ? 'up' : 'down')}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: size.control, borderRadius: radius.m, backgroundColor: p.lift, overflow: 'hidden' }}
      >
        <Animated.View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          style={{
            position: 'absolute',
            top: space.s,
            left: width / 2,
            transform: [{ translateX: Animated.multiply(place, -GAP) }],
          }}
        >
          {shown.map((i) => {
            const w = loads[i]!;
            const major = Math.abs(w / every - Math.round(w / every)) < 0.001;
            return (
              <View key={i} style={{ position: 'absolute', left: i * GAP - LABEL / 2, width: LABEL, alignItems: 'center' }}>
                <View style={{ width: 1, height: major ? size.tick : size.tick / 2, backgroundColor: major ? p.ink : p.muted }} />
                {/* A number that would be cut in half at the end is left out. */}
                {major && Math.abs(i - near) * GAP + LABEL / 2 <= width / 2 ? (
                  <Text variant="caption" tone="muted" maxFontSizeMultiplier={1.2} numberOfLines={1}>
                    {w}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </Animated.View>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: width / 2 - size.rule / 2,
            width: size.rule,
            height: size.tick + space.s,
            backgroundColor: p.ink,
          }}
        />
      </View>
    </GestureDetector>
  );
}
