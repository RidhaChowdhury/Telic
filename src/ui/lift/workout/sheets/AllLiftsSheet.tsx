import { useState } from 'react';
import { Pressable } from 'react-native';

import { formatGoal, isOpen, liftKey, setsDone, workSets } from '@/domain/lifting';
import { units } from '@/domain/lifting/edit';
import type { LiftExercise, WeightUnit, WorkoutSession } from '@/domain/log';
import { AddIcon, Button, Column, DoneIcon, Icon, Row, Sheet, Text } from '@/ui/kit';
import { DragList, HANDLE_WIDTH } from '@/ui/lift/DragList';
import { radius, size, space, usePalette } from '@/ui/theme';

import type { LiftAction } from '../LiftUnit';

const ACTIONS = [
  { name: 'earlier', label: 'Move earlier' },
  { name: 'later', label: 'Move later' },
  { name: 'remove', label: 'Remove from this workout' },
];

/** "4 sets done", "1 of 3 sets", "Superset · 3 sets · 30 × 16", "Skipped today" */
function progress(e: LiftExercise, paired: boolean, unit: WeightUnit): string {
  if (e.skipped) return 'Skipped today';
  const work = workSets(e.sets);
  const done = work.filter((x) => x.done).length;
  const sets = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'}`;
  const how =
    done === work.length
      ? `${sets(done)} done`
      : done > 0
        ? `${done} of ${sets(work.length)}`
        : [sets(work.length), work[0] ? formatGoal(work[0], unit) : ''].filter(Boolean).join(' · ');
  return paired ? `Superset · ${how}` : how;
}

/** Every lift with how far it is. Tap one to see it, drag to sort. The only place that lists full names at any text size. */
export function AllLiftsSheet({
  session,
  shown,
  unit,
  onClose,
  onPress,
  onSort,
  onAction,
  onAdd,
  onDiscard,
}: {
  session: WorkoutSession;
  shown: number;
  unit: WeightUnit;
  onClose: () => void;
  onPress: (key: string) => void;
  onSort: (key: string, to: number) => void;
  onAction: (key: string, action: LiftAction) => void;
  onAdd: () => void;
  onDiscard: () => void;
}) {
  const p = usePalette();
  const [sure, setSure] = useState(false);
  const { done, total } = setsDone(session);
  const all = units(session.exercises);
  const empty = session.exercises.length === 0;
  return (
    <Sheet
      title={session.title}
      detail={empty ? 'No lifts yet.' : `${done} of ${total} sets. Tap to jump. Drag to change the order.`}
      onClose={onClose}
      testID="sheet-all"
      footer={
        sure ? (
          <>
            <Text>Delete this workout and everything in it? This cannot be undone.</Text>
            <Row gap="s">
              <Column flex={1}>
                <Button compact title="Delete workout" onPress={onDiscard} testID="workout-discard-confirm" />
              </Column>
              <Column flex={1}>
                <Button title="Keep it" kind="secondary" onPress={() => setSure(false)} />
              </Column>
            </Row>
          </>
        ) : (
          <>
            <Button title="Add a lift" kind="secondary" icon={AddIcon} onPress={onAdd} testID="workout-add-exercise" />
            <Pressable
              onPress={() => setSure(true)}
              testID="workout-discard"
              accessibilityRole="button"
              accessibilityLabel="Discard workout"
              style={({ pressed }) => ({
                minHeight: size.tap,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Text variant="strong" tone="muted">
                Discard workout
              </Text>
            </Pressable>
          </>
        )
      }
    >
      {empty ? null : (
        <DragList
          items={all}
          keyOf={(u) => u.map((i) => liftKey(session.exercises[i]!)).join('+')}
          flush
          side="right"
          onMove={(from, to) => onSort(liftKey(session.exercises[all[from]![0]!]!), to)}
          renderItem={(unit_) => (
            <Column backgroundColor="sheet" borderTopWidth={1} borderTopColor="hairline" paddingRight={HANDLE_WIDTH}>
              {unit_.map((i) => {
                const e = session.exercises[i]!;
                const detail = progress(e, unit_.length > 1, unit);
                return (
                  <Pressable
                    key={liftKey(e)}
                    onPress={() => onPress(liftKey(e))}
                    testID={`all-lift-${i}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: i === shown }}
                    accessibilityLabel={`${e.name}. ${detail}${i === shown ? '. You are here' : ''}`}
                    accessibilityActions={ACTIONS}
                    onAccessibilityAction={(ev) => onAction(liftKey(e), ev.nativeEvent.actionName as LiftAction)}
                    style={({ pressed }) => ({
                      minHeight: size.sheetRow,
                      paddingVertical: space.s,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.m,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Column flex={1} gap="hair">
                      <Text
                        variant="strong"
                        textAlign="left"
                        tone={e.skipped ? 'muted' : 'ink'}
                        textDecorationLine={e.skipped ? 'line-through' : 'none'}
                      >
                        {e.name}
                      </Text>
                      <Text variant="meta" textAlign="left">
                        {detail}
                      </Text>
                    </Column>
                    {i === shown ? (
                      <Column
                        style={{ backgroundColor: p.ink, borderRadius: radius.pill }}
                        paddingHorizontal="gap"
                        minHeight={size.pill}
                        justifyContent="center"
                      >
                        <Text variant="label" tone="onInk">
                          Here
                        </Text>
                      </Column>
                    ) : !e.skipped && !isOpen(e) ? (
                      <Icon icon={DoneIcon} small />
                    ) : null}
                  </Pressable>
                );
              })}
            </Column>
          )}
        />
      )}
    </Sheet>
  );
}
