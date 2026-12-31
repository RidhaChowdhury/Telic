import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { WorkoutKind } from '@/domain/log';
import { useLog, useLogActions } from '@/state/LogContext';
import { openSession } from '@/state/training';
import { useWater } from '@/state/useWater';
import {
  CloseIcon,
  closeSheet,
  Column,
  FoodIcon,
  Hairline,
  Icon,
  IconButton,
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

/** The icon of what is running: its own sport, so a run does not show a dumbbell. */
const RUNNING_ICON: Record<WorkoutKind, IconComponent> = { lift: LiftIcon, run: RunIcon, mobility: MobilityIcon };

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

/**
 * TD-3: the + sheet. Every logger is one tap. Water opens its own sheet over this one, and its last drink can be undone
 * here. While a workout or a session is running, Resume stands first: nothing else can start until that one ends.
 */
export default function AddSheet() {
  const insets = useSafeAreaInsets();
  const sessions = useLog((s) => s.log.sessions);
  const { startSession } = useLogActions();
  const water = useWater();
  const open = openSession({ sessions });

  const go = (path: '/food' | '/workout' | '/scan' | '/lift' | '/lift/workout') => {
    closeSheet(router);
    router.push(path);
  };
  const train = (kind: WorkoutKind, title: string) => {
    startSession(kind, title);
    go('/workout');
  };

  return (
    <Column
      padding="m"
      paddingTop="l"
      paddingBottom={insets.bottom + space.m}
      gap="gap"
      backgroundColor="sheet"
      testID="log-sheet"
    >
      {/* The button is larger than its icon. This lines the icon up with the rows below. */}
      <Row alignItems="center" justifyContent="space-between" marginRight={(size.icon - size.tap) / 2}>
        <Text variant="title" role="heading">
          Log
        </Text>
        <IconButton icon={CloseIcon} label="Close" onPress={() => closeSheet(router)} testID="sheet-close" />
      </Row>
      <Column>
        {open ? (
          <Choice
            icon={RUNNING_ICON[open.kind]}
            label="Resume"
            detail={open.title}
            testID="log-resume"
            onPress={() => go(open.kind === 'lift' ? '/lift/workout' : '/workout')}
          />
        ) : null}
        <Choice icon={FoodIcon} label="Food" testID="log-food" onPress={() => go('/food')} />
        <Choice
          icon={LiftIcon}
          label="Lift"
          testID="log-lift"
          onPress={() => go(open?.kind === 'lift' ? '/lift/workout' : '/lift')}
        />
        {/* A run or a routine cannot start beside what is running. Resume, above, is the way back to it. */}
        {open ? null : (
          <>
            <Choice icon={RunIcon} label="Run" testID="log-run" onPress={() => train('run', 'Run')} />
            <Choice icon={MobilityIcon} label="Mobility" testID="log-mobility" onPress={() => train('mobility', 'Mobility')} />
          </>
        )}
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
