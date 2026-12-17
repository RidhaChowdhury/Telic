import type { ReactNode } from 'react';

import type { Profile } from '@/domain/log';
import { useHealth } from '@/state/HealthContext';
import { useLog } from '@/state/LogContext';

import {
  BackupIcon,
  FoodIcon,
  LiftIcon,
  NotificationsIcon,
  ProfileIcon,
  RecoveryIcon,
  Section,
  Label,
  type IconComponent,
} from '../kit';
import { BackupSection, DataSourcesSection, PlanSection, ScoreExplainer, SleepTargetSection } from './appSections';
import { AboutYouSection, GoalSection, NotificationsSection, TrainingSection, WaterSection } from './profileSections';

export type AreaId = 'profile' | 'food' | 'training' | 'recovery' | 'notifications' | 'account';

export interface Area {
  id: AreaId;
  title: string;
  icon: IconComponent;
  /** What lives here, shown under the row on the You screen. */
  detail: string;
}

/** Settings grouped by area. One place per setting; water lives with food, not notifications. */
export const AREAS: readonly Area[] = [
  { id: 'profile', title: 'About you', icon: ProfileIcon, detail: 'Units, height, weight, birth year' },
  { id: 'food', title: 'Food', icon: FoodIcon, detail: 'Goal, pace, calorie target, water' },
  { id: 'training', title: 'Training', icon: LiftIcon, detail: 'Focus, activity, workout time' },
  { id: 'recovery', title: 'Recovery', icon: RecoveryIcon, detail: 'Sleep target, how the score works' },
  { id: 'notifications', title: 'Notifications', icon: NotificationsIcon, detail: 'Coach notifications per day' },
  { id: 'account', title: 'Account', icon: BackupIcon, detail: 'Data sources, plan, backup' },
];

export const isAreaId = (v: unknown): v is AreaId => AREAS.some((a) => a.id === v);

function Group({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <Section>
      {label ? <Label>{label}</Label> : null}
      {children}
    </Section>
  );
}

/** The settings screen body for one area. */
export function AreaBody({ id }: { id: AreaId }) {
  const { extras } = useHealth();
  const { state, updateProfile } = useLog();
  const props = { profile: state.profile as Profile, onChange: updateProfile };
  const healthWeightKg = extras.latestWeight?.kg ?? null;

  switch (id) {
    case 'profile':
      return <AboutYouSection {...props} healthWeightKg={healthWeightKg} />;
    case 'food':
      return (
        <>
          <Group label="Goal">
            <GoalSection {...props} healthWeightKg={healthWeightKg} />
          </Group>
          <Group label="Water">
            <WaterSection {...props} />
          </Group>
        </>
      );
    case 'training':
      return <TrainingSection {...props} />;
    case 'recovery':
      return (
        <>
          <Group label="Sleep target">
            <SleepTargetSection />
          </Group>
          <Group label="How the score works">
            <ScoreExplainer />
          </Group>
        </>
      );
    case 'notifications':
      return <NotificationsSection {...props} />;
    case 'account':
      return (
        <>
          <Group label="Data sources">
            <DataSourcesSection />
          </Group>
          <Group label="Plan">
            <PlanSection />
          </Group>
          <Group label="Backup">
            <BackupSection />
          </Group>
        </>
      );
  }
}
