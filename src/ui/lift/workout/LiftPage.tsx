import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, ScrollView, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import type { EffortScale, SetRef } from '@/domain/lifting';
import type { LiftExercise, LiftSet, WeightUnit } from '@/domain/log';
import { Column } from '@/ui/kit';
import { size, space } from '@/ui/theme';
import { useReduceMotion } from '@/ui/useReduceMotion';

import { EffortPicker } from './EffortPicker';
import { scrollFor } from './inView';
import { lastTime, numbering } from './lines';
import { PageHead, type HeadAction } from './PageHead';
import { rowNumber, SetRow, WarmupsFold } from './SetRows';

const SWIPE = 60;
const SLIDE = 48;
const SLIDE_MS = 180;

/**
 * One lift: its head and its sets. Swiping sideways goes to the next or the
 * previous lift. Only this lift is on screen, so VoiceOver never reads another.
 */
export function LiftPage({
  index,
  count,
  id,
  exercise,
  now,
  past,
  unit,
  askEffort,
  effortScale,
  typing,
  restSec,
  partners,
  note,
  onHead,
  onSwipe,
  onReopen,
  onEffort,
}: {
  index: number;
  count: number;
  /** The lift's key: a new one slides in. */
  id: string;
  exercise: LiftExercise;
  /** The set in the panel, if it is one of this lift's. */
  now: SetRef | null;
  /** The work sets of this lift last time, for "Last 225 × 7" on every row. */
  past: readonly LiftSet[];
  unit: WeightUnit;
  askEffort: boolean;
  effortScale: EffortScale;
  /** The keyboard is up: the panel needs the room. */
  typing: boolean;
  restSec: number | null;
  partners: readonly string[];
  note: { readonly text: string; readonly today: boolean } | null;
  onHead: (action: HeadAction) => void;
  onSwipe: (step: -1 | 1) => void;
  onReopen: (set: number) => void;
  onEffort: (set: number, rir: number) => void;
}) {
  const still = useReduceMotion();
  const { width } = useWindowDimensions();
  const [x] = useState(() => new Animated.Value(0));
  const [open, setOpen] = useState<{ id: string; warmups: boolean; effort: number | null }>({ id, warmups: false, effort: null });
  // A new lift starts folded.
  if (open.id !== id) setOpen({ id, warmups: false, effort: null });

  const before = useRef({ id, index });
  useLayoutEffect(() => {
    const was = before.current;
    before.current = { id, index };
    if (was.id === id) return;
    x.stopAnimation();
    x.setValue(still ? 0 : index >= was.index ? SLIDE : -SLIDE);
    if (!still)
      Animated.timing(x, { toValue: 0, duration: SLIDE_MS, easing: Easing.out(Easing.ease), useNativeDriver: false }).start();
  }, [id, index, still, x]);

  const swipe = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-16, 16],
    failOffsetY: [-12, 12],
    onUpdate: (e) => {
      if (still) return;
      const end = (e.translationX > 0 && index === 0) || (e.translationX < 0 && index === count - 1);
      x.setValue(end ? e.translationX / 4 : e.translationX);
    },
    onDeactivate: (e) => {
      const step = e.translationX < 0 ? 1 : -1;
      if (!e.canceled && Math.abs(e.translationX) > SWIPE && index + step >= 0 && index + step < count) onSwipe(step);
    },
    onFinalize: () => {
      if (still) x.setValue(0);
      else
        Animated.timing(x, { toValue: 0, duration: SLIDE_MS, easing: Easing.out(Easing.ease), useNativeDriver: false }).start();
    },
  });

  // The set to do stays in view, whatever the panel leaves of the page.
  const scroller = useRef<ScrollViewInstance>(null);
  const view = useRef({ y: 0, rows: 0, moved: false });
  const [height, setHeight] = useState(0);
  const places = useRef(new Map<number, { y: number; height: number }>());
  const target = now?.set ?? null;
  useEffect(() => {
    scroller.current?.scrollTo({ y: 0, animated: false });
    view.current.y = 0;
    view.current.moved = false;
  }, [id]);
  useEffect(() => {
    // While a number is typed the page stays put. The keyboard going away gives it its room back.
    if (target === null || typing) return;
    const t = setTimeout(() => {
      const place = places.current.get(target);
      if (!place) return;
      const { y, rows, moved } = view.current;
      const top = rows + place.y;
      const to = scrollFor({ y, height, top, bottom: top + place.height, moved });
      if (to !== null) scroller.current?.scrollTo({ y: to, animated: !still });
    }, 60);
    return () => clearTimeout(t);
  }, [id, target, height, typing, still]);

  const nums = numbering(exercise);
  const warm = exercise.sets.filter((s) => s.kind === 'warmup');
  const fold = warm.length > 0 && warm.every((s) => s.done);
  const row = (set: LiftSet, j: number) => {
    const { kind, n } = nums[j]!;
    const effort = kind === 'work' && askEffort;
    return (
      <View key={j} onLayout={(e) => places.current.set(j, { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height })}>
        <SetRow
          testID={`set-row-${index}-${j}`}
          number={rowNumber(kind, n)}
          set={set}
          now={now?.set === j}
          last={kind === 'work' ? lastTime(past, n - 1, unit) : null}
          unit={unit}
          showEffort={effort}
          scale={effortScale}
          onReopen={() => onReopen(j)}
          onEffort={() => setOpen((o) => ({ ...o, effort: o.effort === j ? null : j }))}
        />
        {effort && set.done && open.effort === j ? (
          <Column paddingBottom="s">
            <EffortPicker
              prefix="row-effort"
              scale={effortScale}
              value={set.rir ?? null}
              onPick={(rir) => {
                onEffort(j, rir);
                setOpen((o) => ({ ...o, effort: null }));
              }}
            />
          </Column>
        ) : null}
      </View>
    );
  };
  const rows = exercise.sets.map((set, j) => ({ set, j }));

  return (
    <GestureDetector gesture={swipe}>
      <Animated.View
        testID="lift-page"
        // At large text sizes the panel would take it all: keep a few rows, and let the inside of the panel scroll.
        style={{
          flex: 1,
          minHeight: typing ? 0 : size.tap * 3,
          opacity: x.interpolate({
            inputRange: [-width, -SLIDE, 0, SLIDE, width],
            outputRange: [0, 0.6, 1, 0.6, 0],
            extrapolate: 'clamp',
          }),
          transform: [{ translateX: x }],
        }}
      >
        <ScrollView
          ref={scroller}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={(e) => {
            view.current.y = e.nativeEvent.contentOffset.y;
          }}
          onScrollBeginDrag={() => {
            view.current.moved = true;
          }}
          onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
          contentContainerStyle={{ paddingHorizontal: space.m, paddingTop: space.xs, paddingBottom: space.s }}
        >
          <PageHead index={index} exercise={exercise} restSec={restSec} partners={partners} note={note} onAction={onHead} />
          <View
            onLayout={(e) => {
              view.current.rows = e.nativeEvent.layout.y;
            }}
          >
            {fold ? (
              <WarmupsFold
                count={warm.length}
                open={open.warmups}
                onPress={() => setOpen((o) => ({ ...o, warmups: !o.warmups }))}
              >
                {rows.filter((r) => r.set.kind === 'warmup').map((r) => row(r.set, r.j))}
              </WarmupsFold>
            ) : null}
            {rows.filter((r) => !fold || r.set.kind !== 'warmup').map((r) => row(r.set, r.j))}
            <Column height={1} backgroundColor="hairline" />
          </View>
        </ScrollView>
      </Animated.View>
    </GestureDetector>
  );
}
