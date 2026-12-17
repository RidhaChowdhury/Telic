import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GLASS_ML } from '@/domain/log';
import { useLog } from '@/state/LogContext';
import { checkOn, openSession } from '@/state/logStore';
import { dayKey } from '@/domain/dates';
import { Column, FoodIcon, Icon, LiftIcon, Row, RunIcon, Text, WaterIcon, type IconComponent } from '@/ui/kit';
import { radius, size, space, usePalette } from '@/ui/theme';

function Tile({ icon, label, detail, onPress }: { icon: IconComponent; label: string; detail: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${detail}`}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: size.tap * 2,
        padding: space.m,
        gap: space.s,
        borderRadius: radius.l,
        borderWidth: 1,
        borderColor: p.hairline,
        backgroundColor: p.card,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon icon={icon} />
      <Text variant="strong">{label}</Text>
      <Text variant="small" tone="muted">
        {detail}
      </Text>
    </Pressable>
  );
}

/** The center button's sheet: one tap to start any log. */
export default function AddSheet() {
  const insets = useSafeAreaInsets();
  const { state, startSession, putCheck } = useLog();
  const open = openSession(state);
  const water = checkOn(state, dayKey(new Date()))?.waterMl ?? 0;

  const go = (path: '/food' | '/workout') => {
    router.back();
    router.push(path);
  };
  const train = (kind: 'lift' | 'run') => {
    if (!open) startSession(kind, kind === 'lift' ? 'Lifting' : 'Run');
    go('/workout');
  };

  return (
    <Column padding="m" paddingBottom={insets.bottom + space.m} gap="m" backgroundColor="page">
      <Text variant="title">Log</Text>
      <Row gap="s">
        <Tile icon={FoodIcon} label="Food" detail="Search, recent or scan" onPress={() => go('/food')} />
        <Tile
          icon={LiftIcon}
          label={open?.kind === 'lift' ? 'Resume lift' : 'Lift'}
          detail={open ? `${open.title} in progress` : 'Start a session'}
          onPress={() => train('lift')}
        />
      </Row>
      <Row gap="s">
        <Tile
          icon={RunIcon}
          label={open?.kind === 'run' ? 'Resume run' : 'Run'}
          detail={open ? `${open.title} in progress` : 'Start the timer'}
          onPress={() => train('run')}
        />
        <Tile
          icon={WaterIcon}
          label={`Water +${GLASS_ML} ml`}
          detail={`${(water / 1000).toFixed(2)} L today`}
          onPress={() => {
            putCheck({ waterMl: water + GLASS_ML });
            router.back();
          }}
        />
      </Row>
    </Column>
  );
}
