import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatRest, shiftRest, stopRest } from '@/domain/lifting';
import type { Lifting } from '@/state/useLifting';
import { Column, Icon, RestIcon, Row, Text } from '@/ui/kit';
import { radius, size, space, usePalette } from '@/ui/theme';

import { useRest, type RestClock } from './useRest';

/** A short text button, outlined or (`primary`) filled with ink. At least 44 points tall. The kit button cannot take its own spoken label. */
export function RestButton({
  title,
  label,
  onPress,
  testID,
  wide,
  primary,
}: {
  title: string;
  label: string;
  onPress: () => void;
  testID: string;
  wide?: boolean;
  primary?: boolean;
}) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        minHeight: wide ? size.control : size.tap,
        minWidth: size.tap,
        flexGrow: wide ? 1 : 0,
        paddingHorizontal: space.m,
        borderRadius: radius.m,
        borderWidth: 1,
        borderColor: p.ink,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: primary ? p.ink : 'transparent',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text variant="strong" tone={primary ? 'onInk' : 'ink'}>
        {title}
      </Text>
    </Pressable>
  );
}

/** Time left as a thin bar. */
export function RestProgress({ clock }: { clock: RestClock }) {
  return (
    <Column backgroundColor="track" height={size.segment} borderRadius="segment" overflow="hidden">
      <Column backgroundColor="bar" height={size.segment} width={`${Math.round(clock.remaining * 100)}%`} />
    </Column>
  );
}

/** Seconds to shift the rest by with one tap. */
export const REST_STEP = 15;

/** The rest at the bottom of the workout: progress, time left, -15, +15, Skip. Tapping the time opens the full screen. */
export function RestBar({ lifting, onHeight }: { lifting: Lifting; onHeight: (h: number) => void }) {
  const clock = useRest(lifting);
  const insets = useSafeAreaInsets();
  if (!clock) return null;
  const { update } = lifting;
  const left = formatRest(clock.left);
  return (
    <Column
      position="absolute"
      left={0}
      right={0}
      bottom={0}
      backgroundColor="page"
      borderTopWidth={1}
      borderTopColor="hairline"
      paddingHorizontal="m"
      paddingTop="s"
      paddingBottom={insets.bottom + space.s}
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
      gap="s"
    >
      <RestProgress clock={clock} />
      <Row alignItems="center" gap="s" flexWrap="wrap">
        <Pressable
          onPress={() => router.push('/lift/rest')}
          testID="rest-bar"
          accessibilityRole="button"
          accessibilityLabel={`Rest, ${left} left. Open the rest timer`}
          style={({ pressed }) => ({
            flex: 1,
            minWidth: size.tap * 2,
            minHeight: size.tap,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.s,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon icon={RestIcon} color="muted" />
          <Text variant="meta">Rest</Text>
          <Text variant="tileValue" numberOfLines={1} adjustsFontSizeToFit flexShrink={1}>
            {left}
          </Text>
        </Pressable>
        <RestButton title="−15" label="Take 15 seconds off the rest" testID="rest-minus" onPress={() => update((s) => shiftRest(s, -REST_STEP, Date.now()))} />
        <RestButton title="+15" label="Add 15 seconds to the rest" testID="rest-plus" onPress={() => update((s) => shiftRest(s, REST_STEP, Date.now()))} />
        <RestButton primary title="Skip" label="Skip the rest" testID="rest-skip" onPress={() => update(stopRest)} />
      </Row>
    </Column>
  );
}
