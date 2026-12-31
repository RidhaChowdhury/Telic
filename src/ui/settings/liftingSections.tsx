import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { DEFAULT_LIFTING, formatRest, type LiftingSettings, type LiftType } from '@/domain/lifting';
import { PICTURE_CREDIT } from '@/state/exercises';
import { useLog, useLogActions } from '@/state/LogContext';
import { activeProgram } from '@/state/training';

import { Button, Card, Column, Hairline, Label, ListRow, Section, Stepper, Text, ToggleRow } from '../kit';
import { EffortScalePick } from './EffortScalePick';
import { Setting, StepperSlot } from './rows';

const REST_STEP = 15;
const REST_MAX = 10 * 60;

const REST_ROWS: readonly { type: LiftType; label: string }[] = [
  { type: 'compound', label: 'Big compounds' },
  { type: 'two-muscle', label: 'Two-muscle lifts' },
  { type: 'isolation', label: 'Isolations' },
];

/** The plates to offer: the usual set for the unit, plus any the person already has. */
const plateOptions = (have: readonly number[], unit: 'lb' | 'kg') =>
  [...new Set([...DEFAULT_LIFTING.plates[unit], ...have])].sort((a, b) => b - a);

/** WK-8. */
export function LiftingSection() {
  const { updateLifting } = useLogActions();
  const settings = useLog((s) => s.log.lifting);
  const unit = useLog((s) => s.log.profile.weightUnit);
  const program = useLog((s) => activeProgram(s.log));
  const [confirmReset, setConfirmReset] = useState(false);
  const plates = settings.plates[unit];
  const set = (patch: Partial<LiftingSettings>) => updateLifting(patch);

  const togglePlate = (plate: number, on: boolean) => {
    const next = on ? [...plates, plate] : plates.filter((p) => p !== plate);
    if (next.length === 0) return;
    set({ plates: { ...settings.plates, [unit]: next.sort((a, b) => b - a) } });
  };

  const reset = () => {
    // The active program and the starter flag are not settings to reset.
    const d = DEFAULT_LIFTING;
    set({
      askEffort: d.askEffort,
      effortScale: 'rpe',
      restSec: d.restSec,
      warmupRestSec: d.warmupRestSec,
      sound: d.sound,
      lockScreen: d.lockScreen,
      focusAlerts: d.focusAlerts,
      bar: d.bar,
      plates: d.plates,
    });
    setConfirmReset(false);
  };

  return (
    <>
      <Column>
        <Hairline />
        <View testID="lifting-programs">
          <ListRow
            label="Programs"
            value={program?.name}
            chevron={!!program}
            last
            onPress={program ? () => router.push(`/lift/program/${program.id}`) : undefined}
          />
        </View>
        <Setting>
          <ToggleRow
            label="Ask effort after a set"
            value={settings.askEffort}
            onChange={(askEffort) => set({ askEffort })}
            testID="lifting-effort"
          />
          <EffortScalePick value={settings.effortScale ?? 'rpe'} onChange={(effortScale) => set({ effortScale })} />
        </Setting>
      </Column>

      <Section>
        <Label>Rest timer</Label>
        <Column>
          {REST_ROWS.map((r) => (
            <RestRow
              key={r.type}
              label={r.label}
              id={r.type}
              value={settings.restSec[r.type]}
              onChange={(sec) => set({ restSec: { ...settings.restSec, [r.type]: sec } })}
            />
          ))}
          <RestRow
            label="Warm-ups"
            id="warmup"
            value={settings.warmupRestSec}
            onChange={(warmupRestSec) => set({ warmupRestSec })}
          />
        </Column>
      </Section>

      <Column>
        <Setting>
          <ToggleRow
            label="Sound"
            detail="Plays a tone when a rest ends."
            value={settings.sound}
            onChange={(sound) => set({ sound })}
            testID="lifting-sound"
          />
        </Setting>
        <Setting>
          <ToggleRow
            label="Lock Screen countdown"
            detail="Shows the rest on your Lock Screen and Dynamic Island."
            value={settings.lockScreen}
            onChange={(lockScreen) => set({ lockScreen })}
            testID="lifting-lock-screen"
          />
        </Setting>
        <Setting>
          <ToggleRow
            label="Alert through Focus"
            detail="Lets the end of a rest break through Do Not Disturb."
            value={settings.focusAlerts}
            onChange={(focusAlerts) => set({ focusAlerts })}
            testID="lifting-focus"
          />
        </Setting>
      </Column>

      <Section>
        <Label>Equipment</Label>
        <Column>
          <Setting
            label={`Bar (${unit})`}
            control={
              <StepperSlot>
                <Stepper
                  label="Bar weight"
                  value={settings.bar[unit]}
                  step={unit === 'lb' ? 5 : 2.5}
                  min={unit === 'lb' ? 5 : 2.5}
                  max={unit === 'lb' ? 100 : 50}
                  onChange={(v) => v !== null && set({ bar: { ...settings.bar, [unit]: v } })}
                  testID="lifting-bar"
                />
              </StepperSlot>
            }
          />
          <Setting>
            <Text variant="small" tone="muted">
              {`Plates you have (${unit}). One must stay on.`}
            </Text>
          </Setting>
          {plateOptions(plates, unit).map((plate) => (
            <Setting key={plate}>
              <ToggleRow
                label={`${plate} ${unit}`}
                value={plates.includes(plate)}
                onChange={(on) => togglePlate(plate, on)}
                testID={`lifting-plate-${plate}`}
              />
            </Setting>
          ))}
        </Column>
      </Section>

      {confirmReset ? (
        <Card>
          <Text>Put every lifting setting back to its default? Your routines and programs stay as they are.</Text>
          <Button title="Reset" onPress={reset} testID="lifting-reset-confirm" />
          <Button title="Cancel" kind="quiet" onPress={() => setConfirmReset(false)} testID="lifting-reset-cancel" />
        </Card>
      ) : (
        <Button title="Reset to defaults" kind="secondary" onPress={() => setConfirmReset(true)} testID="lifting-reset" />
      )}
    </>
  );
}

function RestRow({ label, id, value, onChange }: { label: string; id: string; value: number; onChange: (sec: number) => void }) {
  return (
    <Setting
      label={label}
      control={
        <StepperSlot>
          <Stepper
            label={`${label} rest`}
            value={value}
            step={REST_STEP}
            min={REST_STEP}
            max={REST_MAX}
            format={formatRest}
            onChange={(v) => v !== null && onChange(v)}
            testID={`lifting-rest-${id}`}
          />
        </StepperSlot>
      }
    />
  );
}

/** Credits, including the picture credit the RepDB licence asks for. */
export function AboutSection() {
  const version = Constants.expoConfig?.version;
  return (
    <Column>
      <Hairline />
      <ListRow label="Telic" value={version ? `Version ${version}` : undefined} />
      <View testID="about-credit">
        <ListRow label={PICTURE_CREDIT.text} chevron last onPress={() => void Linking.openURL(PICTURE_CREDIT.url)} />
      </View>
    </Column>
  );
}
