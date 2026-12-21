import * as AppleAuthentication from 'expo-apple-authentication';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';

import { loadAccount, rememberAppleSignIn, type Account } from '@/data/account';

import { useLog } from '@/state/LogContext';
import { Button, Card, Column, Hairline, Label, ListRow, PageTitle, Section, Text } from '@/ui/kit';
import { Screen } from '@/ui/components';
import { AREAS } from '@/ui/settings/areas';

const GOAL: Record<string, string> = { lose: 'Losing fat', maintain: 'Maintaining', gain: 'Gaining' };
const FOCUS: Record<string, string> = {
  lifting: 'Lifting',
  running: 'Running',
  hybrid: 'Lifting and running',
  general: 'General health',
};

/** You: who the plan is for, then every setting grouped by area. */
export default function YouScreen() {
  const { state } = useLog();
  const { goal, focus } = state.profile;
  const [account, setAccount] = useState<Account | null>(null);
  useFocusEffect(
    useCallback(() => {
      loadAccount().then(setAccount);
    }, []),
  );

  const signIn = async () => {
    try {
      const c = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME],
      });
      const name = [c.fullName?.givenName, c.fullName?.familyName].filter(Boolean).join(' ') || null;
      setAccount(await rememberAppleSignIn({ appleUserId: c.user, identityToken: c.identityToken, name }));
    } catch {
      // Cancelled or failed: the row stays as it was.
    }
  };

  return (
    <Screen>
      <PageTitle title="You" eyebrow={account?.name ?? undefined} />
      <Card gap="xs">
        <Text variant="title">
          {GOAL[goal] ?? 'No goal yet'}, {FOCUS[focus] ?? 'no focus yet'}
        </Text>
        <Text variant="small" tone="muted">
          Change these under Food and Training.
        </Text>
      </Card>
      <Section>
        <Label>Account</Label>
        <Card testID="account-card">
          {account ? (
            <>
              <Text variant="strong">{account.name ?? 'Signed in with Apple'}</Text>
              <Text variant="small" tone="muted">
                {account.linked
                  ? 'Backed up. A new phone signed in to this Apple ID gets your data back.'
                  : 'Signed in on this phone. Backup starts once the server is connected.'}
              </Text>
            </>
          ) : (
            <>
              <Text tone="muted">Sign in to back up your logs and to join a Crew later.</Text>
              {Platform.OS === 'ios' ? <Button title="Sign in with Apple" onPress={signIn} testID="you-signin" /> : null}
            </>
          )}
        </Card>
      </Section>
      <Section>
        <Label>Settings</Label>
        <Column>
          <Hairline />
          {AREAS.map((a, i) => (
            <ListRow
              key={a.id}
              icon={a.icon}
              label={a.title}
              detail={a.detail}
              chevron
              last={i === AREAS.length - 1}
              onPress={() => router.push({ pathname: '/settings/[area]', params: { area: a.id } })}
            />
          ))}
        </Column>
      </Section>
    </Screen>
  );
}
