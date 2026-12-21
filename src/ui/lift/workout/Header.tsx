import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatRest } from '@/domain/lifting';
import type { WorkoutSession } from '@/domain/log';
import type { Band } from '@/domain/types';
import { Button, ChevronDown, Column, Hairline, IconButton, MoreIcon, ProgressSegments, Row, Text } from '@/ui/kit';
import { BAND_LABEL, space } from '@/ui/theme';

import { workProgress } from './lines';
import { useNow } from './useRest';

/** Own header: leave, time so far, routine name and sets done, more, Finish, then a segment per set. Respects the top safe area. */
export function WorkoutHeader({
  session,
  band,
  onLeave,
  onMore,
  onFinish,
}: {
  session: WorkoutSession;
  band: Band | null;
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
        <IconButton icon={MoreIcon} label="Workout options" onPress={onMore} testID="workout-more" />
        <Button title="Finish" kind="secondary" onPress={onFinish} testID="workout-finish" />
      </Row>
      {total > 0 ? (
        <Row alignItems="center" gap="s" paddingHorizontal="m" paddingBottom="s">
          <Column flex={1}>
            {/* Without a band no segment is marked, so no colour shows. */}
            <ProgressSegments total={total} done={done} band={band ?? 'maintain'} current={band ? done : -1} />
          </Column>
          {band ? <Text variant="caption">{BAND_LABEL[band]}</Text> : null}
        </Row>
      ) : null}
      <Hairline />
    </Column>
  );
}
