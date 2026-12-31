import { router } from 'expo-router';
import { useState } from 'react';

import type { ConsentKind } from '@/contracts/consent';
import { isBackupKind, usePrivacy } from '@/state/usePrivacy';

import { restoreLine } from '../../consent/restoreText';
import { Button, Column, Hairline, Label, ListRow, Section, StateLine, Text, ToggleRow } from '../../kit';
import { PRIVACY_TEXT as T } from './privacyText';

/** The four of the backup, then what is asked for by itself. */
const UNDER_MORE: readonly ConsentKind[] = ['food_photo', 'coach', 'places'];
const PROBLEMS = {
  not_restored: restoreLine('offline'),
  not_linked: 'Sign in did not finish. Nothing was sent.',
} as const;

/** Privacy and data: what is sent to Telic, the export and Delete everything. */
export function PrivacyPage() {
  const { rows, linked, busy, problem, waiting, failed, flip } = usePrivacy();
  const [more, setMore] = useState(false);

  const row = ({ kind, on }: { kind: ConsentKind; on: boolean }) => {
    const text = T.rows[kind as keyof typeof T.rows];
    return (
      <Column key={kind}>
        <Hairline />
        <ToggleRow
          label={text.label}
          detail={busy === kind ? 'Checking your backup' : text.detail}
          value={on}
          onChange={(next) => {
            if (busy !== null || linked === null) return;
            // Signed out, the whole question comes first. What goes past Telic's own server always has one.
            const ask = !next ? null : !isBackupKind(kind) ? kind : linked ? null : 'backup';
            if (ask) router.push({ pathname: '/consent/[kind]', params: { kind: ask } });
            else void flip(kind, next);
          }}
          testID={`send-${kind}`}
        />
      </Column>
    );
  };
  const extra = rows.filter((r) => UNDER_MORE.includes(r.kind));

  return (
    <Column gap="l" testID="settings-privacy">
      <Section>
        <Label>Sent to Telic</Label>
        {linked === false ? (
          <Column gap="s">
            <Text variant="small" tone="muted">
              {T.signedOut}
            </Text>
            <Button
              title="Back up to Telic"
              kind="secondary"
              onPress={() => router.push({ pathname: '/consent/[kind]', params: { kind: 'backup' } })}
              testID="privacy-backup"
            />
          </Column>
        ) : null}
        {problem ? <StateLine text={PROBLEMS[problem]} testID="privacy-problem" /> : null}
        {waiting ? (
          <StateLine
            text={
              failed
                ? 'No answer from Telic’s server. What you switched off is removed there once it answers.'
                : 'Telling Telic’s server what you switched off.'
            }
            testID="privacy-waiting"
          />
        ) : null}
        <Column>
          {rows.filter((r) => !UNDER_MORE.includes(r.kind)).map(row)}
          <Hairline />
          <ListRow
            label="More"
            detail={extra.map((r) => T.rows[r.kind as keyof typeof T.rows].label).join(', ')}
            onPress={() => setMore((open) => !open)}
            chevron={!more}
            last
            testID="send-more"
          />
          {more ? extra.map(row) : null}
          <Hairline />
        </Column>
        <Text variant="small" tone="muted">
          {T.off} {T.never}
        </Text>
      </Section>
      <Section>
        <Label>Your data</Label>
        <Column>
          <Hairline />
          <ListRow
            label="Export everything"
            detail="One zip, made on this iPhone"
            chevron
            onPress={() => router.push('/settings/export')}
            testID="privacy-export"
          />
          <ListRow
            label="Delete everything"
            detail="On this iPhone and on Telic’s server"
            chevron
            last
            onPress={() => router.push('/settings/delete')}
            testID="privacy-delete"
          />
        </Column>
      </Section>
    </Column>
  );
}
