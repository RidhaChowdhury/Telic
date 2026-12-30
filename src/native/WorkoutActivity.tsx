import { Button, HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  buttonStyle,
  controlSize,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  padding,
} from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment, type LiveActivityLayout } from 'expo-widgets';

import type { WorkoutActivity } from '@/domain/lifting/activity';

/** The name the widget and the app agree on. Buttons report it as their `source`. */
export const WORKOUT_ACTIVITY_NAME = 'WorkoutActivity';

/**
 * The Lock Screen banner and Dynamic Island. iOS runs this in the widget
 * extension, so the function is turned into a string at build time: it can
 * only use its own arguments and the @expo/ui names, never anything declared
 * outside it. The countdown is a SwiftUI timer between two dates, so iOS keeps
 * it right with the app asleep. The rest end is also the stale date, so at
 * zero `isStale` flips by itself and the layout says "Rest over". The set line
 * reads "Next: set 3 of 4" while resting and "Set 3 of 4" otherwise.
 */
const layout = (props: WorkoutActivity, environment: LiveActivityEnvironment): LiveActivityLayout => {
  'widget';
  const resting = props.restStartedAt !== null && props.restEndsAt !== null;
  const over = resting && environment.isStale === true;
  const counting = resting && !over;
  const done = props.setLabel === 'All sets done';
  const secondary = { type: 'hierarchical', style: 'secondary' } as const;

  const timer = (size: number, width?: number) => (
    <Text
      timerInterval={{ lower: new Date(props.restStartedAt as number), upper: new Date(props.restEndsAt as number) }}
      countsDown
      modifiers={[font({ size, weight: 'semibold' }), monospacedDigit()].concat(
        width ? [frame({ width, alignment: 'trailing' })] : [],
      )}
    />
  );

  const next = resting && !done ? 'Next: ' + props.setLabel.charAt(0).toLowerCase() + props.setLabel.slice(1) : props.setLabel;

  const buttons = (
    <HStack spacing={8}>
      <Button label="−15" target="minus15" modifiers={[buttonStyle('bordered'), controlSize('large')]} />
      <Button label="+15" target="plus15" modifiers={[buttonStyle('bordered'), controlSize('large')]} />
      <Button label="Skip" target="skip" modifiers={[buttonStyle('bordered'), controlSize('large')]} />
    </HStack>
  );

  const details = (
    <HStack spacing={8}>
      <VStack alignment="leading" spacing={2}>
        <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle(secondary)]}>{next}</Text>
        <Text modifiers={[font({ textStyle: 'body', weight: 'semibold' })]}>{props.exercise}</Text>
      </VStack>
      <Spacer />
      {props.target ? (
        <Text modifiers={[font({ textStyle: 'title3', weight: 'semibold' }), monospacedDigit()]}>{props.target}</Text>
      ) : null}
    </HStack>
  );

  const heading = (
    <HStack>
      <Text modifiers={[font({ textStyle: 'footnote' }), foregroundStyle(secondary)]}>{'Telic · ' + props.title}</Text>
      <Spacer />
    </HStack>
  );

  const countdown = resting ? (
    <HStack>
      <Text modifiers={[font({ textStyle: 'headline' })]}>{over ? 'Rest over' : 'Rest'}</Text>
      <Spacer />
      {counting ? timer(34) : null}
    </HStack>
  ) : null;

  const small = (text: string) => (
    <Text modifiers={[font({ size: 14, weight: 'semibold' }), lineLimit(1), minimumScaleFactor(0.6)]}>{text}</Text>
  );

  return {
    banner: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ all: 16 })]}>
        {heading}
        {countdown}
        {details}
        {counting ? buttons : null}
      </VStack>
    ),
    compactLeading: resting ? small(over ? 'Over' : 'Rest') : <Image systemName="dumbbell.fill" size={14} />,
    compactTrailing: counting ? timer(14, 44) : small(props.target || props.setLabel),
    minimal: counting ? timer(11, 36) : <Image systemName="dumbbell.fill" size={12} />,
    expandedLeading: (
      <VStack alignment="leading" modifiers={[padding({ leading: 8 })]}>
        <Text modifiers={[font({ textStyle: 'headline' })]}>{resting ? (over ? 'Rest over' : 'Rest') : 'Telic'}</Text>
      </VStack>
    ),
    expandedTrailing: counting ? <VStack modifiers={[padding({ trailing: 8 })]}>{timer(30)}</VStack> : undefined,
    expandedBottom: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ horizontal: 8 })]}>
        {details}
        {counting ? buttons : null}
      </VStack>
    ),
  };
};

export default createLiveActivity<WorkoutActivity>(WORKOUT_ACTIVITY_NAME, layout);
