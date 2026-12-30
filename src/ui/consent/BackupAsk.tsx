import { useBackup } from '@/state/useBackup';

import { Button, Column, Hairline, Text } from '../kit';
import { Setting } from '../settings/rows';
import { BACKUP_TEXT as T } from './backupText';

/** The one question before anything is backed up. After a yes it is also where to stop. */
export function BackupAsk({ onClose }: { onClose: () => void }) {
  const { line, agreed, older, busy, error, agree, stop } = useBackup();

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
      {agreed ? (
        <Column gap="s">
          <Button title={T.done} onPress={onClose} testID="consent-done" />
          <Text variant="small" tone="muted">
            {T.stopping}
          </Text>
          <Button title={T.stop} kind="secondary" onPress={onStop} testID="consent-stop" />
        </Column>
      ) : (
        <Column gap="s">
          <Button title={T.agree} onPress={() => void onAgree()} disabled={busy} testID="consent-agree" />
          {/* Off while the yes is on its way, or a no here would be answered with a backup. */}
          <Button title={T.notNow} kind="secondary" onPress={onClose} disabled={busy} testID="consent-not-now" />
          {older ? (
            <Button title="Delete the older copy" kind="secondary" onPress={stop} disabled={busy} testID="consent-delete-older" />
          ) : null}
        </Column>
      )}
    </Column>
  );
}
