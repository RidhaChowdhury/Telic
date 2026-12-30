import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, View } from 'react-native';

import { DoneIcon, Icon, Row, Text } from '@/ui/kit';
import { size, space } from '@/ui/theme';

const SHOWN_MS = 8000;

/** "Seated Cable Row removed", with Undo. It floats over the end of the page, so nothing moves. Stays while VoiceOver is on. */
export function UndoBar({
  name,
  count,
  onUndo,
  onGone,
}: {
  name: string;
  /** Removals that can be undone: a new one starts the time again. */ count: number;
  onUndo: () => void;
  onGone: () => void;
}) {
  const [reader, setReader] = useState(false);
  useEffect(() => {
    // A browser cannot tell, and answers yes.
    if (Platform.OS === 'web') return;
    void AccessibilityInfo.isScreenReaderEnabled().then(setReader);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setReader);
    return () => sub.remove();
  }, []);
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(`${name} removed. Undo available`);
    if (reader) return;
    const id = setTimeout(onGone, SHOWN_MS);
    return () => clearTimeout(id);
  }, [name, count, reader, onGone]);
  return (
    // Takes no room, but has a size of its own: iOS did not find Undo inside a view without one.
    <View pointerEvents="box-none" style={{ height: size.button, marginTop: -size.button, zIndex: 5 }}>
      <Row
        testID="lift-removed"
        position="absolute"
        left={space.m}
        right={space.m}
        bottom={0}
        minHeight={size.button}
        paddingLeft="m"
        paddingRight="xs"
        gap="s"
        alignItems="center"
        borderRadius="l"
        backgroundColor="ink"
      >
        <Icon icon={DoneIcon} color="onInk" small />
        <Text variant="strong" tone="onInk" flex={1}>
          {`${name} removed`}
        </Text>
        <Pressable
          onPress={onUndo}
          testID="lift-undo"
          accessibilityRole="button"
          accessibilityLabel={`Undo removing ${name}`}
          style={({ pressed }) => ({
            minHeight: size.tap,
            minWidth: size.tap,
            paddingHorizontal: space.m,
            justifyContent: 'center',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text variant="strong" tone="onInk" textDecorationLine="underline">
            Undo
          </Text>
        </Pressable>
      </Row>
    </View>
  );
}
