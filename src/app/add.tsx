import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { WorkoutKind } from '@/domain/log';
import { useLog, useLogActions } from '@/state/LogContext';
import { openSession } from '@/state/training';
import { useWater } from '@/state/useWater';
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
          accessibilityLabel={detail ? `${label}. ${detail}` : label}
          style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.6 : 1 })}
        >
          <Row minHeight={size.row + space.s} alignItems="center" gap="m" paddingVertical="s">
            <Icon icon={icon} />
            <Column flex={1}>
              <Text variant="strong" textAlign="left">
                {label}
              </Text>
              {detail ? (
                <Text variant="small" tone="muted" textAlign="left">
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

/** TD-3: the center + sheet. Every logger is one tap. Water opens its own sheet over this one, and its last drink can be undone here. */
export default function AddSheet() {
  const insets = useSafeAreaInsets();
  const sessions = useLog((s) => s.log.sessions);
  const { startSession } = useLogActions();
  const water = useWater();
  const open = openSession({ sessions });

  const go = (path: '/food' | '/workout' | '/scan' | '/lift' | '/lift/workout') => {
    router.back();
    router.push(path);
  };
  const train = (kind: WorkoutKind, title: string) => {
    if (!open) startSession(kind, title);
    go('/workout');
  };

  const resume = (k: WorkoutKind) => open?.kind === k;
  const resumeDetail = (k: WorkoutKind) => (resume(k) ? open?.title : undefined);

  return (
    <Column
      padding="m"
      paddingTop="l"
      paddingBottom={insets.bottom + space.m}
      gap="gap"
      backgroundColor="sheet"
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
          label="Water"
          detail={water.ready ? `${water.total} today` : undefined}
          testID="log-water"
          onPress={() => router.push('/add/water')}
          trailing={
            water.last ? (
              <Pressable
                onPress={water.undo}
                accessibilityRole="button"
                accessibilityLabel={`Undo ${water.last.amount}`}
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
