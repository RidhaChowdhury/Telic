import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatRest, setsDone } from '@/domain/lifting';
import type { WorkoutSession } from '@/domain/log';
import { Button, ChevronDown, Column, IconButton, Row, Text } from '@/ui/kit';
import { space } from '@/ui/theme';

import { useNow } from './useRest';

/** Own header: leave, time so far, routine name and sets done, Finish. Respects the top safe area. */
export function WorkoutHeader({
  session,
  onLeave,
  onFinish,
}: {
  session: WorkoutSession;
  onLeave: () => void;
  onFinish: () => void;
}) {
  const insets = useSafeAreaInsets();
  const now = useNow();
  const elapsed = formatRest(Math.max(0, (now - Date.parse(session.startedAt)) / 1000));
  const { done, total } = setsDone(session);
  return (
    <Column backgroundColor="page" paddingTop={insets.top + space.xs}>
      <Row alignItems="center" gap="xs" paddingLeft="s" paddingRight="m" paddingBottom="s">
        <IconButton icon={ChevronDown} label="Leave the workout open and go back" onPress={onLeave} testID="workout-leave" />
        <Text variant="title" numberOfLines={1}>
          {elapsed}
        </Text>
        <Column flex={1} paddingLeft="s">
          <Text variant="label" numberOfLines={2}>
            {session.title}
          </Text>
          <Text variant="meta">
            {done} of {total} sets
          </Text>
        </Column>
        <Button title="Finish" kind="secondary" onPress={onFinish} testID="workout-finish" />
      </Row>
    </Column>
  );
}
