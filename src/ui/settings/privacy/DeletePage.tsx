import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';

import type { DeleteEnd } from '@/state/deleteAll';
import { useDelete } from '@/state/useDelete';

import { Button, Column, StateLine, Text } from '../../kit';
import { deleteText } from './deleteText';

const ENDS: Readonly<Record<Exclude<DeleteEnd, 'deleted'>, string>> = {
  offline: 'No answer from Telic’s server. Nothing was deleted. Try again when you are online.',
  cancelled: 'You did not sign in with Apple, so nothing was deleted.',
  refused: 'Telic’s server did not take the request. Nothing was deleted. Check that this is the Apple ID you back up with.',
  unfinished:
    'Not everything is deleted yet. This iPhone still has your log, and nothing is being sent. Try again, and sign in with Apple once more if asked.',
  not_wiped: 'Telic’s server has deleted its copy. This iPhone could not be cleared. Try again.',
};

/** Says what goes, then asks a second time. After it the app is as new. */
export function DeletePage() {
  const { plan, busy, end, remove, startAgain } = useDelete();
  const [sure, setSure] = useState(false);
  const [noStore, setNoStore] = useState(false);
  const { lines, cancel } = deleteText(plan ?? 'none');

  if (end === 'deleted')
    return (
      <Column gap="m" testID="delete-done">
        {/* Nothing to go back to: every screen behind this one is about data that is gone. */}
        <Stack.Screen options={{ headerBackVisible: false, gestureEnabled: false }} />
        <Text aria-live="polite">Everything is deleted. Telic is as new.</Text>
        <Button
          title="Start again"
          onPress={() => {
            void startAgain().then(() => {
              router.dismissAll();
              router.replace('/onboarding');
            });
          }}
          testID="delete-start-again"
        />
      </Column>
    );

  return (
    <Column gap="m" testID="settings-delete">
      {lines.map((line) => (
        <Text key={line}>{line}</Text>
      ))}
      {plan === null ? <StateLine text="Checking your plan" testID="delete-checking" /> : null}
      {cancel ? (
        <Button
          title={cancel.title}
          kind="secondary"
          onPress={() => {
            setNoStore(false);
            Linking.openURL(cancel.url).catch(() => setNoStore(true));
          }}
          testID="delete-cancel-plan"
        />
      ) : null}
      {noStore ? <StateLine text="Could not open it. In the App Store, open your account, then Subscriptions." /> : null}
      {end ? <StateLine text={ENDS[end]} testID="delete-end" /> : null}
      {sure ? (
        <Column gap="s" testID="delete-sure">
          <Text variant="strong" aria-live="polite">
            Delete everything? This cannot be undone.
          </Text>
          <Button title="Keep it" onPress={() => setSure(false)} disabled={busy} testID="delete-keep" />
          <Button
            title={busy ? 'Deleting' : 'Yes, delete everything'}
            kind="secondary"
            onPress={() => void remove()}
            disabled={busy}
            testID="delete-confirm"
          />
        </Column>
      ) : (
        <Button
          title={end ? 'Try again' : 'Delete everything'}
          kind="secondary"
          onPress={() => setSure(true)}
          testID="delete-ask"
        />
      )}
    </Column>
  );
}
