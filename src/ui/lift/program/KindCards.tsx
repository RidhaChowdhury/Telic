import { Pressable } from 'react-native';

import type { ProgramKind } from '@/domain/lifting';
import { Column, DoneIcon, Icon, Row, Text } from '@/ui/kit';

import { KIND_CARD } from './labels';

const KINDS: readonly ProgramKind[] = ['list', 'rotation', 'block'];

/** Three ways to follow a program. Switching keeps its routines, order and history. */
export function KindCards({ kind, weeks, onChange }: { kind: ProgramKind; weeks: number; onChange: (k: ProgramKind) => void }) {
  return (
    <Column gap="s">
      {KINDS.map((k) => {
        const on = k === kind;
        const card = KIND_CARD[k];
        return (
          <Pressable
            key={k}
            onPress={() => onChange(k)}
            testID={`program-kind-${k}`}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, selected: on }}
            accessibilityLabel={`${card.title}. ${card.line(weeks)}`}
          >
            <Row
              backgroundColor="card"
              borderRadius="card"
              padding="m"
              gap="m"
              alignItems="center"
              borderWidth={2}
              borderColor={on ? 'ink' : 'card'}
            >
              <Column flex={1} gap="xs">
                <Text variant="strong">{card.title}</Text>
                <Text variant="small" tone="muted">
                  {card.line(weeks)}
                </Text>
              </Column>
              {on ? <Icon icon={DoneIcon} /> : null}
            </Row>
          </Pressable>
        );
      })}
      <Text variant="small" tone="muted">
        Switching keeps your routines, their order and your history.
      </Text>
    </Column>
  );
}
