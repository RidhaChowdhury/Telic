import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable } from 'react-native';
import { useTheme, XStack } from 'tamagui';

import { motion, radius, size, space } from '../tokens';
import { Text } from './index';

/**
 * Why a screen cannot show or do something: offline, an error, or a permission that was not given. One line that says
 * what still works, and at most one thing to do about it. Never red, and never the whole screen.
 */
export function StateLine({
  text,
  action,
  onAction,
  testID,
}: {
  text: string;
  /** What the button says: "Try again", "Open Settings". Needs `onAction`. */
  action?: string;
  onAction?: () => void;
  testID?: string;
}) {
  return (
    <XStack alignItems="center" gap="m" minHeight={action ? size.tap : undefined} testID={testID}>
      <Text variant="meta" flex={1} aria-live="polite">
        {text}
      </Text>
      {action && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={action}
          testID={testID ? `${testID}-action` : undefined}
          style={({ pressed }) => ({
            minHeight: size.tap,
            minWidth: size.tap,
            justifyContent: 'center',
            opacity: pressed ? motion.pressOpacity : 1,
          })}
        >
          <Text variant="label" textDecorationLine="underline">
            {action}
          </Text>
        </Pressable>
      ) : null}
    </XStack>
  );
}

/** True while VoiceOver is on. A browser cannot tell, and is taken to have none. */
function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    void AccessibilityInfo.isScreenReaderEnabled().then(setOn);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

/**
 * After something was removed: what it was, and one button over the whole note that puts it back. It leaves by itself
 * after 5 seconds, 8 in a workout, and stays while VoiceOver is on, which needs longer to get there.
 * The screen places it. A new removal is a new `count`, which starts the time again.
 */
export function UndoNote({
  text,
  count = 0,
  inWorkout,
  onUndo,
  onGone,
  testID,
}: {
  /** "Whey protein removed" */
  text: string;
  count?: number;
  inWorkout?: boolean;
  onUndo: () => void;
  onGone: () => void;
  testID?: string;
}) {
  const t = useTheme();
  const reader = useScreenReader();
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(`${text}. Tap to put back`);
  }, [text, count]);
  useEffect(() => {
    if (reader) return;
    const id = setTimeout(onGone, inWorkout ? motion.undoWorkoutMs : motion.undoMs);
    return () => clearTimeout(id);
  }, [text, count, reader, inWorkout, onGone]);
  return (
    <Pressable
      onPress={onUndo}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${text}. Tap to put back`}
      style={({ pressed }) => ({
        minHeight: size.control,
        paddingHorizontal: space.m,
        paddingVertical: space.s,
        borderRadius: radius.m,
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        columnGap: space.m,
        backgroundColor: t.ink?.val as string,
        opacity: pressed ? motion.pressOpacity : 1,
      })}
    >
      <Text variant="strong" tone="onInk" flexShrink={1}>
        {text}
      </Text>
      <Text tone="onInk">Tap to put back</Text>
    </Pressable>
  );
}
