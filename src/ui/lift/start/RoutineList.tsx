import { Pressable } from 'react-native';

import type { Routine } from '@/domain/lifting';
import { Card, Column, Label, Row, Text } from '@/ui/kit';
import { size } from '@/ui/tokens';

/** A routine-list program: every routine, Start on any. Nothing is scheduled. */
export function RoutineList({ routines, onStart }: { routines: readonly Routine[]; onStart: (r: Routine) => void }) {
  return (
    <Card testID="lift-routine-list">
      <Label>My routines</Label>
      {routines.map((r, i) => (
        <Pressable
          key={r.id}
          onPress={() => onStart(r)}
          testID={`lift-start-${i}`}
          accessibilityRole="button"
          accessibilityLabel={`Start ${r.name}, ${r.exercises.length} lifts`}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <Row minHeight={size.button} alignItems="center" gap="m" paddingVertical="s" borderTopWidth={1} borderTopColor="hairline">
            <Column flex={1}>
              <Text variant="title">{r.name}</Text>
              <Text variant="small" tone="muted">{`${r.exercises.length} ${r.exercises.length === 1 ? 'lift' : 'lifts'}`}</Text>
            </Column>
            <Text variant="strong">Start</Text>
          </Row>
        </Pressable>
      ))}
    </Card>
  );
}
