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
  Hairline,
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

/** One logger: a full-width row under a hairline, with a muted line when there is something to say. */
function Choice({
  icon,
  label,
  detail,
  onPress,
  testID,
}: {
  icon: IconComponent;
  label: string;
  detail?: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={detail}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Hairline />
      <Row minHeight={size.row + space.s} alignItems="center" gap="m" paddingVertical="s">
        <Icon icon={icon} />
        <Column flex={1}>
          <Text variant="strong">{label}</Text>
          {detail ? (
            <Text variant="small" tone="muted">
              {detail}
            </Text>
          ) : null}
        </Column>
      </Row>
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
  const resumeDetail = (k: WorkoutKind) => (resume(k) ? open?.title : undefined);
  const amount = (ml: number) => (imperial ? `${Math.round(ml / ML_PER_OZ)} oz` : `${(ml / 1000).toFixed(2)} L`);

  return (
    <Column padding="m" paddingTop="l" paddingBottom={insets.bottom + space.m} gap="gap" backgroundColor="card" testID="log-sheet">
      <Column>
        <Choice icon={FoodIcon} label="Food" testID="log-food" onPress={() => go('/food')} />
        <Choice
          icon={LiftIcon}
          label={resume('lift') ? 'Resume' : 'Lift'}
          detail={resumeDetail('lift')}
          testID="log-lift"
          onPress={() => go(resume('lift') ? '/lift/workout' : '/lift')}
        />
        <Choice
          icon={RunIcon}
          label={resume('run') ? 'Resume' : 'Run'}
          detail={resumeDetail('run')}
          testID="log-run"
          onPress={() => train('run', 'Run')}
        />
        <Choice
          icon={MobilityIcon}
          label={resume('mobility') ? 'Resume' : 'Mobility'}
          detail={resumeDetail('mobility')}
          testID="log-mobility"
          onPress={() => train('mobility', 'Mobility')}
        />
      </Column>
      <Text variant="label">Quick</Text>
      <Column>
        <Choice
          icon={WaterIcon}
          label={imperial ? `Water +${Math.round(GLASS_ML / ML_PER_OZ)} oz` : `Water +${GLASS_ML} ml`}
          detail={water > 0 ? `${amount(water)} today` : undefined}
          testID="log-water"
          onPress={addWater}
        />
        <Choice icon={ScanIcon} label="Scan barcode" testID="log-scan" onPress={() => go('/scan')} />
      </Column>
      {undo !== null ? (
        <View
          testID="water-toast"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: space.s,
            paddingHorizontal: space.m,
            borderRadius: radius.l,
            backgroundColor: p.ink,
          }}
        >
          <Text variant="small" tone="onInk" flexShrink={1}>
            Water added · {amount(water)} today
          </Text>
          <Pressable
            onPress={undoWater}
            accessibilityRole="button"
            accessibilityLabel="Undo water"
            testID="water-undo"
            style={({ pressed }) => ({
              minHeight: size.tap,
              minWidth: size.tap,
              justifyContent: 'center',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Row alignItems="center" gap="xs">
              <Icon icon={UndoIcon} color="onInk" small />
              <Text variant="strong" tone="onInk">
                Undo
              </Text>
            </Row>
          </Pressable>
        </View>
      ) : null}
    </Column>
  );
}
