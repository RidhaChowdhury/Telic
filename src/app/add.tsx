import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable } from 'react-native';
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
import { size, space } from '@/ui/theme';

const ML_PER_OZ = 29.5735;

/** One logger: a full-width row under a hairline, with a muted line when there is something to say. */
function Choice({
  icon,
  label,
  detail,
  onPress,
  testID,
  trailing,
}: {
  icon: IconComponent;
  label: string;
  detail?: string;
  onPress: () => void;
  testID: string;
  /** A button of its own at the end of the row, beside the row's tap area and not inside it. */
  trailing?: ReactNode;
}) {
  return (
    <Column>
      <Hairline />
      <Row alignItems="center" gap="s">
        <Pressable
          onPress={onPress}
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={detail}
          style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.6 : 1 })}
        >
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
        {trailing}
      </Row>
    </Column>
  );
}

/** TD-3: the center + sheet. Every logger is one tap; water is one tap with Undo. */
export default function AddSheet() {
  const insets = useSafeAreaInsets();
  const { state, startSession, putCheck } = useLog();
  // Pounds means fluid ounces for water too.
  const imperial = state.profile.weightUnit === 'lb';
  const open = openSession(state);
  const today = dayKey(new Date());
  const water = checkOn(state, today)?.waterMl ?? 0;
  /** The amount before the last glass. Undo stays until the sheet closes: nothing here may move under a finger. */
  const [undo, setUndo] = useState<number | null>(null);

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
    <Column
      padding="m"
      paddingTop="l"
      paddingBottom={insets.bottom + space.m}
      gap="gap"
      backgroundColor="card"
      testID="log-sheet"
    >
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
          detail={`${amount(water)} today`}
          testID="log-water"
          onPress={addWater}
          trailing={
            undo !== null ? (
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
                  <Icon icon={UndoIcon} small />
                  <Text variant="strong">Undo</Text>
                </Row>
              </Pressable>
            ) : undefined
          }
        />
        <Choice icon={ScanIcon} label="Scan barcode" testID="log-scan" onPress={() => go('/scan')} />
      </Column>
    </Column>
  );
}
