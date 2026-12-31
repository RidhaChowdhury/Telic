import { Pressable, View } from 'react-native';

import { longDay, monthName, type MonthDay, type MonthKey } from '@/domain/lifting/history';
import type { DayKey } from '@/domain/types';
import { BackIcon, ChevronRight, Column, IconButton, Row, Text } from '@/ui/kit';
import { usePalette } from '@/ui/theme';
import { radius, size, weight } from '@/ui/tokens';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** A day. One with a workout is a filled disc and a button, and says so. */
function Day({ cell, today, open, onOpen }: { cell: MonthDay; today: DayKey; open: boolean; onOpen: () => void }) {
  const p = usePalette();
  const { day, workouts } = cell;
  const isToday = day === today;
  const spoken = `${longDay(day)}${isToday ? ', today' : ''}`;
  const disc = {
    width: size.tap,
    height: size.tap,
    borderRadius: radius.pill,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: isToday || open ? 2 : 0,
    borderColor: p.ink,
  };
  const number = Number(day.slice(-2));
  if (workouts.length === 0) {
    return (
      <View style={disc} testID={`history-day-${day}`} accessible accessibilityLabel={spoken}>
        <Text tone="muted" maxFontSizeMultiplier={1.4}>
          {number}
        </Text>
      </View>
    );
  }
  const many = workouts.length > 1;
  const what = many ? `${workouts.length} workouts. Shows them` : `${workouts[0]!.title}. Opens the workout`;
  return (
    <Pressable
      onPress={onOpen}
      testID={`history-day-${day}`}
      accessibilityRole="button"
      accessibilityState={many ? { expanded: open } : undefined}
      accessibilityLabel={`${spoken}. ${what}`}
      style={({ pressed }) => [disc, { backgroundColor: open ? p.page : p.ink, opacity: pressed ? 0.6 : 1 }]}
    >
      <Text tone={open ? 'ink' : 'onInk'} fontWeight={weight.strong} maxFontSizeMultiplier={1.4}>
        {number}
      </Text>
    </Pressable>
  );
}

/** One month, Monday first, with the days that have a workout filled in. */
export function MonthCalendar({
  month,
  weeks,
  count,
  today,
  openDay,
  onPrevious,
  onNext,
  onDay,
}: {
  month: MonthKey;
  weeks: readonly (readonly (MonthDay | null)[])[];
  /** Workouts in this month. */
  count: number;
  today: DayKey;
  /** The day whose workouts are listed under the month. */
  openDay: DayKey | null;
  /** Null: there is nothing further that way. */
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
  onDay: (day: MonthDay) => void;
}) {
  return (
    <Column gap="s">
      <Row alignItems="center">
        <IconButton
          icon={BackIcon}
          label="Previous month"
          disabled={!onPrevious}
          onPress={() => onPrevious?.()}
          testID="history-previous-month"
        />
        <Column flex={1} alignItems="center" aria-live="polite">
          <Text variant="title" role="heading" textAlign="center" testID="history-month">
            {monthName(month)}
          </Text>
          <Text variant="small" tone="muted" testID="history-count">
            {count === 0 ? 'No workouts' : `${count} ${count === 1 ? 'workout' : 'workouts'}`}
          </Text>
        </Column>
        <IconButton
          icon={ChevronRight}
          label="Next month"
          disabled={!onNext}
          onPress={() => onNext?.()}
          testID="history-next-month"
        />
      </Row>
      <Row aria-hidden>
        {WEEKDAYS.map((d) => (
          <Text key={d} variant="caption" tone="muted" flex={1} textAlign="center" maxFontSizeMultiplier={1.4}>
            {d}
          </Text>
        ))}
      </Row>
      {weeks.map((week, w) => (
        <Row key={w}>
          {week.map((cell, i) => (
            <Column key={cell?.day ?? i} flex={1} alignItems="center">
              {cell ? <Day cell={cell} today={today} open={cell.day === openDay} onOpen={() => onDay(cell)} /> : null}
            </Column>
          ))}
        </Row>
      ))}
    </Column>
  );
}
