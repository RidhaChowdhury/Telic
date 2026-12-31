import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from 'tamagui';

import { motion, size } from '../tokens';
import { useReduceMotion } from '../useReduceMotion';
import { addLabel, addTouchAfter, dock, insideAdd, isLargeText, NO_TOUCH, type Running } from './dock';

/** True while the iPhone's Increase Contrast is on, or the browser asks for more contrast. */
export function useMoreContrast(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') {
      const asked = globalThis.matchMedia?.('(prefers-contrast: more)');
      if (!asked) return;
      const heard = () => setOn(asked.matches);
      heard();
      asked.addEventListener('change', heard);
      return () => asked.removeEventListener('change', heard);
    }
    if (Platform.OS !== 'ios') return;
    void AccessibilityInfo.isDarkerSystemColorsEnabled().then(setOn);
    const sub = AccessibilityInfo.addEventListener('darkerSystemColorsChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

/** A round thing with its middle on the middle of the +. */
const round = (across: number, middle: { x: number; y: number }) =>
  ({
    position: 'absolute',
    left: middle.x - across / 2,
    top: middle.y - across / 2,
    width: across,
    height: across,
    borderRadius: across / 2,
  }) as const;

/**
 * The + of the tab bar, Dock: an ink disc on the bar's top line, level with the tab icons. It opens the log sheet when
 * the finger lifts inside its area, and not when it slid off. Never disabled. The tab bar places it: its box is the
 * touch area, 64 by 61, which starts above the bar.
 */
export function AddButton({
  onPress,
  running = null,
  haptics = true,
  bottomInset = 0,
}: {
  onPress: () => void;
  /** A ring shows that something is running, and VoiceOver says so. */
  running?: Running;
  /** False when the app's own haptics are switched off. The iPhone's own setting is obeyed by iOS. */
  haptics?: boolean;
  /** What the iPhone keeps free under the bar. A thumb that lands there still presses the +. */
  bottomInset?: number;
}) {
  const t = useTheme();
  const reduceMotion = useReduceMotion();
  const moreContrast = useMoreContrast();
  const { fontScale } = useWindowDimensions();
  const d = dock({ largeText: isLargeText(fontScale), moreContrast });
  const middle = { x: size.addTargetWidth / 2, y: size.tabIconMiddle - d.targetTop };
  const [focused, setFocused] = useState(false);
  /** An even number of points, so the ring's drawing starts on a whole one. */
  const ringBox = 2 * Math.ceil(d.ringAcross / 2 + 1);

  const fill = useState(() => new Animated.Value(0))[0];
  const scale = useState(() => new Animated.Value(1))[0];
  /** Whether the finger left the area during this touch. Coming back does not press again. */
  const touch = useRef(NO_TOUCH);
  // A browser has no native driver, and says so on every start.
  const useNativeDriver = Platform.OS !== 'web';

  /** The finger is up: the next touch is a new one. After the press has been told, whichever of the two comes first. */
  const touchOver = () => {
    setTimeout(() => (touch.current = addTouchAfter(touch.current, { type: 'over' })), 0);
  };
  const down = () => {
    if (touch.current.slidOff) return;
    // At once, with no time to animate: the press has to answer in the same frame.
    fill.setValue(1);
    if (!reduceMotion) scale.setValue(motion.addPressScale);
    // No haptics in a browser or in Low Power Mode. That is fine.
    if (haptics) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };
  const up = (e: GestureResponderEvent) => {
    // React Native tells a lift and a slide off the same way. Only the place of the finger says which it was.
    // A key or VoiceOver has no place, and never slides off.
    // It can come after the finger is up, and then it says nothing about the next touch.
    const { locationX, locationY } = e.nativeEvent ?? {};
    // A browser tells a slide off by itself: it sends no press when the button comes up somewhere else.
    if (Platform.OS !== 'web')
      touch.current = addTouchAfter(touch.current, { type: 'out', inside: insideAdd(locationX, locationY, bottomInset) });
    Animated.timing(fill, { toValue: 0, duration: motion.addFillBackMs, easing: Easing.linear, useNativeDriver }).start();
    Animated.timing(scale, {
      toValue: 1,
      duration: motion.addScaleBackMs,
      easing: Easing.bezier(...motion.sheetEase),
      useNativeDriver,
    }).start();
  };

  return (
    <Pressable
      onPress={() => {
        if (!touch.current.slidOff) onPress();
      }}
      onPressIn={down}
      onPressOut={up}
      onTouchStart={() => (touch.current = addTouchAfter(touch.current, { type: 'start' }))}
      onTouchEnd={touchOver}
      onTouchCancel={touchOver}
      onFocus={(e) => {
        // A click focuses too in a browser. The ring is for a keyboard.
        const el = e.target as unknown as { matches?: (selector: string) => boolean };
        setFocused(el.matches ? el.matches(':focus-visible') : true);
      }}
      onBlur={() => setFocused(false)}
      // By itself React Native still counts a press 20 points outside. The area ends where it ends.
      pressRetentionOffset={0}
      hitSlop={{ bottom: bottomInset }}
      testID="log-button"
      accessibilityRole="button"
      accessibilityLabel={addLabel(running)}
      accessibilityHint="Opens the log sheet"
      // The ring below is the sign of focus. A browser's own outline would be a box round the whole area.
      style={{ width: size.addTargetWidth, height: size.addTargetHeight, outlineStyle: 'solid', outlineWidth: 0 }}
    >
      {focused ? (
        <View
          pointerEvents="none"
          style={[round(d.focusAcross, middle), { borderWidth: size.addFocusRing, borderColor: t.ink?.val as string }]}
        />
      ) : null}
      {/* The collar keeps the page and the bar's line away from the disc. */}
      <View pointerEvents="none" style={[round(d.collarAcross, middle), { backgroundColor: t.page?.val as string }]} />
      {running ? (
        // Drawn, not a border: the ring is an odd number of points across, and a box that starts on half a point
        // is moved to a whole pixel, which a line this thin shows.
        <Svg
          pointerEvents="none"
          testID="log-button-ring"
          width={ringBox}
          height={ringBox}
          viewBox={`${-ringBox / 2} ${-ringBox / 2} ${ringBox} ${ringBox}`}
          style={{ position: 'absolute', left: middle.x - ringBox / 2, top: middle.y - ringBox / 2 }}
        >
          <Circle r={(d.ringAcross - size.addRing) / 2} stroke={t.ink?.val as string} strokeWidth={size.addRing} fill="none" />
        </Svg>
      ) : null}
      <Animated.View
        pointerEvents="none"
        style={[round(d.disc, middle), { backgroundColor: t.ink?.val as string, transform: [{ scale }] }]}
      >
        <Animated.View
          style={[round(d.disc, { x: d.disc / 2, y: d.disc / 2 }), { backgroundColor: t.press?.val as string, opacity: fill }]}
        />
        {/* Placed like the fill under it, so that it is drawn over it in a browser too. */}
        <Svg
          width={d.disc}
          height={d.disc}
          viewBox={`${-d.disc / 2} ${-d.disc / 2} ${d.disc} ${d.disc}`}
          style={{ position: 'absolute', left: 0, top: 0 }}
        >
          <Path
            d={`M${-d.plus / 2} 0H${d.plus / 2}M0 ${-d.plus / 2}V${d.plus / 2}`}
            stroke={t.page?.val as string}
            strokeWidth={d.plusStroke}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      </Animated.View>
    </Pressable>
  );
}
