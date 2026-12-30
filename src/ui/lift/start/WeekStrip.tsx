import type { WeekDay } from '@/domain/lifting';
import { Column, DoneIcon, Icon, Label, Row, Text } from '@/ui/kit';
import { size, weight } from '@/ui/tokens';

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

/**
 * Monday to Sunday as seven columns of plain text. Done days are ticked and
 * today is named and underlined, so colour is never the only cue. Long names
 * take two lines and shrink a little; VoiceOver reads them in full.
 */
export function WeekStrip({ days, today }: { days: readonly WeekDay[]; today: string }) {
  return (
    <Column gap="s" testID="week-strip">
      <Label>This week</Label>
      <Row alignItems="stretch" gap="xs">
        {days.map((d, i) => {
          const isToday = d.day === today;
          const word = d.state === 'done' ? 'done' : isToday ? 'today' : '';
          const tone = !isToday && (d.state === 'rest' || d.state === 'ahead') ? 'muted' : 'ink';
          return (
            <Column
              key={d.day}
              flex={1}
              flexBasis={0}
              alignItems="center"
              gap="xs"
              paddingBottom="xs"
              borderBottomWidth={size.rule}
              borderBottomColor={isToday ? 'ink' : 'page'}
              accessible
              aria-label={`${FULL[i]}, ${d.label}${word ? `, ${word}` : ''}`}
            >
              <Text variant="caption" tone={isToday ? 'ink' : 'muted'} fontWeight={isToday ? weight.bold : weight.medium}>
                {DAY[i]}
              </Text>
              <Text
                variant="caption"
                tone={tone}
                fontWeight={isToday ? weight.bold : weight.medium}
                textAlign="center"
                numberOfLines={d.label.includes(' ') ? 2 : 1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {d.label}
              </Text>
              {d.state === 'done' ? <Icon icon={DoneIcon} small /> : null}
              {isToday ? (
                <Text variant="caption" fontWeight={weight.bold}>
                  Today
                </Text>
              ) : null}
            </Column>
          );
        })}
      </Row>
      <Text variant="small" tone="muted">
        Miss a day and the order slides.
      </Text>
    </Column>
  );
}
