import { createHash } from 'node:crypto';

import { PRIVACY_TEXT } from '../../settings/privacy/privacyText';
import { ASK_TEXT } from '../askText';

/** Every text beside a switch or on a question for one kind. Never change a line: add one, with a new version. */
const ASKED: Record<string, string> = {
  '2026-12-31': '4d1a8f844b3d22e8',
};

it('[DATA-005] the words beside the switches have a new version whenever they change', () => {
  const hash = createHash('sha256')
    .update(JSON.stringify([ASK_TEXT, PRIVACY_TEXT]))
    .digest('hex')
    .slice(0, 16);
  expect(PRIVACY_TEXT.version).toBe(ASK_TEXT.version);
  expect(ASKED[ASK_TEXT.version]).toBe(hash);
});
