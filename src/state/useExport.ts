import { useCallback, useState } from 'react';

import { exportZip, type ExportFormat } from '@/data/export';
import { dayKey } from '@/domain/dates';
import { shareExport, writeExport } from '@/native/shareFile';

import { exportRecords } from './export';
import { useLogActions } from './LogContext';

export type { ExportFormat };

/** Makes one zip of the log on this phone and hands it to the share sheet. Needs no signal and no account. */
export function useExport() {
  const { current } = useLogActions();
  const [file, setFile] = useState<{ name: string; uri: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const share = useCallback(async (uri: string) => {
    setFailed(false);
    try {
      await shareExport(uri);
    } catch {
      setFailed(true);
    }
  }, []);

  const make = useCallback(
    async (format: ExportFormat) => {
      setBusy(true);
      setFailed(false);
      setFile(null);
      try {
        // A moment for "Making the file" to be drawn: zipping two years of logs holds the app for a while.
        await new Promise((done) => setTimeout(done, 50));
        const name = `telic-${dayKey(new Date())}-${format}.zip`;
        const uri = await writeExport({ name, bytes: exportZip(exportRecords(current()), format) });
        setFile({ name, uri });
        await share(uri);
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    },
    [current, share],
  );

  /** For another format, so the row never offers a file of the one before. */
  const forget = useCallback(() => setFile(null), []);

  return { file, busy, failed, make, share, forget };
}
