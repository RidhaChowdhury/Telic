import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { dayKey } from '@/domain/dates';
import { fromKg, toKg, type Profile, type Sex } from '@/domain/log';
import { missingFields, NO_CHARACTERISTICS, summarizeHealth, type HealthSummary } from '@/domain/onboarding';
import { useHealth } from '@/state/HealthContext';
import { useLog, useLogActions } from '@/state/LogContext';
import { NumberField } from '@/ui/fields';
import { Button, Card, Column, Hairline, HealthIcon, Icon, ListRow, PageTitle, Row, Segmented, Text } from '@/ui/kit';
import { OnboardingPage } from '@/ui/settings/onboarding';
import { usePalette } from '@/ui/theme';
import { size } from '@/ui/tokens';

const hm = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} m`;
/** iOS can fail to answer at all. After this long, offer a way on; the sheet covers it while it is open. */
const NO_ANSWER_MS = 20_000;
const ftIn = (cm: number) => {
  const inches = Math.round(cm / 2.54);
  return `${Math.floor(inches / 12)} ft ${inches % 12} in`;
};

/**
 * ON-2: ask for Apple Health once, then show what it found instead of asking
 * for it (the Dec 16 build asked height, weight and birth year). Only values
 * Health doesn't have get a field, inline.
 */
export default function HealthStep() {
  const p = usePalette();
  const { connectHealth, status, updateSettings } = useHealth();
  const unit = useLog((s) => s.log.profile.weightUnit);
  const { updateProfile } = useLogActions();
  // Pounds means feet and inches too; height is typed in inches, stored in cm.
  const imperial = unit === 'lb';
  const [summary, setSummary] = useState<HealthSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [edits, setEdits] = useState<Partial<Profile>>({});
  const [slow, setSlow] = useState(false);
  /** Went on without Health: the values are typed. */
  const [without, setWithout] = useState(false);

  // Also waits when a read started at launch, before the button was ever tapped.
  const waiting = busy || status === 'loading';
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), NO_ANSWER_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  const connect = async () => {
    setBusy(true);
    const now = new Date();
    const res = await connectHealth();
    const last = res.extras.latestWeight;
    setSummary(
      summarizeHealth({
        today: dayKey(now),
        now,
        days: res.days,
        latestWeightKg: last ? last.kg : null,
        characteristics: res.characteristics,
      }),
    );
    setWithout(false);
    setBusy(false);
  };

  /** Marked connected, so the next launch asks for Health again. */
  const goWithout = () => {
    const now = new Date();
    void updateSettings({ healthConnected: true });
    setSummary(summarizeHealth({ today: dayKey(now), now, days: [], latestWeightKg: null, characteristics: NO_CHARACTERISTICS }));
    setWithout(true);
    setBusy(false);
  };

  const missing = useMemo(() => (summary ? missingFields(summary) : []), [summary]);

  const confirm = () => {
    if (!summary) return;
    updateProfile({
      sex: edits.sex ?? summary.sex,
      birthYear: edits.birthYear ?? summary.birthYear,
      heightCm: edits.heightCm ?? (summary.heightCm === null ? null : Math.round(summary.heightCm)),
      weightKg: edits.weightKg ?? (summary.weightKg === null ? null : Math.round(summary.weightKg * 10) / 10),
    });
    router.push('/onboarding/goal');
  };

  if (!summary) {
    return (
      <OnboardingPage
        footer={
          waiting ? (
            <>
              <Row gap="s" minHeight={size.button} alignItems="center" justifyContent="center" testID="onboarding-health-waiting">
                <ActivityIndicator color={p.muted} />
                <Text tone="muted">Waiting for Apple Health</Text>
              </Row>
              {slow ? (
                <>
                  <Text variant="small" tone="muted" textAlign="center">
                    Apple Health isn’t answering. Telic asks again the next time you open it.
                  </Text>
                  <Button title="Continue without it" kind="secondary" testID="onboarding-health-without" onPress={goWithout} />
                </>
              ) : null}
            </>
          ) : (
            <Button title="Connect Apple Health" testID="onboarding-connect-health" onPress={connect} />
          )
        }
      >
        <PageTitle eyebrow="1 of 2" title="Apple Health" />
        <Card>
          <Icon icon={HealthIcon} />
          <Text variant="call">Read instead of ask</Text>
          <Text>
            Telic reads your weight, height, age, sleep, resting heart rate and workouts from Apple Health, so you don’t type
            them. Fitbit, Strava and MacroFactor data comes through Health too.
          </Text>
          <Text variant="small" tone="muted">
            When Apple asks how much to share, pick All Recorded Data so your baselines start from your full history.
          </Text>
        </Card>
      </OnboardingPage>
    );
  }

  const row = (label: string, value: string | null, field?: 'weightKg' | 'heightCm' | 'birthYear') => {
    if (value !== null || !field) return <ListRow key={label} label={label} value={value ?? 'Not found'} />;
    // Missing from Health: ask for this one value only.
    const fieldValue =
      field === 'weightKg'
        ? edits.weightKg
          ? Math.round(fromKg(edits.weightKg, unit))
          : null
        : field === 'heightCm'
          ? edits.heightCm
            ? imperial
              ? Math.round(edits.heightCm / 2.54)
              : edits.heightCm
            : null
          : (edits.birthYear ?? null);
    return (
      <ListRow
        key={label}
        label={label}
        detail={without ? undefined : 'Not in Apple Health'}
        trailing={
          <NumberField
            value={fieldValue}
            placeholder={field === 'weightKg' ? unit : field === 'heightCm' ? (imperial ? 'in' : 'cm') : 'year'}
            accessibilityLabel={label}
            onCommit={(v) =>
              setEdits((e) => ({
                ...e,
                [field]:
                  v === null
                    ? null
                    : field === 'weightKg'
                      ? toKg(v, unit)
                      : field === 'heightCm' && imperial
                        ? Math.round(v * 2.54)
                        : v,
              }))
            }
          />
        }
      />
    );
  };

  const weight = summary.weightKg === null ? null : `${fromKg(summary.weightKg, unit).toFixed(1)} ${unit}`;
  const height = summary.heightCm === null ? null : ftIn(summary.heightCm);
  const age = summary.age === null ? null : String(summary.age);
  const needsSex = missing.includes('sex');

  return (
    <OnboardingPage
      footer={<Button title={without ? 'Continue' : 'Looks right'} testID="onboarding-health-confirm" onPress={confirm} />}
    >
      <Column gap="xs">
        <PageTitle eyebrow="1 of 2" title={without ? 'About you' : 'From Apple Health'} />
        <Text tone="muted">
          {without ? 'These set your targets. You can change them later under You.' : 'We read these instead of asking.'}
        </Text>
      </Column>
      <Column testID="onboarding-health-summary">
        <Hairline />
        {row('Weight', weight, 'weightKg')}
        {row('Height', height, 'heightCm')}
        {row('Born', age === null ? null : `${summary.birthYear} · age ${age}`, 'birthYear')}
        {without ? null : (
          <>
            {row('Sleep, last 30 nights', summary.avgSleepMin === null ? null : `${hm(summary.avgSleepMin)} avg`)}
            {row('Resting heart rate', summary.restingHr === null ? null : `${summary.restingHr} bpm`)}
            <ListRow label="Workouts, 30 days" value={String(summary.workouts30)} />
            <ListRow label="HRV" value={summary.hasHrv ? 'Found' : 'Not found'} last />
          </>
        )}
      </Column>
      {needsSex ? (
        <Column gap="s">
          <Text variant="small" tone="muted">
            {without ? 'Sex sets your calorie estimate.' : 'Sex isn’t in Apple Health. It sets your calorie estimate.'}
          </Text>
          <Segmented<Sex>
            options={[
              { value: 'male', label: 'Male' },
              { value: 'female', label: 'Female' },
            ]}
            value={edits.sex ?? null}
            onChange={(sex) => setEdits((e) => ({ ...e, sex }))}
          />
        </Column>
      ) : null}
      {!summary.hasHrv && !without ? (
        <Card>
          <Text variant="small">
            No HRV in Apple Health, which is normal for Fitbit. Recovery uses resting heart rate, sleep and how you feel. To add
            Fitbit HRV, connect Google Health later under You, Account.
          </Text>
        </Card>
      ) : null}
    </OnboardingPage>
  );
}
