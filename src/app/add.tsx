import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dayKey } from '@/domain/dates';
import { GLASS_ML, type WorkoutKind } from '@/domain/log';
import { useLog } from '@/state/LogContext';
import { checkOn, openSession } from '@/state/logStore';
import {
  Column,
  FoodIcon,
  Icon,
  LiftIcon,
  MobilityIcon,
  Row,
  RunIcon,
  ScanIcon,
  Text,
  UndoIcon,
  WaterIcon,
  type IconComponent,
} from '@/ui/kit';
import { radius, size, space, usePalette } from '@/ui/theme';

const ML_PER_OZ = 29.5735;

const UNDO_MS = 4000;

function Tile({ icon, label, onPress, testID }: { icon: IconComponent; label: string; onPress: () => void; testID: string }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: size.tap * 1.8,
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.xs,
        borderRadius: radius.card,
        backgroundColor: p.card,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon icon={icon} />
      <Text variant="small" fontWeight="600">
        {label}
      </Text>
    </Pressable>
  );
}

function Quick({ icon, label, onPress, testID }: { icon: IconComponent; label: string; onPress: () => void; testID: string }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: size.tap,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s,
        paddingHorizontal: space.m,
        borderRadius: radius.l,
        backgroundColor: p.card,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon icon={icon} small />
      <Text variant="small">{label}</Text>
    </Pressable>
  );
}

/** TD-3: the center + sheet. Every logger is one tap; water is one tap with Undo. */
export default function AddSheet() {
  const insets = useSafeAreaInsets();
  const p = usePalette();
  const { state, startSession, putCheck } = useLog();
  // Pounds means fluid ounces for water too.
  const imperial = state.profile.weightUnit === 'lb';
  const open = openSession(state);
  const today = dayKey(new Date());
  const water = checkOn(state, today)?.waterMl ?? 0;
  const [undo, setUndo] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const go = (path: '/food' | '/workout' | '/scan' | '/lift' | '/lift/workout') => {
    router.back();
    router.push(path);
  };
  const train = (kind: WorkoutKind, title: string) => {
    if (!open) startSession(kind, title);
    go('/workout');
  };
  const addWater = () => {
    putCheck({ waterMl: water + GLASS_ML });
    setUndo(water);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setUndo(null), UNDO_MS);
  };
  const undoWater = () => {
    if (undo === null) return;
    putCheck({ waterMl: undo });
    setUndo(null);
  };

  const resume = (k: WorkoutKind) => open?.kind === k;

  return (
    <Column padding="m" paddingBottom={insets.bottom + space.m} gap="m" backgroundColor="page" testID="log-sheet">
      <Row gap="s">
        <Tile icon={FoodIcon} label="Food" testID="log-food" onPress={() => go('/food')} />
        <Tile
          icon={LiftIcon}
          label={resume('lift') ? 'Resume' : 'Lift'}
          testID="log-lift"
          onPress={() => go(resume('lift') ? '/lift/workout' : '/lift')}
        />
        <Tile icon={RunIcon} label={resume('run') ? 'Resume' : 'Run'} testID="log-run" onPress={() => train('run', 'Run')} />
        <Tile
          icon={MobilityIcon}
          label={resume('mobility') ? 'Resume' : 'Mobility'}
          testID="log-mobility"
          onPress={() => train('mobility', 'Mobility')}
        />
      </Row>
      <Text variant="label">Quick</Text>
      <Row gap="s">
        <Quick
          icon={WaterIcon}
          label={imperial ? `Water +${Math.round(GLASS_ML / ML_PER_OZ)} oz` : `Water +${GLASS_ML} ml`}
          testID="log-water"
          onPress={addWater}
        />
        <Quick icon={ScanIcon} label="Scan barcode" testID="log-scan" onPress={() => go('/scan')} />
      </Row>
      {undo !== null ? (
        <View
          testID="water-toast"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: space.s,
            borderRadius: radius.l,
            backgroundColor: p.ink,
          }}
        >
          <Text variant="small" style={{ color: p.page }}>
            Water added · {imperial ? `${Math.round(water / ML_PER_OZ)} oz` : `${(water / 1000).toFixed(2)} L`} today
          </Text>
          <Pressable
            onPress={undoWater}
            accessibilityRole="button"
            accessibilityLabel="Undo water"
            testID="water-undo"
            hitSlop={10}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon icon={UndoIcon} color="page" small />
              <Text variant="small" fontWeight="600" style={{ color: p.page }}>
                Undo
              </Text>
            </View>
          </Pressable>
        </View>
      ) : null}
    </Column>
  );
}
