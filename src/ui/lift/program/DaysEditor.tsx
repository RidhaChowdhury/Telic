import { useState } from 'react';

import { insertDay, moveDay, removeDay, startHere } from '@/domain/lifting/programEdit';
import type { Program, Routine } from '@/domain/lifting';
import {
  AddIcon,
  Button,
  Card,
  ChevronDown,
  ChevronUp,
  Column,
  DeleteIcon,
  Hairline,
  IconButton,
  ListRow,
  Row,
  Text,
} from '@/ui/kit';

const lifts = (r: Routine) => `${r.exercises.length} ${r.exercises.length === 1 ? 'lift' : 'lifts'}`;

/**
 * The days of a program in order, rest days included. Each day can move, go,
 * be started now (with its place in the program) or, in a rotation, become up next.
 */
export function DaysEditor({
  program,
  routines,
  upNextIndex,
  locked,
  canStart,
  onChange,
  onStart,
  onCreateRoutine,
}: {
  program: Program;
  routines: readonly Routine[];
  /** The day the rotation or block offers next. */
  upNextIndex: number | null;
  /** A workout from this program is open: its day numbers must not shift. */
  locked: boolean;
  canStart: boolean;
  onChange: (p: Program) => void;
  onStart: (routine: Routine, dayIndex: number) => void;
  onCreateRoutine: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const end = program.days.length;
  const add = (day: string | null) => {
    onChange(insertDay(program, end, day));
    setAdding(false);
  };
  return (
    <Column gap="s">
      {locked ? (
        <Text variant="small" tone="muted" testID="program-locked">
          A workout from this program is open. Finish or discard it to change the days.
        </Text>
      ) : null}
      {program.days.length === 0 ? (
        <Card testID="program-no-days">
          <Text variant="strong">No days yet</Text>
          <Text tone="muted">Add the routines you train, and rest days between them.</Text>
        </Card>
      ) : null}
      {program.days.map((id, i) => {
        const routine = id === null ? null : (routines.find((r) => r.id === id) ?? null);
        const name = id === null ? 'Rest day' : (routine?.name ?? 'Deleted routine');
        const notes = [
          routine ? lifts(routine) : null,
          i === upNextIndex ? 'Up next' : null,
          program.kind === 'block' && program.block?.done.includes(i) ? 'Done this week' : null,
        ].filter(Boolean);
        return (
          <Column key={i} gap="s" paddingBottom="s" testID={`program-day-${i}`}>
            <Hairline />
            <Row alignItems="center" gap="xs">
              <Column flex={1} gap="xs">
                <Text variant={i === upNextIndex ? 'title' : 'strong'}>{name}</Text>
                {notes.length ? (
                  <Text variant="small" tone="muted">
                    {notes.join(' · ')}
                  </Text>
                ) : null}
              </Column>
              {locked ? null : (
                <>
                  <IconButton
                    icon={ChevronUp}
                    label={`Move ${name} up`}
                    disabled={i === 0}
                    testID={`day-up-${i}`}
                    onPress={() => onChange(moveDay(program, i, i - 1))}
                  />
                  <IconButton
                    icon={ChevronDown}
                    label={`Move ${name} down`}
                    disabled={i === end - 1}
                    testID={`day-down-${i}`}
                    onPress={() => onChange(moveDay(program, i, i + 1))}
                  />
                  <IconButton
                    icon={DeleteIcon}
                    label={`Remove ${name}`}
                    testID={`day-remove-${i}`}
                    onPress={() => onChange(removeDay(program, i))}
                  />
                </>
              )}
            </Row>
            {routine && ((program.kind === 'rotation' && !locked && i !== upNextIndex) || canStart) ? (
              <Row gap="s">
                {program.kind === 'rotation' && !locked && i !== upNextIndex ? (
                  <Column flex={1}>
                    <Button
                      title="Start here"
                      kind="quiet"
                      testID={`day-start-here-${i}`}
                      onPress={() => onChange(startHere(program, i))}
                    />
                  </Column>
                ) : null}
                {canStart ? (
                  <Column flex={1}>
                    <Button
                      title={`Start ${routine.name}`}
                      kind="quiet"
                      testID={`day-start-${i}`}
                      onPress={() => onStart(routine, i)}
                    />
                  </Column>
                ) : null}
              </Row>
            ) : null}
          </Column>
        );
      })}
      {locked ? null : adding ? (
        <Card testID="program-add-panel">
          <Text variant="strong">Add a day</Text>
          {routines.length === 0 ? (
            <>
              <Text tone="muted">You have no routines yet.</Text>
              <Button title="Create a routine" kind="quiet" testID="program-create-routine" onPress={onCreateRoutine} />
            </>
          ) : (
            routines.map((r, i) => (
              <Column key={r.id} testID={`program-add-routine-${i}`}>
                <ListRow icon={AddIcon} label={r.name} detail={lifts(r)} onPress={() => add(r.id)} />
              </Column>
            ))
          )}
          <Column testID="program-add-rest">
            <ListRow icon={AddIcon} label="Rest day" last onPress={() => add(null)} />
          </Column>
          <Button title="Cancel" kind="quiet" testID="program-add-cancel" onPress={() => setAdding(false)} />
        </Card>
      ) : (
        <Button title="Add a day" kind="secondary" icon={AddIcon} testID="program-add-day" onPress={() => setAdding(true)} />
      )}
    </Column>
  );
}
