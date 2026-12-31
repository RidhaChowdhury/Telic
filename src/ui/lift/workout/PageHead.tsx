import { Pressable, useWindowDimensions } from 'react-native';

import { formatRest } from '@/domain/lifting';
import type { LiftExercise } from '@/domain/log';
import {
  Column,
  HistoryIcon,
  Icon,
  LiftIcon,
  MoreIcon,
  NoteIcon,
  Row,
  SupersetIcon,
  TakenIcon,
  Text,
  type IconComponent,
} from '@/ui/kit';
import { radius, size, space, usePalette } from '@/ui/theme';

import { repRangeText } from './lines';

export type HeadAction = 'taken' | 'note' | 'history' | 'more' | 'how' | 'name';

/**
 * The top of a lift's page: what it is, what it asks for, and what you can do
 * about it. Plain on purpose: a short name with chips is being designed.
 */
export function PageHead({
  index,
  exercise,
  restSec,
  partners,
  note,
  onAction,
}: {
  index: number;
  exercise: LiftExercise;
  /** Rest after a set, null when the lift has no plan. */
  restSec: number | null;
  /** The other lifts of its superset. */
  partners: readonly string[];
  note: { readonly text: string; readonly today: boolean } | null;
  onAction: (action: HeadAction) => void;
}) {
  const p = usePalette();
  const large = useWindowDimensions().fontScale > 1.3;
  const plan = exercise.plan;
  const facts = [
    plan ? repRangeText(plan.repMin, plan.repMax) : null,
    restSec ? `rest ${formatRest(restSec)}${partners.length === 1 ? ' after both' : partners.length ? ' after all' : ''}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const chip = (action: HeadAction, icon: IconComponent, title: string, label: string, testID: string) => (
    <Pressable
      key={action}
      onPress={() => onAction(action)}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flexGrow: 1,
        minHeight: size.tap,
        minWidth: size.tap,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.s,
        paddingHorizontal: space.xs,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon icon={icon} small />
      <Text variant="label">{title}</Text>
    </Pressable>
  );
  return (
    <Column>
      <Row alignItems="flex-start" gap="m">
        {/* Only the name opens the history. What is around it is read by itself, and the note above all: it is there to be heard. */}
        <Column flex={1} gap="hair">
          {partners.length ? (
            <Row alignItems="center" gap="xs">
              <Icon icon={SupersetIcon} color="muted" small />
              <Text variant="label" tone="muted" flexShrink={1}>
                {`Superset with ${partners.join(' and ')}`}
              </Text>
            </Row>
          ) : null}
          <Pressable
            onPress={() => onAction('name')}
            testID={`exercise-name-${index}`}
            accessibilityRole="button"
            accessibilityLabel={`${exercise.name}. Open its history`}
            style={({ pressed }) => ({ minHeight: size.tap, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
          >
            <Text variant="liftName" textAlign="left">
              {exercise.name}
            </Text>
          </Pressable>
          {facts ? <Text variant="meta">{facts}</Text> : null}
          {note ? (
            <Text variant="meta" textAlign="left" testID="lift-note-text">
              {`${note.today ? 'Note' : 'Last note'}: ${note.text}`}
            </Text>
          ) : null}
        </Column>
        <Pressable
          onPress={() => onAction('how')}
          testID="lift-how"
          accessibilityRole="button"
          accessibilityLabel={`How to do ${exercise.name}`}
          style={({ pressed }) => ({
            minWidth: size.howTo,
            minHeight: large ? size.tap : size.howTo,
            paddingHorizontal: space.s,
            borderRadius: radius.l,
            backgroundColor: p.tone,
            alignItems: 'center',
            justifyContent: 'center',
            gap: space.xs,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon icon={LiftIcon} color="muted" />
          <Text variant="liftTab" tone="muted">
            How to
          </Text>
        </Pressable>
      </Row>
      <Row flexWrap="wrap" marginHorizontal={-space.s}>
        {chip('taken', TakenIcon, 'Taken?', `${exercise.name} is taken. See what to do instead`, 'lift-taken')}
        {chip('note', NoteIcon, 'Note', `Note for ${exercise.name}`, 'lift-note')}
        {chip('history', HistoryIcon, 'History', `Last times you did ${exercise.name}`, 'lift-history')}
        {chip('more', MoreIcon, 'More', `${exercise.name} menu`, `exercise-menu-${index}`)}
      </Row>
    </Column>
  );
}
