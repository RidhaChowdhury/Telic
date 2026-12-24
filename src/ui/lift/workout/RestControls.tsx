import { Pressable } from 'react-native';

import { Column, Text } from '@/ui/kit';
import { radius, size, space, usePalette } from '@/ui/theme';

import type { RestClock } from './useRest';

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
