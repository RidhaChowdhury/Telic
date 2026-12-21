import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatRest } from '@/domain/lifting';
import type { WorkoutSession } from '@/domain/log';
import { Button, ChevronDown, Column, Hairline, IconButton, MoreIcon, Row, Text } from '@/ui/kit';
import { space } from '@/ui/theme';

import { workProgress } from './lines';
import { useNow } from './useRest';

/** Own header: leave, routine name, "9:41 · 2 of 17 sets", more, Finish. Respects the top safe area. */
export function WorkoutHeader({
  session,
  onLeave,
  onMore,
  onFinish,
}: {
  session: WorkoutSession;
  onLeave: () => void;
  onMore: () => void;
  onFinish: () => void;
}) {
  const insets = useSafeAreaInsets();
  const now = useNow();
  const elapsed = formatRest(Math.max(0, (now - Date.parse(session.startedAt)) / 1000));
  const { done, total } = workProgress(session);
  return (
    <Column backgroundColor="page" paddingTop={insets.top + space.xs}>
      <Row alignItems="center" gap="xs" paddingHorizontal="s" paddingBottom="s">
        <IconButton icon={ChevronDown} label="Leave the workout open and go back" onPress={onLeave} testID="workout-leave" />
        <Column flex={1}>
          <Text variant="strong">{session.title}</Text>
          <Text variant="small" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
            {elapsed} · {done} of {total} sets
          </Text>
        </Column>
        <IconButton icon={MoreIcon} label="Workout options" onPress={onMore} testID="workout-more" />
        <Button title="Finish" onPress={onFinish} testID="workout-finish" />
      </Row>
      <Hairline />
    </Column>
  );
}
