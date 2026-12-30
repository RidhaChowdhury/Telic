import { strFromU8, unzipSync } from 'fflate';

import { exportZip } from '@/data/export';
import { exportRecords } from '@/state/export';

import { phoneWithBackup } from '../data/app';
import { emptyD1 } from '../data/d1';
import { stopTheClock } from '../data/server';
import { NAME, trainAtIt, whereIn } from './pinned';

/** DATA-013, the export. The file itself is DATA-011: tests/acceptance/data/export.test.ts. */
beforeEach(() => stopTheClock());
afterEach(() => {
  jest.useRealTimers();
});

it.each(['json', 'csv'] as const)('[DATA-013] the %s export has the place, and does not say where it is', async (format) => {
  const phone = await phoneWithBackup(emptyD1());
  await trainAtIt(phone);
  const files = Object.values(unzipSync(exportZip(exportRecords(phone.log), format)));
  const text = files.map((f) => strFromU8(f)).join('\n');
  expect(text).toContain(NAME);
  expect(whereIn(text)).toEqual([]);
});
