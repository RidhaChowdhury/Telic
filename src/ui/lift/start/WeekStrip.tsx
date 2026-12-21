import type { WeekDay } from '@/domain/lifting';
import { Card, Column, DoneIcon, Icon, Label, Row, Text } from '@/ui/kit';
import { size } from '@/ui/tokens';

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

/**
 * Monday to Sunday as a list, so names never clip at 390 points or at large
 * text. Done days are ticked and today is named, so colour is never the only cue.
 */
export function WeekStrip({ days, today }: { days: readonly WeekDay[]; today: string }) {
  return (
    <Card testID="week-strip">
      <Label>This week</Label>
      {days.map((d, i) => {
        const isToday = d.day === today;
        const word = d.state === 'done' ? 'done' : isToday ? 'today' : '';
        return (
          <Row
            key={d.day}
            paddingVertical="xs"
            alignItems="center"
            gap="s"
            accessible
            aria-label={`${FULL[i]}, ${d.label}${word ? `, ${word}` : ''}`}
          >
            <Text variant="small" tone="muted" minWidth={size.tap}>
              {DAY[i]}
            </Text>
            <Column width={size.iconSmall}>{d.state === 'done' ? <Icon icon={DoneIcon} small /> : null}</Column>
            <Text
              flex={1}
              variant={isToday ? 'strong' : 'body'}
              tone={d.state === 'rest' || d.state === 'ahead' ? 'muted' : 'ink'}
            >
              {d.label}
            </Text>
            {isToday ? <Text variant="small" fontWeight="700">Today</Text> : null}
          </Row>
        );
      })}
      <Text variant="small" tone="muted">
        Miss a day and the order slides.
      </Text>
    </Card>
  );
}
