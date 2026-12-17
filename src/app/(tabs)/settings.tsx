import { Linking, Platform, Pressable, Switch, Text, View } from 'react-native';

import { formatDuration } from '@/domain/dates';
import { BANDS, WEIGHTS } from '@/domain/score';
import { backendConfigured } from '@/data/api';
import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';
import { Card, Label, MetricRow, Screen, Segmented } from '@/ui/components';
import { ProfileSettings } from '@/ui/profile';
import { space, type, usePalette } from '@/ui/theme';

const STEP = 15;
const MIN_NEED = 6 * 60;
const MAX_NEED = 10 * 60;

function Stepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const p = usePalette();
  const btn = (label: string, delta: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${delta > 0 ? 'Increase' : 'Decrease'} sleep target`}
      onPress={() => onChange(Math.min(MAX_NEED, Math.max(MIN_NEED, value + delta)))}
      style={({ pressed }) => ({
        width: 40,
        height: 36,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: p.hairline,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text style={[type.bodyStrong, { color: p.ink }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
      {btn('-', -STEP)}
      <Text style={[type.value, { color: p.ink, minWidth: 86, textAlign: 'center' }]}>{formatDuration(value)}</Text>
      {btn('+', STEP)}
    </View>
  );
}

export default function SettingsScreen() {
  const p = usePalette();
  const { settings, updateSettings, sources, extras } = useHealth();
  const { state, updateProfile, setEntitlement, syncError } = useLog();
  const appleConnected = sources.some((s) => s.id === 'apple-health');

  return (
    <Screen>
      <Text style={[type.title, { color: p.ink }]}>Settings</Text>

      <ProfileSettings profile={state.profile} healthWeightKg={extras.latestWeight?.kg ?? null} onChange={updateProfile} />

      <View style={{ gap: space.s }}>
        <Label>Sleep target</Label>
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[type.body, { color: p.ink, flex: 1 }]}>Nightly target</Text>
            <Stepper value={settings.sleepNeedMin} onChange={(v) => updateSettings({ sleepNeedMin: v })} />
          </View>
          <Text style={[type.small, { color: p.muted }]}>
            Sleep is scored against this number, not against your habits. Most adults need 7-9 hours.
          </Text>
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Data sources</Label>
        <Card>
          <MetricRow
            label="Apple Health"
            textValue
            value={settings.useDemoData ? 'Paused' : appleConnected ? 'On' : Platform.OS === 'ios' ? 'Off' : 'iOS only'}
            detail="HRV, resting HR, sleep, steps, workouts, weight, and food logged in other apps. Read only."
          />
          <MetricRow
            label="Google Health"
            textValue
            value="Planned"
            detail="Needed for Fitbit HRV. Google Health already syncs resting HR, sleep, steps and workouts into Apple Health; HRV is not synced."
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: space.s }}>
            <Text style={[type.body, { color: p.ink }]}>Use demo data</Text>
            <Switch value={settings.useDemoData} onValueChange={(v) => updateSettings({ useDemoData: v })} />
          </View>
          {Platform.OS === 'ios' && (
            <Pressable onPress={() => Linking.openURL('x-apple-health://')} accessibilityRole="link">
              <Text style={[type.small, { color: p.muted, textDecorationLine: 'underline', paddingTop: space.s }]}>
                Change permissions in the Health app: Sharing, Apps, Telic.
              </Text>
            </Pressable>
          )}
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Plan</Label>
        <Card>
          <Segmented
            label="Plan preview"
            value={state.entitlement}
            options={[
              { label: 'Free', value: 'free' },
              { label: 'Preview Pro', value: 'pro' },
            ]}
            onChange={setEntitlement}
          />
          <Text style={[type.small, { color: p.muted }]}>
            Purchases are not built yet. This switch only shows what Pro screens look like on this phone.
          </Text>
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>Backup</Label>
        <Card>
          <MetricRow
            label="Telic server"
            textValue
            value={backendConfigured() ? (syncError ? 'Error' : 'On') : 'Off'}
            detail={
              backendConfigured()
                ? syncError ?? (state.lastSyncAt ? `Last backup ${new Date(state.lastSyncAt).toLocaleString('en-US')}` : 'Not backed up yet')
                : 'Everything is saved on this phone. Server backup is not deployed yet.'
            }
            last
          />
        </Card>
      </View>

      <View style={{ gap: space.s }}>
        <Label>How the score works</Label>
        <Card>
          <Text style={[type.body, { color: p.ink }]}>
            Recovery is 0-100, built from three inputs compared against your own last 30 days.
          </Text>
          <MetricRow
            label="HRV, overnight"
            value={`${WEIGHTS.hrv * 100}%`}
            detail="Higher than your baseline is better. Log scale."
          />
          <MetricRow
            label="Resting heart rate"
            value={`${WEIGHTS.restingHr * 100}%`}
            detail="Lower than your baseline is better."
          />
          <MetricRow
            label="Sleep"
            value={`${WEIGHTS.sleep * 100}%`}
            detail="Last night vs your target, plus 7-night sleep debt."
            last
          />
          <Text style={[type.small, { color: p.muted }]}>
            {BANDS.push}+ Push. {BANDS.maintain}-{BANDS.push - 1} Maintain. Under {BANDS.maintain} Recover. A day exactly at your
            baseline with sleep on target scores about 72: Maintain. Push means you are better than your normal. If an input is
            missing, the others are re-weighted and the score is marked partial. HRV and resting HR need 7 days of history.
          </Text>
          <Text style={[type.small, { color: p.muted }]}>
            Not medical advice. Telic is a training tool, not a diagnostic device.
          </Text>
        </Card>
      </View>
    </Screen>
  );
}
