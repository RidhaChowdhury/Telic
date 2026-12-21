import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Switch } from 'react-native';

import { fromKg, toKg, type Goal, type Intensity, type TrainingFocus } from '@/domain/log';
import { paceLabel } from '@/domain/onboarding';
import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';
import {
  AddIcon,
  Button,
  Card,
  Column,
  Hairline,
  Icon,
  Label,
  ListRow,
  MinusIcon,
  PageTitle,
  Row,
  Section,
  type IconComponent,
} from '@/ui/kit';
import { Choices, OnboardingPage } from '@/ui/settings/onboarding';
import { size } from '@/ui/tokens';

const GOALS = [
  { value: 'lose', label: 'Lose' },
  { value: 'maintain', label: 'Maintain' },
  { value: 'gain', label: 'Gain' },
] as const satisfies readonly { value: Goal; label: string }[];
const FOCUS = [
  { value: 'lifting', label: 'Lifting' },
  { value: 'hybrid', label: 'Both' },
  { value: 'running', label: 'Running' },
  { value: 'general', label: 'Health' },
] as const satisfies readonly { value: TrainingFocus; label: string }[];
const COACH = [
  { value: 'gentle', label: 'Gentle' },
  { value: 'steady', label: 'Steady' },
  { value: 'push', label: 'Push' },
] as const satisfies readonly { value: Intensity; label: string }[];

function Nudge({ label, icon, onPress }: { label: string; icon: IconComponent; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Column
        width={size.tap}
        height={size.tap}
        borderRadius="m"
        borderWidth={1}
        borderColor="hairline"
        backgroundColor="lift"
        alignItems="center"
        justifyContent="center"
      >
        <Icon icon={icon} />
      </Column>
    </Pressable>
  );
}

/** ON-3: three choices, then you're in. Everything else is learned when it matters. */
export default function GoalStep() {
  const { updateSettings } = useHealth();
  const { state, updateProfile } = useLog();
  const prof = state.profile;
  const unit = prof.weightUnit;
  const [goal, setGoal] = useState<Goal | null>(null);
  const [focus, setFocus] = useState<TrainingFocus>(prof.focus === 'general' ? 'hybrid' : prof.focus);
  const [intensity, setIntensity] = useState<Intensity>(prof.intensity);
  const [guard, setGuard] = useState(prof.noLossTargets);
  const startTarget = prof.weightKg === null ? null : Math.round(fromKg(prof.weightKg, unit));
  const [target, setTarget] = useState<number | null>(startTarget);

  const step = (d: number) => setTarget((t) => (t === null ? t : t + d));

  const start = async () => {
    if (!goal) return;
    updateProfile({
      goal,
      focus,
      intensity,
      noLossTargets: guard,
      targetWeightKg: goal === 'maintain' || target === null ? null : Math.round(toKg(target, unit) * 10) / 10,
    });
    await updateSettings({ onboardedAt: new Date().toISOString() });
    router.replace('/');
  };

  return (
    <OnboardingPage footer={<Button title="Start" disabled={!goal} testID="onboarding-start" onPress={start} />}>
      <PageTitle eyebrow="2 of 2" title="What are you after?" />
      <Choices options={GOALS} value={goal} onChange={setGoal} testID="onboarding-goal" large />
      {goal && goal !== 'maintain' ? (
        <Card paddingVertical="xs" gap={0}>
          <ListRow
            label="Target weight"
            value={target === null ? 'Set later' : `${target} ${unit}`}
            trailing={
              target === null ? undefined : (
                <Row gap="s">
                  <Nudge label="Less target weight" icon={MinusIcon} onPress={() => step(-1)} />
                  <Nudge label="More target weight" icon={AddIcon} onPress={() => step(1)} />
                </Row>
              )
            }
          />
          <ListRow
            label="Pace"
            value={paceLabel({ goal, intensity, weightKg: prof.weightKg, weightUnit: unit, noLossTargets: guard })}
            last
          />
        </Card>
      ) : null}

      <Section>
        <Label>Training focus</Label>
        <Choices options={FOCUS} value={focus} onChange={setFocus} testID="onboarding-focus" />
      </Section>

      <Section>
        <Label>Coach</Label>
        <Choices options={COACH} value={intensity} onChange={setIntensity} testID="onboarding-coach" />
      </Section>

      <Column>
        <Hairline />
        <ListRow
          label="Under 18 or pregnant"
          detail="Optional. Turns off weight-loss targets."
          trailing={
            <Switch value={guard} onValueChange={setGuard} accessibilityLabel="Under 18 or pregnant" testID="onboarding-guard" />
          }
          last
        />
      </Column>
    </OnboardingPage>
  );
}
