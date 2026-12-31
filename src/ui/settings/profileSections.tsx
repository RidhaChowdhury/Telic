import { useState } from 'react';

import { fromKg, toKg, type Profile } from '@/domain/log';
import { MAX_PER_DAY } from '@/domain/notifications';
import { foodTarget } from '@/domain/nutrition';

import { NumberField } from '../fields';
import { Card, Column, Field, Text } from '../kit';
import { Choice, Setting } from './rows';

const CM_PER_IN = 2.54;

function WorkoutTime({ value, onCommit }: { value: string | null; onCommit: (v: string | null) => void }) {
  const [text, setText] = useState(value ?? '');
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value ?? '');
  }
  const valid = (t: string) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t);
  return (
    <Column gap="xs">
      <Field
        label="Usual workout time"
        value={text}
        onChangeText={(t) => {
          setText(t);
          if (t.trim() === '') onCommit(null);
          else if (valid(t.trim())) onCommit(t.trim().padStart(5, '0'));
        }}
        placeholder="e.g. 17:30, or leave empty"
      />
      <Text variant="small" tone="muted">
        24-hour time. Leave empty and Telic learns it from your last few workouts.
      </Text>
    </Column>
  );
}

type SectionProps = {
  profile: Profile;
  onChange: (patch: Partial<Profile>) => void;
};

/** Units and body facts. Apple Health values win and are read-only. */
export function AboutYouSection({ profile, onChange, healthWeightKg }: SectionProps & { healthWeightKg: number | null }) {
  const u = profile.weightUnit;
  const imperial = u === 'lb';
  const wt = (kg: number | null) => (kg === null ? null : Math.round(fromKg(kg, u) * 10) / 10);
  return (
    <Column>
      <Setting label="Units">
        <Choice
          label="Units"
          value={u}
          options={[
            { label: 'lb, in, mi', value: 'lb' },
            { label: 'kg, cm, km', value: 'kg' },
          ]}
          onChange={(weightUnit) => onChange({ weightUnit })}
        />
      </Setting>
      <Setting label="Sex" detail="Sets the calorie floor and resting energy estimate.">
        <Choice
          value={profile.sex}
          options={[
            { label: 'Male', value: 'male' },
            { label: 'Female', value: 'female' },
          ]}
          onChange={(sex) => onChange({ sex })}
        />
      </Setting>
      <Setting
        label="Birth year"
        control={
          <NumberField
            value={profile.birthYear}
            width={80}
            onCommit={(birthYear) => onChange({ birthYear })}
            accessibilityLabel="Birth year"
          />
        }
      />
      <Setting
        label="Height"
        control={
          <NumberField
            value={profile.heightCm === null ? null : imperial ? profile.heightCm / CM_PER_IN : profile.heightCm}
            suffix={imperial ? 'in' : 'cm'}
            onCommit={(v) => onChange({ heightCm: v === null ? null : imperial ? v * CM_PER_IN : v })}
            accessibilityLabel="Height"
          />
        }
      />
      <Setting
        label="Weight"
        detail={healthWeightKg ? 'From Apple Health' : undefined}
        control={
          healthWeightKg ? (
            <Text variant="strong">
              {wt(healthWeightKg)} {u}
            </Text>
          ) : (
            <NumberField
              value={wt(profile.weightKg)}
              decimals={1}
              suffix={u}
              onCommit={(v) => onChange({ weightKg: v === null ? null : toKg(v, u) })}
              accessibilityLabel="Weight"
            />
          )
        }
      />
    </Column>
  );
}

/** Goal, target weight and how fast the plan moves, with the resulting food target. */
export function GoalSection({ profile, onChange, healthWeightKg }: SectionProps & { healthWeightKg: number | null }) {
  const u = profile.weightUnit;
  const target = foodTarget(healthWeightKg ? { ...profile, weightKg: healthWeightKg } : profile, 0, new Date());
  const wt = (kg: number | null) => (kg === null ? null : Math.round(fromKg(kg, u) * 10) / 10);
  return (
    <Column gap="s">
      <Column>
        <Setting>
          <Choice
            label="Goal"
            value={profile.goal}
            options={[
              { label: 'Lose fat', value: 'lose' },
              { label: 'Maintain', value: 'maintain' },
              { label: 'Gain', value: 'gain' },
            ]}
            onChange={(goal) => onChange({ goal })}
          />
        </Setting>
        {profile.goal !== 'maintain' && (
          <Setting
            label="Target weight"
            control={
              <NumberField
                value={wt(profile.targetWeightKg)}
                decimals={1}
                suffix={u}
                onCommit={(v) => onChange({ targetWeightKg: v === null ? null : toKg(v, u) })}
                accessibilityLabel="Target weight"
              />
            }
          />
        )}
        <Setting label="Coach intensity">
          <Choice
            label="Coach intensity"
            value={profile.intensity}
            options={[
              { label: 'Gentle', value: 'gentle' },
              { label: 'Steady', value: 'steady' },
              { label: 'Push', value: 'push' },
            ]}
            onChange={(intensity) => onChange({ intensity })}
          />
          <Text variant="small" tone="muted">
            How fast the plan moves. Weight loss is capped at 1% of body weight a week at any setting, and calories never go below
            the floor.
          </Text>
        </Setting>
      </Column>
      {target && (
        <Card>
          <Text variant="strong">
            Rest-day target right now: {target.kcal.toLocaleString('en-US')} kcal, {target.proteinG} g protein.
          </Text>
        </Card>
      )}
    </Column>
  );
}

export function WaterSection({ profile, onChange }: SectionProps) {
  return (
    <Column>
      <Setting
        label="Daily water target"
        control={
          <NumberField
            value={profile.waterTargetMl / 1000}
            decimals={1}
            suffix="L"
            onCommit={(v) => v && onChange({ waterTargetMl: Math.round(v * 1000) })}
            accessibilityLabel="Water target"
          />
        }
      />
    </Column>
  );
}

export function TrainingSection({ profile, onChange }: SectionProps) {
  return (
    <Column>
      <Setting label="Training focus">
        <Choice
          label="Training focus"
          value={profile.focus}
          options={[
            { label: 'Lifting', value: 'lifting' },
            { label: 'Running', value: 'running' },
            { label: 'Both', value: 'hybrid' },
            { label: 'General', value: 'general' },
          ]}
          onChange={(focus) => onChange({ focus })}
        />
      </Setting>
      <Setting label="Day-to-day activity">
        <Choice
          label="Activity level"
          value={profile.activity}
          options={[
            { label: 'Mostly sitting', value: 'low' },
            { label: 'On my feet some', value: 'moderate' },
            { label: 'Active job', value: 'high' },
          ]}
          onChange={(activity) => onChange({ activity })}
        />
      </Setting>
      <Setting label="Usual workout time">
        <WorkoutTime value={profile.workoutTime} onCommit={(workoutTime) => onChange({ workoutTime })} />
      </Setting>
    </Column>
  );
}

export function NotificationsSection({ profile, onChange }: SectionProps) {
  return (
    <Column>
      <Setting label="Notifications per day">
        <Choice
          label="Notifications per day"
          value={profile.notificationsPerDay}
          options={Array.from({ length: MAX_PER_DAY + 1 }, (_, n) => ({ label: n === 0 ? 'Off' : `${n} a day`, value: n }))}
          onChange={(notificationsPerDay) => onChange({ notificationsPerDay })}
        />
        <Text variant="small" tone="muted">
          Morning call first, then a workout nudge, then a wind-down. Never more than three. Not switched on in this build yet.
        </Text>
      </Setting>
    </Column>
  );
}
