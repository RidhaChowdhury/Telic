import type { ReactNode } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Column, Row, Text } from '../kit';
import { size, space } from '../tokens';

/** An onboarding step: the question, its answers, and the main button held low. */
export function OnboardingPage({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: insets.top + space.m,
        paddingBottom: insets.bottom + space.m,
        paddingHorizontal: space.m,
        gap: space.l,
      }}
    >
      {children}
      <Column marginTop="auto" gap="s">
        {footer}
      </Column>
    </ScrollView>
  );
}

/** One of a few, as large tone blocks. The picked one is filled with ink. */
export function Choices<T extends string>({
  options,
  value,
  onChange,
  testID,
  large,
}: {
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  testID?: string;
  large?: boolean;
}) {
  return (
    <Row gap="s" testID={testID}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.7 : 1 })}
          >
            <Column
              minHeight={large ? size.button + space.l : size.button}
              alignItems="center"
              justifyContent="center"
              paddingHorizontal="xs"
              borderRadius="card"
              backgroundColor={on ? 'ink' : 'tone'}
            >
              <Text variant={large ? 'value' : 'strong'} tone={on ? 'onInk' : 'ink'} numberOfLines={1} adjustsFontSizeToFit>
                {o.label}
              </Text>
            </Column>
          </Pressable>
        );
      })}
    </Row>
  );
}
