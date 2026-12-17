import { router } from 'expo-router';

import { useLog } from '@/state/LogContext';
import { Card, Label, ListRow, Section, Text } from '@/ui/kit';
import { Screen } from '@/ui/components';
import { AREAS } from '@/ui/settings/areas';

const GOAL: Record<string, string> = { lose: 'Losing fat', maintain: 'Maintaining', gain: 'Gaining' };
const FOCUS: Record<string, string> = { lifting: 'Lifting', running: 'Running', hybrid: 'Lifting and running', general: 'General health' };

/** You: who the plan is for, then every setting grouped by area. */
export default function YouScreen() {
  const { state } = useLog();
  const { goal, focus } = state.profile;

  return (
    <Screen>
      <Text variant="title">You</Text>
      <Card>
        <Text variant="strong">
          {GOAL[goal] ?? 'No goal yet'}, {FOCUS[focus] ?? 'no focus yet'}
        </Text>
        <Text variant="small" tone="muted">
          Change these under Food and Training.
        </Text>
      </Card>
      <Section>
        <Label>Settings</Label>
        <Card paddingVertical="xs">
          {AREAS.map((a, i) => (
            <ListRow
              key={a.id}
              icon={a.icon}
              label={a.title}
              detail={a.detail}
              chevron
              last={i === AREAS.length - 1}
              onPress={() => router.push({ pathname: '/settings/[area]', params: { area: a.id } })}
            />
          ))}
        </Card>
      </Section>
    </Screen>
  );
}
