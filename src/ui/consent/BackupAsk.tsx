import { useState } from 'react';

import { useBackup } from '@/state/useBackup';

import { Button, Column, Hairline, Text } from '../kit';
import { Setting } from '../settings/rows';
import { BACKUP_TEXT as T } from './backupText';

/** Not part of the question, so not of its version either. */
const SURE = {
  text: 'This deletes the copy on Telic’s server and stops backup on every iPhone signed in with your Apple ID. What is on each iPhone stays there.',
  yes: 'Delete the copy',
  no: 'Keep it',
} as const;

/** The one question before anything is backed up. After a yes it is also where to stop. */
export function BackupAsk({ onClose }: { onClose: () => void }) {
  const { line, agreed, copy, busy, error, agree, stop } = useBackup();
  const [sure, setSure] = useState(false);

  const onAgree = async () => {
    if (await agree()) onClose();
  };
  const onStop = () => {
    stop();
    onClose();
  };

  return (
    <Column gap="m" testID="consent-backup">
      <Column gap="xs">
        <Text>{line}</Text>
        {agreed ? null : <Text>{T.why}</Text>}
      </Column>
      <Column>
        {T.rows.map((r) => (
          <Setting key={r.label} label={r.label} detail={r.detail} />
        ))}
        <Hairline />
      </Column>
      {error ? (
        <Text aria-live="polite" testID="consent-error">
          {error}
        </Text>
      ) : null}
      {sure ? (
        <Column gap="s" testID="consent-sure">
          <Text aria-live="polite">{SURE.text}</Text>
          <Button title={SURE.no} onPress={() => setSure(false)} testID="consent-keep" />
          <Button title={SURE.yes} kind="secondary" onPress={onStop} testID="consent-delete" />
        </Column>
      ) : agreed ? (
        <Column gap="s">
          <Button title={T.done} onPress={onClose} testID="consent-done" />
          <Text variant="small" tone="muted">
            {T.stopping}
          </Text>
          <Button title={T.stop} kind="secondary" onPress={() => setSure(true)} testID="consent-stop" />
        </Column>
      ) : (
        <Column gap="s">
          <Button title={T.agree} onPress={() => void onAgree()} disabled={busy} testID="consent-agree" />
          {/* Off while the yes is on its way, or a no here would be answered with a backup. */}
          <Button title={T.notNow} kind="secondary" onPress={onClose} disabled={busy} testID="consent-not-now" />
          {copy ? (
            <Button
              title="Delete the copy on Telic’s server"
              kind="secondary"
              onPress={() => setSure(true)}
              disabled={busy}
              testID="consent-delete-copy"
            />
          ) : null}
        </Column>
      )}
    </Column>
  );
}
