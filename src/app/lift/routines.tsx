import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView } from 'react-native';

import { moveItem, NEW_ROUTINE_NAME } from '@/domain/lifting/routineEdit';
import type { Routine } from '@/domain/lifting';
import { useLog, useLogActions } from '@/state/LogContext';
import { newId } from '@/state/logStore';
import { useLifting } from '@/state/useLifting';
import { AddIcon, Button, Card, Column, DeleteIcon, Hairline, IconButton, Row, Text } from '@/ui/kit';
import { DragList, HANDLE_WIDTH } from '@/ui/lift/DragList';
import { size, space } from '@/ui/tokens';

const counts = (r: Routine) => {
  const sets = r.exercises.reduce((n, e) => n + e.sets, 0);
  return `${r.exercises.length} ${r.exercises.length === 1 ? 'lift' : 'lifts'} · ${sets} ${sets === 1 ? 'set' : 'sets'}`;
};

/** WK-7, the list: every routine, in order. */
export default function Routines() {
  const { routines } = useLifting();
  const programs = useLog((s) => s.log.programs);
  const { putRoutine, removeRoutine, addBulk } = useLogActions();
  const [asking, setAsking] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const target = routines.find((r) => r.id === asking);
  const usedBy = target ? programs.filter((p) => p.days.includes(target.id)).map((p) => p.name) : [];

  const create = () => {
    const id = newId();
    putRoutine({ id, name: NEW_ROUTINE_NAME, exercises: [], order: Math.max(-1, ...routines.map((r) => r.order)) + 1 });
    router.push(`/lift/routine/${id}`);
  };
  const reorder = (from: number, to: number) => {
    const next = moveItem(routines, from, to).map((r, i) => ({ ...r, order: i }));
    addBulk({ routines: next.filter((r, i) => routines[i]?.id !== r.id || routines[i]?.order !== r.order) });
  };

  return (
    <ScrollView
      scrollEnabled={!dragging}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.m, paddingBottom: space.xl, gap: space.m }}
    >
      <DragList
        flush
        items={routines}
        keyOf={(r) => r.id}
        onMove={reorder}
        onRemove={(i) => setAsking(routines[i]!.id)}
        onDragChange={setDragging}
        renderItem={(r, i) => (
          <Column backgroundColor="page" testID={`routine-row-${i}`}>
            <Row alignItems="center">
              <Pressable
                onPress={() => router.push(`/lift/routine/${r.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`${r.name}. ${counts(r)}`}
                accessibilityActions={[
                  ...(i > 0 ? [{ name: 'moveUp', label: 'Move up' }] : []),
                  ...(i < routines.length - 1 ? [{ name: 'moveDown', label: 'Move down' }] : []),
                  { name: 'delete', label: 'Delete' },
                ]}
                onAccessibilityAction={(e) => {
                  const name = e.nativeEvent.actionName;
                  if (name === 'moveUp') reorder(i, i - 1);
                  if (name === 'moveDown') reorder(i, i + 1);
                  if (name === 'delete') setAsking(r.id);
                }}
                style={{
                  flex: 1,
                  minHeight: size.tap + space.s,
                  justifyContent: 'center',
                  paddingLeft: HANDLE_WIDTH,
                  paddingVertical: space.s,
                }}
              >
                <Column gap={space.xs}>
                  <Text variant="strong" textAlign="left">
                    {r.name}
                  </Text>
                  <Text variant="small" tone="muted" textAlign="left">
                    {counts(r)}
                  </Text>
                </Column>
              </Pressable>
              <IconButton
                icon={DeleteIcon}
                label={`Delete ${r.name}`}
                color="muted"
                onPress={() => setAsking(r.id)}
                testID={`routine-delete-${i}`}
              />
            </Row>
            <Hairline />
          </Column>
        )}
      />

      {routines.length > 0 ? (
        <Text variant="small" tone="muted">
          Drag to reorder. Swipe to delete.
        </Text>
      ) : (
        <Text tone="muted">No routines yet.</Text>
      )}

      {target ? (
        <Card testID="routine-delete-ask">
          <Text>
            {usedBy.length
              ? `Delete ${target.name}? It will also come out of ${usedBy.join(' and ')}.`
              : `Delete ${target.name}? No program uses it. Past workouts stay.`}
          </Text>
          <Row gap="s">
            <Column flex={1}>
              <Button
                compact
                title="Delete"
                onPress={() => {
                  removeRoutine(target.id);
                  setAsking(null);
                }}
                testID="routine-delete-confirm"
              />
            </Column>
            <Column flex={1}>
              <Button title="Keep" kind="quiet" onPress={() => setAsking(null)} testID="routine-delete-cancel" />
            </Column>
          </Row>
        </Card>
      ) : null}

      <Button title="New routine" icon={AddIcon} onPress={create} testID="routine-new" />
    </ScrollView>
  );
}
