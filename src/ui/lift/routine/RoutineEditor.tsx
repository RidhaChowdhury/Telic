import { router, Stack, useNavigation } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView } from 'react-native';

import { pastFor, topKg, warmupCounts, type ExercisePlan } from '@/domain/lifting';
import { cleanName, isUntouched, link, move, remove, unlink, canLink } from '@/domain/lifting/routineEdit';
import { useLog, useLogActions } from '@/state/LogContext';
import { newId } from '@/state/logStore';
import { useLifting } from '@/state/useLifting';
import { AddIcon, Button, Card, Column, Field, Row, Text } from '@/ui/kit';
import { size, space } from '@/ui/tokens';

import { DragList } from '../DragList';
import { ExerciseCard } from './ExerciseCard';

const UNDO_MS = 4000;

interface Undo {
  name: string;
  before: readonly ExercisePlan[];
  /** The list right after the removal. Any later edit makes the offer stale. */
  after: readonly ExercisePlan[];
}

/** WK-7. Every change is saved as it is made; Save only goes back. */
export function RoutineEditor({ id }: { id: string }) {
  const { routines, settings, unit, program } = useLifting();
  const sessions = useLog((s) => s.log.sessions);
  const { putRoutine, removeRoutine, putProgram } = useLogActions();
  const routine = routines.find((r) => r.id === id);
  const navigation = useNavigation();

  const [name, setName] = useState(routine?.name ?? '');
  const [open, setOpen] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [undo, setUndo] = useState<Undo | null>(null);

  // Once the screen has been left (Save, back, swipe) tidy up. The picker covering it is not leaving.
  const latest = useRef({ routine, name, putRoutine, removeRoutine });
  useEffect(() => {
    latest.current = { routine, name, putRoutine, removeRoutine };
  });
  useEffect(() => {
    const off = navigation.addListener('removed', () => {
      const c = latest.current;
      if (!c.routine) return;
      const final = { ...c.routine, name: c.name.trim() ? cleanName(c.name) : c.routine.name };
      if (isUntouched(final)) c.removeRoutine(final.id);
      else if (final.name !== c.routine.name) c.putRoutine(final);
    });
    // The event comes after this cleanup has run, so unsubscribe a moment later.
    return () => void queueMicrotask(off);
  }, [navigation]);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [undo]);

  const openPlan = routine?.exercises.find((p) => p.key === open) ?? null;
  const lastTopKg = useMemo(() => {
    if (!openPlan) return null;
    const last = pastFor(sessions, openPlan)[0];
    return last ? topKg(last.exercise.sets) : null;
  }, [sessions, openPlan]);

  if (!routine) {
    return (
      <Column padding="m">
        <Text>This routine is gone.</Text>
      </Column>
    );
  }

  const exercises = routine.exercises;
  const save = (next: readonly ExercisePlan[]) => putRoutine({ ...routine, exercises: next });
  const defaults = warmupCounts(exercises);
  const picker = (replace?: string) => router.push(`/lift/picker?for=routine&id=${id}${replace ? `&replace=${replace}` : ''}`);
  const removeAt = (i: number) => {
    const plan = exercises[i]!;
    const after = remove(exercises, i);
    save(after);
    setUndo({ name: plan.name, before: exercises, after });
    if (open === plan.key) setOpen(null);
  };
  const moveTo = (from: number, to: number) => save(move(exercises, from, to));
  const inProgram = !program || program.days.includes(id);
  const showUndo = undo !== null && undo.after === exercises;

  return (
    <>
      <Stack.Screen
        options={{
          title: name.trim() || 'Routine',
          headerRight: () => (
            <Pressable
              testID="routine-save"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/lift/routines'))}
              accessibilityRole="button"
              accessibilityLabel="Save"
              style={{ minHeight: size.tap, minWidth: size.tap, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text variant="strong">Save</Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView
        scrollEnabled={!dragging}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.m, paddingBottom: space.xl, gap: space.m }}
      >
        <Field
          label="Routine name"
          placeholder="Routine name"
          value={name}
          onChangeText={(text) => {
            setName(text);
            if (text.trim()) putRoutine({ ...routine, name: text });
          }}
          testID="routine-name"
        />

        <DragList
          items={exercises}
          keyOf={(p) => p.key}
          tightAfter={(i) => exercises[i]!.superset !== null && exercises[i]!.superset === exercises[i + 1]?.superset}
          onMove={moveTo}
          onRemove={removeAt}
          onDragChange={(d) => {
            setDragging(d);
            if (d) setOpen(null);
          }}
          renderItem={(plan, i) => (
            <ExerciseCard
              plan={plan}
              index={i}
              count={exercises.length}
              open={open === plan.key}
              settings={settings}
              unit={unit}
              defaultWarmups={defaults[i]!}
              lastTopKg={open === plan.key ? lastTopKg : null}
              joined={plan.superset === null ? null : exercises[i + 1]?.superset === plan.superset ? 'below' : 'above'}
              canLinkNext={canLink(exercises, i)}
              onToggle={() => setOpen(open === plan.key ? null : plan.key)}
              onChange={(next) => save(exercises.map((p) => (p.key === plan.key ? next : p)))}
              onMoveUp={() => moveTo(i, i - 1)}
              onMoveDown={() => moveTo(i, i + 1)}
              onRemove={() => removeAt(i)}
              onSwap={() => picker(plan.key)}
              onLinkNext={() => save(link(exercises, i, newId()))}
              onUnlink={() => save(unlink(exercises, i))}
            />
          )}
        />

        {exercises.length > 0 ? (
          <Text variant="small" tone="muted">
            Drag to reorder. Swipe to remove.
          </Text>
        ) : null}

        {showUndo ? (
          <Card>
            <Row alignItems="center" justifyContent="space-between" gap="s">
              <Text flex={1}>{`Removed ${undo.name}`}</Text>
              <Pressable
                testID="routine-undo"
                onPress={() => {
                  save(undo.before);
                  setUndo(null);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Undo remove ${undo.name}`}
                style={{ minHeight: size.tap, justifyContent: 'center', paddingHorizontal: space.s }}
              >
                <Text variant="strong">Undo</Text>
              </Pressable>
            </Row>
          </Card>
        ) : null}

        <Button title="Add exercise" kind="secondary" icon={AddIcon} onPress={() => picker()} testID="routine-add-exercise" />

        {!inProgram && program ? (
          <Button
            title={`Add to ${program.name}`}
            kind="secondary"
            onPress={() => putProgram({ ...program, days: [...program.days, id] })}
            testID="routine-add-to-program"
          />
        ) : null}
      </ScrollView>
    </>
  );
}
