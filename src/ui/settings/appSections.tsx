import { Linking, Platform, Pressable } from 'react-native';

import { backendConfigured } from '@/data/api';
import { formatDuration } from '@/domain/dates';
import { BANDS, WEIGHTS } from '@/domain/score';
import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';

import { Column, Stepper, Text, ToggleRow } from '../kit';
import { size } from '../tokens';
import { Choice, Setting, StepperSlot } from './rows';

const STEP = 15;
const MIN_NEED = 6 * 60;
const MAX_NEED = 10 * 60;

/** Sleep is scored against this target. */
export function SleepTargetSection() {
  const { settings, updateSettings } = useHealth();
  return (
    <Column>
      <Setting
        label="Nightly target"
        control={
          <StepperSlot>
            <Stepper
              label="Sleep target"
              value={settings.sleepNeedMin}
              step={STEP}
              min={MIN_NEED}
              max={MAX_NEED}
              format={formatDuration}
              onChange={(v) => v !== null && updateSettings({ sleepNeedMin: v })}
            />
          </StepperSlot>
        }
      >
        <Text variant="small" tone="muted">
          Sleep is scored against this number, not against your habits. Most adults need 7-9 hours.
        </Text>
      </Setting>
    </Column>
  );
}

export function ScoreExplainer() {
  const weight = (n: number) => <Text variant="value">{`${n * 100}%`}</Text>;
  return (
    <Column gap="s">
      <Text>Recovery is 0-100, built from three inputs compared against your own last 30 days.</Text>
      <Column>
        <Setting label="HRV, overnight" detail="Higher than your baseline is better. Log scale." control={weight(WEIGHTS.hrv)} />
        <Setting label="Resting heart rate" detail="Lower than your baseline is better." control={weight(WEIGHTS.restingHr)} />
        <Setting label="Sleep" detail="Last night vs your target, plus 7-night sleep debt." control={weight(WEIGHTS.sleep)} />
      </Column>
      <Text variant="small" tone="muted">
        {BANDS.push}+ Push. {BANDS.maintain}-{BANDS.push - 1} Maintain. Under {BANDS.maintain} Recover. A day exactly at your
        baseline with sleep on target scores about 72: Maintain. Push means you are better than your normal. If an input is
        missing, the others are re-weighted and the score is marked partial. HRV and resting HR need 7 days of history.
      </Text>
      <Text variant="small" tone="muted">
        Not medical advice. Telic is a training tool, not a diagnostic device.
      </Text>
    </Column>
  );
}

export function DataSourcesSection() {
  const { settings, updateSettings, sources } = useHealth();
  const appleConnected = sources.some((s) => s.id === 'apple-health');
  return (
    <Column>
      <Setting
        label="Apple Health"
        detail="HRV, resting HR, sleep, steps, workouts, weight, and food logged in other apps. Read only."
        control={
          <Text variant="strong">
            {settings.useDemoData ? 'Paused' : appleConnected ? 'On' : Platform.OS === 'ios' ? 'Off' : 'iOS only'}
          </Text>
        }
      />
      <Setting
        label="Google Health"
        detail="Needed for Fitbit HRV. Google Health already syncs resting HR, sleep, steps and workouts into Apple Health; HRV is not synced."
        control={<Text variant="strong">Planned</Text>}
      />
      <Setting>
        <ToggleRow label="Use demo data" value={settings.useDemoData} onChange={(v) => updateSettings({ useDemoData: v })} />
      </Setting>
      {Platform.OS === 'ios' && (
        <Setting>
          <Pressable onPress={() => Linking.openURL('x-apple-health://')} accessibilityRole="link">
            <Column minHeight={size.tap} justifyContent="center">
              <Text variant="small" tone="muted" textDecorationLine="underline">
                Change permissions in the Health app: Sharing, Apps, Telic.
              </Text>
            </Column>
          </Pressable>
        </Setting>
      )}
    </Column>
  );
}

export function PlanSection() {
  const { state, setEntitlement } = useLog();
  return (
    <Column>
      <Setting label="Plan preview">
        <Choice
          label="Plan preview"
          value={state.entitlement}
          options={[
            { label: 'Free', value: 'free' },
            { label: 'Preview Pro', value: 'pro' },
          ]}
          onChange={setEntitlement}
        />
        <Text variant="small" tone="muted">
          Purchases are not built yet. This switch only shows what Pro screens look like on this phone.
        </Text>
      </Setting>
    </Column>
  );
}

export function BackupSection() {
  const { state, syncError } = useLog();
  return (
    <Column>
      <Setting
        label="Telic server"
        detail={
          backendConfigured()
            ? syncError ?? (state.lastSyncAt ? `Last backup ${new Date(state.lastSyncAt).toLocaleString('en-US')}` : 'Not backed up yet')
            : 'Everything is saved on this phone. Server backup is not deployed yet.'
        }
        control={<Text variant="strong">{backendConfigured() ? (syncError ? 'Error' : 'On') : 'Off'}</Text>}
      />
    </Column>
  );
}
