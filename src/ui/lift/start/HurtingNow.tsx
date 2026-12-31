import { useState } from 'react';

import { HURT_NOTE } from '@/domain/coach/hurting';
import { addDays, dayKey, shortDay } from '@/domain/dates';
import { hurting, hurtIn } from '@/domain/lifting/day';
import { useLiftLog } from '@/state/useLifting';
import { Card, Column, Label, Text } from '@/ui/kit';

import { listed } from './words';

/** What hurts now, what that takes out of the workouts, and when it is back. Nothing when nothing hurts. */
export function HurtingNow() {
  const [today] = useState(() => dayKey(new Date()));
  const log = useLiftLog(today);
  const sore = hurting(log.situations, today);
  if (sore.length === 0) return null;
  const out = [...new Set(log.routines.flatMap((r) => hurtIn(r.exercises, log)?.out.map((l) => l.name) ?? []))];
  return (
    <Card testID="coach-hurting">
      {sore.map(({ part, from, last }) => (
        <Column key={part} gap="hair">
          <Label>{`Your ${part} hurts`}</Label>
          <Text tone="muted">{`Since ${shortDay(from)}. Counted until ${shortDay(last)}.`}</Text>
        </Column>
      ))}
      <Text>
        {out.length ? `Out of your workouts for now: ${listed(out)}.` : 'None of your lifts has to be left out for it.'}
      </Text>
      <Text variant="small" tone="muted">
        {`Your plan stays as it is. ${sore.length === 1 ? `From ${shortDay(addDays(sore[0]!.last, 1))} on it is back to normal. ` : ''}${HURT_NOTE}`}
      </Text>
    </Card>
  );
}
