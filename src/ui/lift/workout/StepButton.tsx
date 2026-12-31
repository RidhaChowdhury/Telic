import { Pressable } from 'react-native';

import { Text } from '@/ui/kit';
import { usePalette } from '@/ui/theme';
import { radius, size, space } from '@/ui/tokens';

/**
 * A key beside a number, with what it does written on it: "−5", "+10". The one that is suggested has a heavier ring.
 * It is never pressed by the app.
 */
export function StepButton({
  way,
  what,
  step,
  ring = false,
  onPress,
  testID,
}: {
  way: 'down' | 'up';
  what: 'weight' | 'reps';
  /** Null: there is nothing further that way. */
  step: { readonly by: number; readonly to?: number } | null;
  ring?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const p = usePalette();
  const hint = step?.to === undefined ? undefined : `To ${step.to}${ring ? '. Suggested' : ''}`;
  return (
    <Pressable
      onPress={onPress}
      disabled={!step}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !step }}
      accessibilityLabel={`${way === 'down' ? 'Decrease' : 'Increase'} ${what}`}
      accessibilityHint={hint}
      style={({ pressed }) => ({
        minWidth: size.button + space.s,
        height: size.button,
        paddingHorizontal: space.s,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: radius.card,
        borderWidth: ring ? size.rule : 1,
        borderColor: ring ? p.ink : p.hairline,
        backgroundColor: p.lift,
        opacity: step ? (pressed ? 0.6 : 1) : 0.4,
      })}
    >
      <Text variant="rowTitle" maxFontSizeMultiplier={1.3} numberOfLines={1}>
        {way === 'down' ? '−' : '+'}
        {step?.by ?? ''}
      </Text>
    </Pressable>
  );
}
