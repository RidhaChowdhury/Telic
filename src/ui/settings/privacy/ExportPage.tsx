import { useState } from 'react';

import { useExport, type ExportFormat } from '@/state/useExport';

import { Button, Column, ListRow, Segmented, ShareIcon, StateLine, Text } from '../../kit';

const FORMATS: readonly { value: ExportFormat; label: string }[] = [
  { value: 'csv', label: 'CSV' },
  { value: 'json', label: 'JSON' },
];

/** Everything in one zip. Works with no signal and no account. */
export function ExportPage() {
  const { file, busy, failed, make, share, forget } = useExport();
  const [format, setFormat] = useState<ExportFormat>('csv');

  return (
    <Column gap="m" testID="settings-export">
      <Text>
        One zip with everything you logged and set up, a file for each kind. It is made on this iPhone, and goes only where you
        send it.
      </Text>
      <Segmented
        value={format}
        options={FORMATS}
        onChange={(next) => {
          setFormat(next);
          forget();
        }}
        testID="export-format"
      />
      <Text variant="small" tone="muted">
        {format === 'csv' ? 'CSV opens in a spreadsheet.' : 'JSON keeps every field as it is stored.'}
      </Text>
      <Button
        title={busy ? 'Making the file' : 'Make the file'}
        onPress={() => void make(format)}
        disabled={busy}
        testID="export-make"
      />
      {failed ? <StateLine text="Could not make the file. Try again." testID="export-failed" /> : null}
      {file ? (
        <ListRow
          label={file.name}
          value="Share"
          icon={ShareIcon}
          onPress={() => void share(file.uri)}
          last
          testID="export-share"
        />
      ) : null}
    </Column>
  );
}
