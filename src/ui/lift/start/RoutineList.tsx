import { Pressable } from 'react-native';

import type { Routine } from '@/domain/lifting';
import { hurtIn, routineToday, type LiftLog } from '@/domain/lifting/day';
import { Card, Column, Hairline, Label, Row, Text } from '@/ui/kit';
import { size } from '@/ui/tokens';

import { HurtRow } from './DayCards';
import { plural } from './words';

/** A routine-list program: every routine, Start on any. Nothing is scheduled. Lifts that are out today are left out here too. */
export function RoutineList({
  routines,
  log,
  onStart,
  onHurting,
}: {
  routines: readonly Routine[];
  log: LiftLog;
  onStart: (r: Routine) => void;
  onHurting: () => void;
}) {
  const hurts = routines.flatMap((r) => hurtIn(r.exercises, log) ?? []);
  return (
    <Card testID="lift-routine-list">
      <Label>My routines</Label>
      {routines.map((r, i) => {
        const left = routineToday(r, log).exercises.length;
        const gone = r.exercises.length - left;
        const none = left === 0 && gone > 0;
        const line = none
          ? 'Every lift is out today'
          : [plural(left, 'lift'), gone ? `${gone} out today` : ''].filter(Boolean).join(' · ');
        return (
          <Pressable
            key={r.id}
            onPress={() => onStart(r)}
            disabled={none}
            testID={`lift-start-${i}`}
            accessibilityRole="button"
            accessibilityState={{ disabled: none }}
            accessibilityLabel={none ? `${r.name}. ${line}` : `Start ${r.name}. ${line}`}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
          >
            <Hairline />
            <Row minHeight={size.button} alignItems="center" gap="m" paddingVertical="s">
              <Column flex={1}>
                <Text variant="title">{r.name}</Text>
                <Text variant="small" tone="muted">
                  {line}
                </Text>
              </Column>
              {none ? null : <Text variant="strong">Start</Text>}
            </Row>
          </Pressable>
        );
      })}
      {hurts.length ? (
        <HurtRow
          hurts={{
            parts: [...new Set(hurts.flatMap((h) => h.parts))],
            out: [...new Map(hurts.flatMap((h) => h.out).map((l) => [l.exerciseId, l])).values()],
          }}
          onPress={onHurting}
        />
      ) : null}
    </Card>
  );
}
