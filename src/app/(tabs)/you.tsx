import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { loadAccount, type Account } from '@/data/account';
import { useLog } from '@/state/LogContext';
import { useBackup } from '@/state/useBackup';
import { BACKUP_TEXT } from '@/ui/consent/backupText';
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
  const backup = useBackup();
  const [account, setAccount] = useState<Account | null>(null);
  useFocusEffect(
    useCallback(() => {
      loadAccount().then(setAccount);
    }, []),
  );

  return (
    <Screen>
      <PageTitle title="You" />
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
          {account ? <Text variant="strong">{account.name ?? 'Signed in with Apple'}</Text> : null}
          <Text variant={account ? 'small' : 'body'} tone="muted">
            {backup.line}
            {backup.agreed && account?.linked ? ' A new iPhone signed in to this Apple ID gets your logs back.' : ''}
          </Text>
          {backup.agreed ? null : (
            <Button
              title={BACKUP_TEXT.title}
              onPress={() => router.push({ pathname: '/consent/[kind]', params: { kind: 'backup' } })}
              testID="you-backup"
            />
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
