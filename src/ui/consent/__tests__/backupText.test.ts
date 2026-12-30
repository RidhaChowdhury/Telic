import { createHash } from 'node:crypto';

import { BACKUP_TEXT } from '../backupText';

/** Every text people have been asked with. Never change a line: add one, with a new version. */
const ASKED: Record<string, string> = {
  '2026-12-30': '25fa20ecc5171a9f',
};

describe('the backup question', () => {
  it('has a new version whenever its text changes', () => {
    const hash = createHash('sha256').update(JSON.stringify(BACKUP_TEXT)).digest('hex').slice(0, 16);
    expect(ASKED[BACKUP_TEXT.version]).toBe(hash);
  });
});
