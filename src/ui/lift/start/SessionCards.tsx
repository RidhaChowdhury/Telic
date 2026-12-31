import { router } from 'expo-router';

import type { WorkoutSession } from '@/domain/log';
import { formatRest } from '@/domain/lifting';
import { Button, Card, Label, Text } from '@/ui/kit';

const elapsed = (s: WorkoutSession, now: number) => formatRest(Math.max(0, (now - Date.parse(s.startedAt)) / 1000));

/** A lifting workout is open: it replaces Up next, and nothing else can start. */
export function InProgressCard({ session, now }: { session: WorkoutSession; now: number }) {
  return (
    <Card testID="lift-inprogress">
      <Label>In progress</Label>
      <Text variant="tileValue">{session.title}</Text>
      <Text tone="muted">{`${elapsed(session, now)} so far`}</Text>
      <Button title="Resume" testID="lift-resume" onPress={() => router.push('/lift/workout')} />
    </Card>
  );
}

/** A run or mobility session is open: lifting waits until it ends. */
export function OtherSessionCard({ session }: { session: WorkoutSession }) {
  const what = session.kind === 'run' ? 'run' : 'mobility session';
  return (
    <Card testID="lift-other-session">
      <Label>In progress</Label>
      <Text variant="title">{`A ${what} is open`}</Text>
      <Text tone="muted">Finish or discard it to start a lift.</Text>
      <Button title={`Open the ${what}`} kind="quiet" testID="lift-open-other" onPress={() => router.push('/workout')} />
    </Card>
  );
}

/** No plan at all: make one, or lift without. */
export function NoPlanCard({ onBuild, onEmpty }: { onBuild: () => void; onEmpty: () => void }) {
  return (
    <Card testID="lift-no-plan">
      <Text variant="title">No plan yet</Text>
      <Text tone="muted">A plan puts your workouts in order. You can also just start lifting.</Text>
      <Button title="Build a plan" testID="lift-build-plan" onPress={onBuild} />
      <Button title="Empty workout" kind="quiet" testID="lift-empty" onPress={onEmpty} />
    </Card>
  );
}

/** The routine list is empty: all of them were deleted. */
export function NoRoutinesCard() {
  return (
    <Card testID="lift-no-routines">
      <Label>Up next</Label>
      <Text variant="title">No routines yet</Text>
      <Text tone="muted">A routine is a day of lifts. Make one to start a workout in one tap.</Text>
      <Button title="Create a routine" testID="lift-create-routine" onPress={() => router.push('/lift/routines')} />
    </Card>
  );
}

/** The program has no training days, or its block is over. */
export function NoDaysCard({ programId }: { programId: string }) {
  return (
    <Card testID="lift-no-days">
      <Label>Up next</Label>
      <Text variant="title">No days in this program</Text>
      <Text tone="muted">Add the routines you train, and rest days between them.</Text>
      <Button title="Add days" testID="lift-add-days" onPress={() => router.push(`/lift/program/${programId}`)} />
    </Card>
  );
}

/** The block ran its weeks. */
export function BlockFinishedCard({ onAnother, onRotation }: { onAnother: () => void; onRotation: () => void }) {
  return (
    <Card testID="lift-block-finished">
      <Label>Up next</Label>
      <Text variant="tileValue">Block finished</Text>
      <Text tone="muted">Every week is done. Start another block, or go back to a weekly rotation.</Text>
      <Button title="Start another block" testID="lift-new-block" onPress={onAnother} />
      <Button title="Switch to weekly rotation" kind="quiet" testID="lift-to-rotation" onPress={onRotation} />
    </Card>
  );
}
