import type { ExercisePlan } from '@/domain/lifting';
import type { Ready } from '@/domain/lifting/day';
import { Column, Hairline, Row, Text } from '@/ui/kit';

import { setsShown, setsSpoken } from './words';

function LiftRow({ name, value, spoken, muted }: { name: string; value: string; spoken: string; muted?: boolean }) {
  const tone = muted ? 'muted' : 'ink';
  return (
    <Column>
      <Hairline />
      <Row paddingVertical="s" alignItems="center" gap="m" accessible aria-label={spoken}>
        <Text flex={1} tone={tone}>
          {name}
        </Text>
        <Text variant="strong" tone={tone}>
          {value}
        </Text>
      </Row>
    </Column>
  );
}

/** Every lift of the workout with its sets and reps. Each is read out as one thing. */
export function LiftRows({ ready, muted }: { ready: Ready; muted?: boolean }) {
  return (
    <Column>
      {ready.lifts.map((l, i) => {
        const sets = ready.preview.counts[i]!;
        return (
          <LiftRow
            key={l.key}
            name={l.name}
            value={setsShown(l, sets)}
            spoken={`${l.name}. ${setsSpoken(l, sets)}`}
            muted={muted}
          />
        );
      })}
    </Column>
  );
}

/** The lifts that are not there today, by name. */
export function OutRows({ lifts }: { lifts: readonly ExercisePlan[] }) {
  return (
    <Column>
      {lifts.map((l) => (
        <LiftRow key={l.key} name={l.name} value="Out" spoken={`${l.name}, out`} muted />
      ))}
    </Column>
  );
}
