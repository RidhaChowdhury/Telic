import { Pressable } from 'react-native';

import type { ProgramKind } from '@/domain/lifting';
import { Card, Column, DoneIcon, Icon, Row, Text } from '@/ui/kit';
import { size } from '@/ui/tokens';

import { KIND_CARD } from './labels';

const KINDS: readonly ProgramKind[] = ['list', 'rotation', 'block'];

/** Three ways to follow a program. Switching keeps its routines, order and history. */
export function KindCards({ kind, weeks, onChange }: { kind: ProgramKind; weeks: number; onChange: (k: ProgramKind) => void }) {
  return (
    <Column gap="s">
      <Card paddingVertical="xs" gap={0}>
        {KINDS.map((k, i) => {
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
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <Row gap="m" alignItems="center" paddingVertical="gap" borderTopWidth={i === 0 ? 0 : 1} borderTopColor="hairline">
                <Column flex={1} gap="xs">
                  <Text variant={on ? 'strong' : 'body'}>{card.title}</Text>
                  <Text variant="small" tone="muted">
                    {card.line(weeks)}
                  </Text>
                </Column>
                <Column width={size.icon}>{on ? <Icon icon={DoneIcon} /> : null}</Column>
              </Row>
            </Pressable>
          );
        })}
      </Card>
      <Text variant="small" tone="muted">
        Switching keeps your routines, their order and your history.
      </Text>
    </Column>
  );
}
