import type { ReactNode } from 'react';
import { Pressable } from 'react-native';

import {
  formatRest,
  LIFT_TYPE_LABEL,
  stepFor,
  withLiftType,
  type ExercisePlan,
  type LiftingSettings,
  type LiftType,
} from '@/domain/lifting';
import { REPS, REST_MAX_SEC, REST_STEP_SEC, SETS, warmupPreview, withRepRange, withSets } from '@/domain/lifting/routineEdit';
import { toKg, type WeightUnit } from '@/domain/log';
import {
  Card,
  ChevronDown,
  ChevronUp,
  Column,
  DeleteIcon,
  Hairline,
  Icon,
  Row,
  Segmented,
  Stepper,
  SupersetIcon,
  SwapIcon,
  Text,
  UnlinkIcon,
  type IconComponent,
} from '@/ui/kit';
import { radius, size, space } from '@/ui/tokens';

import { HANDLE_WIDTH } from '../DragList';

const LIFT_TYPES: readonly { value: LiftType; label: string }[] = [
  { value: 'compound', label: 'Compound' },
  { value: 'two-muscle', label: 'Two-muscle' },
  { value: 'isolation', label: 'Isolation' },
];

export interface ExerciseCardProps {
  plan: ExercisePlan;
  index: number;
  count: number;
  open: boolean;
  settings: LiftingSettings;
  unit: WeightUnit;
  /** Warm-ups this exercise gets when it has no number of its own. */
  defaultWarmups: number;
  /** Heaviest weight last time, for the warm-up preview. */
  lastTopKg: number | null;
  /** Joined to the card above (second half of a superset) or below (first half). */
  joined: 'above' | 'below' | null;
  canLinkNext: boolean;
  onToggle: () => void;
  onChange: (plan: ExercisePlan) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onSwap: () => void;
  onLinkNext: () => void;
  onUnlink: () => void;
}

/** "3 sets · 10 to 16 · 1:30" */
export const summary = (p: ExercisePlan, s: LiftingSettings) =>
  `${p.sets} sets · ${p.repMin} to ${p.repMax} · ${formatRest(p.restSec ?? s.restSec[p.liftType])}`;

export function ExerciseCard(props: ExerciseCardProps) {
  const { plan, index, count, open, settings, unit, defaultWarmups, joined } = props;
  const set = props.onChange;
  const warmups = plan.warmups ?? defaultWarmups;
  const step = stepFor(plan, unit);
  const stepSize = unit === 'lb' ? 2.5 : 1.25;
  const restDefault = settings.restSec[plan.liftType];
  const radii = {
    borderTopLeftRadius: joined === 'above' ? radius.segment : undefined,
    borderTopRightRadius: joined === 'above' ? radius.segment : undefined,
    borderBottomLeftRadius: joined === 'below' ? radius.segment : undefined,
    borderBottomRightRadius: joined === 'below' ? radius.segment : undefined,
  };
  const label = `${plan.name}${plan.superset ? ', superset' : ''}. ${summary(plan, settings)}`;
  const actions = [
    ...(index > 0 ? [{ name: 'moveUp', label: 'Move up' }] : []),
    ...(index < count - 1 ? [{ name: 'moveDown', label: 'Move down' }] : []),
    { name: 'delete', label: 'Delete' },
  ];

  return (
    <Card padding={0} gap={0} {...radii} testID={`routine-exercise-card-${index}`}>
      <Pressable
        testID={`routine-exercise-${index}`}
        onPress={props.onToggle}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={open ? 'Closes the settings' : 'Opens the settings'}
        accessibilityState={{ expanded: open }}
        accessibilityActions={actions}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'moveUp') props.onMoveUp();
          if (e.nativeEvent.actionName === 'moveDown') props.onMoveDown();
          if (e.nativeEvent.actionName === 'delete') props.onRemove();
        }}
        style={{
          minHeight: size.tap + space.s,
          justifyContent: 'center',
          paddingLeft: HANDLE_WIDTH,
          paddingRight: space.m,
          paddingVertical: space.s,
        }}
      >
        <Row alignItems="center" gap="s">
          <Column flex={1} gap={space.xs}>
            <Text variant="strong" textAlign="left">
              {plan.name}
            </Text>
            <Row gap="s" alignItems="center" flexWrap="wrap">
              {plan.superset ? (
                <Row gap="xs" alignItems="center">
                  <Icon icon={SupersetIcon} color="muted" small />
                  <Text variant="small" tone="muted">
                    Superset
                  </Text>
                </Row>
              ) : null}
              {!open ? (
                <Text variant="small" tone="muted">
                  {summary(plan, settings)}
                </Text>
              ) : null}
            </Row>
          </Column>
          <Icon icon={open ? ChevronUp : ChevronDown} color="muted" small />
        </Row>
      </Pressable>

      {open ? (
        <Column gap="m" paddingHorizontal="m" paddingBottom="m" paddingLeft={HANDLE_WIDTH} paddingTop="xs">
          <Hairline />
          <Field label="Sets">
            <Stepper
              label="Sets"
              value={plan.sets}
              min={SETS.min}
              max={SETS.max}
              onChange={(v) => v !== null && set(withSets(plan, v))}
              testID={`routine-sets-${index}`}
            />
          </Field>

          <Field label="Rep range" value={`${plan.repMin} to ${plan.repMax}`}>
            <Row gap="s">
              <Column flex={1}>
                <Stepper
                  label="Lowest reps"
                  value={plan.repMin}
                  min={REPS.min}
                  max={plan.repMax}
                  onChange={(v) => v !== null && set(withRepRange(plan, 'min', v))}
                  testID={`routine-rep-min-${index}`}
                />
              </Column>
              <Column flex={1}>
                <Stepper
                  label="Highest reps"
                  value={plan.repMax}
                  min={plan.repMin}
                  max={REPS.max}
                  onChange={(v) => v !== null && set(withRepRange(plan, 'max', v))}
                  testID={`routine-rep-max-${index}`}
                />
              </Column>
            </Row>
          </Field>

          <Field
            label="Lift type"
            value={LIFT_TYPE_LABEL[plan.liftType]}
            hint="Changing it refills the rep range, rest and weight step."
          >
            <Segmented
              options={LIFT_TYPES}
              value={plan.liftType}
              onChange={(t) => t !== plan.liftType && set(withLiftType(plan, t))}
              testID={`routine-lift-type-${index}`}
            />
          </Field>

          <Field
            label="Add when topped"
            value={`${step} ${unit}`}
            hint={plan.stepKg === null ? 'Using the default for this lift.' : undefined}
            onDefault={plan.stepKg === null ? undefined : () => set({ ...plan, stepKg: null })}
            testID={`routine-step-default-${index}`}
          >
            <Stepper
              label="Weight step"
              value={step}
              step={stepSize}
              min={stepSize}
              max={50}
              format={(v) => `${v} ${unit}`}
              onChange={(v) => v !== null && set({ ...plan, stepKg: toKg(v, unit) })}
              testID={`routine-step-${index}`}
            />
          </Field>

          <Field
            label="Rest"
            value={formatRest(plan.restSec ?? restDefault)}
            hint={plan.restSec === null ? 'Using the rest timer default.' : undefined}
            onDefault={plan.restSec === null ? undefined : () => set({ ...plan, restSec: null })}
            testID={`routine-rest-default-${index}`}
          >
            <Stepper
              label="Rest"
              value={plan.restSec ?? restDefault}
              step={REST_STEP_SEC}
              min={REST_STEP_SEC}
              max={REST_MAX_SEC}
              format={formatRest}
              onChange={(v) => v !== null && set({ ...plan, restSec: v })}
              testID={`routine-rest-${index}`}
            />
          </Field>

          <Field
            label="Warm-up sets"
            hint={plan.warmups === null ? 'Using the default for this position.' : undefined}
            onDefault={plan.warmups === null ? undefined : () => set({ ...plan, warmups: null })}
            testID={`routine-warmups-default-${index}`}
          >
            <Stepper
              label="Warm-up sets"
              value={warmups}
              min={0}
              max={5}
              onChange={(v) => v !== null && set({ ...plan, warmups: v })}
              testID={`routine-warmups-${index}`}
            />
            <Text variant="small" tone="muted" testID={`routine-warmups-preview-${index}`}>
              {warmupPreview(warmups, props.lastTopKg, plan, settings, unit)}
            </Text>
          </Field>

          <Hairline />
          <Row flexWrap="wrap" gap="xs">
            {plan.superset ? (
              <Action icon={UnlinkIcon} label="Unlink" onPress={props.onUnlink} testID={`routine-unlink-${index}`} />
            ) : props.canLinkNext ? (
              <Action
                icon={SupersetIcon}
                label="Superset with next"
                onPress={props.onLinkNext}
                testID={`routine-link-${index}`}
              />
            ) : null}
            <Action icon={SwapIcon} label="Swap" onPress={props.onSwap} testID={`routine-swap-${index}`} />
            {index > 0 ? (
              <Action icon={ChevronUp} label="Move up" onPress={props.onMoveUp} testID={`routine-up-${index}`} />
            ) : null}
            {index < count - 1 ? (
              <Action icon={ChevronDown} label="Move down" onPress={props.onMoveDown} testID={`routine-down-${index}`} />
            ) : null}
            <Action icon={DeleteIcon} label="Remove" onPress={props.onRemove} testID={`routine-remove-${index}`} />
          </Row>
        </Column>
      ) : null}
    </Card>
  );
}

/** A label, its current value, the control, and "Use default" once overridden. */
function Field({
  label,
  value,
  hint,
  onDefault,
  testID,
  children,
}: {
  label: string;
  value?: string;
  hint?: string;
  onDefault?: () => void;
  testID?: string;
  children: ReactNode;
}) {
  return (
    <Column gap="xs">
      <Row alignItems="center" justifyContent="space-between" gap="s">
        <Text variant="label">{label}</Text>
        {onDefault ? (
          <Action label="Use default" onPress={onDefault} testID={testID} />
        ) : value ? (
          <Text tone="muted">{value}</Text>
        ) : null}
      </Row>
      {children}
      {hint ? (
        <Text variant="small" tone="muted">
          {hint}
        </Text>
      ) : null}
    </Column>
  );
}

function Action({ icon, label, onPress, testID }: { icon?: IconComponent; label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        minHeight: size.tap,
        paddingHorizontal: space.s,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        opacity: pressed ? 0.5 : 1,
      })}
    >
      {icon ? <Icon icon={icon} small /> : null}
      <Text variant="strong">{label}</Text>
    </Pressable>
  );
}
