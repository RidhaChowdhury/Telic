import { useState } from 'react';

import type { Program } from '@/domain/lifting';
import { AddIcon, Button, Card, Column, ListRow, Row, Text } from '@/ui/kit';

import { KIND_NAME } from './labels';

/** Every program, the active one marked. Tap one to open it. Create and delete live here too. */
export function ProgramList({
  programs,
  current,
  activeId,
  onOpen,
  onMakeActive,
  onCreate,
  onDelete,
}: {
  programs: readonly Program[];
  current: Program;
  activeId: string;
  onOpen: (id: string) => void;
  onMakeActive: () => void;
  onCreate: () => void;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const isActive = current.id === activeId;
  return (
    <Column gap="s">
      <Card paddingVertical="xs" testID="program-list">
        {programs.map((p, i) => (
          <Column key={p.id} testID={`program-row-${i}`}>
            <ListRow
              label={p.name || 'Untitled program'}
              detail={`${KIND_NAME[p.kind]} · ${p.days.length} ${p.days.length === 1 ? 'day' : 'days'}${p.id === current.id ? ' · Open' : ''}`}
              value={p.id === activeId ? 'Active' : undefined}
              chevron={p.id !== current.id}
              last={i === programs.length - 1}
              onPress={() => onOpen(p.id)}
            />
          </Column>
        ))}
      </Card>
      {isActive ? null : <Button title="Make this the active program" testID="program-activate" onPress={onMakeActive} />}
      <Button title="New program" kind="secondary" icon={AddIcon} testID="program-new" onPress={onCreate} />
      {programs.length > 1 ? (
        confirming ? (
          <Column gap="s" testID="program-delete-confirm-box">
            <Text>{`Delete ${current.name || 'this program'}? Its routines and your history stay.`}</Text>
            <Row gap="s">
              <Column flex={1}>
                <Button title="Cancel" kind="secondary" testID="program-delete-cancel" onPress={() => setConfirming(false)} />
              </Column>
              <Column flex={1}>
                <Button title="Delete" testID="program-delete-confirm" onPress={onDelete} />
              </Column>
            </Row>
          </Column>
        ) : (
          <Button title="Delete this program" kind="secondary" testID="program-delete" onPress={() => setConfirming(true)} />
        )
      ) : null}
    </Column>
  );
}
