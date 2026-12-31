import type { LucideIcon } from 'lucide-react-native';
import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text as TText, useTheme } from 'tamagui';

import { size } from '../tokens';
import { AddButton, useMoreContrast } from './addButton';
import { DOCK_RISE, dock, tabLabel, type Running } from './dock';
import { FAMILY, TEXT } from './text';

export type Tab = {
  /** Stable name, also in the testID: `tab-today`. */
  id: string;
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  /** A 7 point dot: something here is unread. VoiceOver says what. */
  unread?: string;
};

/**
 * The one tab bar: icon and word, and the + in the middle on every tab. The first half of the tabs stands left of
 * the +, the rest right of it. It does not grow with the text size, like a system tab bar. Its box starts above the bar
 * it draws, because the + stands out over the top line and is touched there.
 */
export function TabBar({
  tabs,
  selected,
  onAdd,
  running = null,
  haptics,
}: {
  tabs: readonly Tab[];
  /** The id of the tab that is open. */
  selected: string;
  onAdd: () => void;
  running?: Running;
  haptics?: boolean;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const moreContrast = useMoreContrast();
  const half = Math.ceil(tabs.length / 2);
  const colour = (name: 'ink' | 'muted') => t[name]?.val as string;

  const item = (tab: Tab, index: number) => {
    const on = tab.id === selected;
    return (
      <Pressable
        key={tab.id}
        onPress={tab.onPress}
        testID={`tab-${tab.id}`}
        // As React Navigation's own bar does it: iOS has no tab role for a bar an app draws, so the words say it.
        role={Platform.OS === 'ios' ? 'button' : 'tab'}
        aria-selected={on}
        aria-label={Platform.OS === 'ios' ? tabLabel(tab.label, index, tabs.length) : tab.label}
        accessibilityValue={tab.unread ? { text: tab.unread } : undefined}
        style={({ pressed }) => ({
          flex: 1,
          height: size.tabBar,
          alignItems: 'center',
          paddingTop: size.tabIconMiddle - size.iconTab / 2,
          gap: size.tabLabelTop - size.tabIconMiddle - size.iconTab / 2,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <View>
          <tab.icon size={size.iconTab} strokeWidth={2} color={colour(on ? 'ink' : 'muted')} />
          {tab.unread ? (
            <View
              style={{
                position: 'absolute',
                top: -size.tabDot / 2,
                right: -size.tabDot / 2,
                width: size.tabDot,
                height: size.tabDot,
                borderRadius: size.tabDot / 2,
                backgroundColor: t.recover?.val as string,
              }}
            />
          ) : null}
        </View>
        <TText
          fontFamily={FAMILY}
          {...TEXT.tabLabel}
          allowFontScaling={false}
          numberOfLines={1}
          color={on || moreContrast ? 'ink' : 'muted'}
        >
          {tab.label}
        </TText>
      </Pressable>
    );
  };

  return (
    <View pointerEvents="box-none" style={{ height: DOCK_RISE + size.tabBar + insets.bottom, marginTop: -DOCK_RISE }}>
      <View
        style={{
          position: 'absolute',
          top: DOCK_RISE,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: t.page?.val as string,
          borderTopWidth: size.tabLine,
          borderTopColor: (moreContrast ? t.muted?.val : t.hairline?.val) as string,
        }}
      />
      <View role="tablist" style={{ marginTop: DOCK_RISE, height: size.tabBar, flexDirection: 'row' }}>
        {tabs.slice(0, half).map(item)}
        <View style={{ flex: 1 }} />
        {tabs.slice(half).map((tab, i) => item(tab, half + i))}
      </View>
      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', top: DOCK_RISE + dock().targetTop, left: 0, right: 0, bottom: 0, alignItems: 'center' }}
      >
        <AddButton onPress={onAdd} running={running} haptics={haptics} bottomInset={insets.bottom} />
      </View>
    </View>
  );
}
