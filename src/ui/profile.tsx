import { useState } from 'react';
import { Text, View } from 'react-native';

import { fromKg, toKg, type Profile } from '@/domain/log';
import { MAX_PER_DAY } from '@/domain/notifications';
import { foodTarget } from '@/domain/nutrition';

import { Card, Divider, Label, Segmented } from './components';
import { FieldRow, NumberField, TextField } from './fields';
import { space, type, usePalette } from './theme';

const CM_PER_IN = 2.54;

function WorkoutTime({ value, onCommit }: { value: string | null; onCommit: (v: string | null) => void }) {
  const p = usePalette();
  const [text, setText] = useState(value ?? '');
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value ?? '');
  }
  const valid = (t: string) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t);
  return (
    <View style={{ gap: space.xs }}>
      <TextField
        value={text}
        onChangeText={(t) => {
          setText(t);
          if (t.trim() === '') onCommit(null);
          else if (valid(t.trim())) onCommit(t.trim().padStart(5, '0'));
        }}
        placeholder="e.g. 17:30, or leave empty"
      />
      <Text style={[type.small, { color: p.muted }]}>
        24-hour time. Leave empty and Telic learns it from your last few workouts.
      </Text>
    </View>
  );
}

/** Everything the coach needs to know about you, in one card per topic. */
export function ProfileSettings({
  profile,
  healthWeightKg,
  onChange,
}: {
  profile: Profile;
  /** From Apple Health; when set it wins and the field is read-only. */
  healthWeightKg: number | null;
  onChange: (patch: Partial<Profile>) => void;
}) {
  const p = usePalette();
  const u = profile.weightUnit;
  const imperial = u === 'lb';
  const target = foodTarget(healthWeightKg ? { ...profile, weightKg: healthWeightKg } : profile, 0);
  const wt = (kg: number | null) => (kg === null ? null : Math.round(fromKg(kg, u) * 10) / 10);

  return (
    <>
      <View style={{ gap: space.s }}>
        <Label>About you</Label>
        <Card>
          <Segmented
            label="Units"
            value={u}
            options={[
              { label: 'lb, in, mi', value: 'lb' },
              { label: 'kg, cm, km', value: 'kg' },
            ]}
            onChange={(weightUnit) => onChange({ weightUnit })}
          />
          <Divider />
          <FieldRow label="Sex" detail="Sets the calorie floor and resting energy estimate.">
            <Segmented
              value={profile.sex}
              options={[
                { label: 'Male', value: 'male' },
                { label: 'Female', value: 'female' },
              ]}
              onChange={(sex) => onChange({ sex })}
            />
          </FieldRow>
          <FieldRow label="Birth year">
            <NumberField value={profile.birthYear} width={80} onCommit={(birthYear) => onChange({ birthYear })} accessibilityLabel="Birth year" />
          </FieldRow>
          <FieldRow label="Height">
            <NumberField
              value={profile.heightCm === null ? null : imperial ? profile.heightCm / CM_PER_IN : profile.heightCm}
              suffix={imperial ? 'in' : 'cm'}
              onCommit={(v) => onChange({ heightCm: v === null ? null : imperial ? v * CM_PER_IN : v })}
              accessibilityLabel="Height"
            />
          </FieldRow>
          <FieldRow label="Weight" detail={healthWeightKg ? 'From Apple Health' : undefined}>
            {healthWeightKg ? (
              <Text style={[type.bodyStrong, { color: p.ink }]}>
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
            )}
          </FieldRow>
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Goal</Label>
        <Card>
          <Segmented
            label="Goal"
            value={profile.goal}
            options={[
              { label: 'Lose fat', value: 'lose' },
              { label: 'Maintain', value: 'maintain' },
              { label: 'Gain', value: 'gain' },
            ]}
            onChange={(goal) => onChange({ goal })}
          />
          {profile.goal !== 'maintain' && (
            <FieldRow label="Target weight">
              <NumberField
                value={wt(profile.targetWeightKg)}
                decimals={1}
                suffix={u}
                onCommit={(v) => onChange({ targetWeightKg: v === null ? null : toKg(v, u) })}
                accessibilityLabel="Target weight"
              />
            </FieldRow>
          )}
          <Divider />
          <Text style={[type.body, { color: p.ink }]}>Coach intensity</Text>
          <Segmented
            label="Coach intensity"
            value={profile.intensity}
            options={[
              { label: 'Gentle', value: 'gentle' },
              { label: 'Steady', value: 'steady' },
              { label: 'Push', value: 'push' },
            ]}
            onChange={(intensity) => onChange({ intensity })}
          />
          <Text style={[type.small, { color: p.muted }]}>
            How fast the plan moves. Weight loss is capped at 1% of body weight a week at any setting, and calories never go below
            the floor.
          </Text>
          {target && (
            <Text style={[type.small, { color: p.ink }]}>
              Rest-day target right now: {target.kcal.toLocaleString('en-US')} kcal, {target.proteinG} g protein.
            </Text>
          )}
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Training</Label>
        <Card>
          <Segmented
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
          <Text style={[type.body, { color: p.ink, paddingTop: space.xs }]}>Day-to-day activity</Text>
          <Segmented
            label="Activity level"
            value={profile.activity}
            options={[
              { label: 'Mostly sitting', value: 'low' },
              { label: 'On my feet some', value: 'moderate' },
              { label: 'Active job', value: 'high' },
            ]}
            onChange={(activity) => onChange({ activity })}
          />
          <Text style={[type.body, { color: p.ink, paddingTop: space.xs }]}>Usual workout time</Text>
          <WorkoutTime value={profile.workoutTime} onCommit={(workoutTime) => onChange({ workoutTime })} />
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Coach notifications</Label>
        <Card>
          <Segmented
            label="Notifications per day"
            value={profile.notificationsPerDay}
            options={Array.from({ length: MAX_PER_DAY + 1 }, (_, n) => ({ label: n === 0 ? 'Off' : `${n} a day`, value: n }))}
            onChange={(notificationsPerDay) => onChange({ notificationsPerDay })}
          />
          <Text style={[type.small, { color: p.muted }]}>
            Morning call first, then a workout nudge, then a wind-down. Never more than three. Not switched on in this build yet.
          </Text>
          <FieldRow label="Daily water target">
            <NumberField
              value={profile.waterTargetMl / 1000}
              decimals={1}
              suffix="L"
              onCommit={(v) => v && onChange({ waterTargetMl: Math.round(v * 1000) })}
              accessibilityLabel="Water target"
            />
          </FieldRow>
        </Card>
      </View>
    </>
  );
}
