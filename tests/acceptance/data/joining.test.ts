import { Me } from '@/contracts/api/payloads';

import { onlyApple, realNetwork, signIn } from './apple';
import { emptyD1, type TestD1 } from './d1';
import { newPhone, stopTheClock, type Phone } from './server';
import { at, edit, push, readAll } from './two-phones';

/**
 * A person has a backup from their first phone. Their second phone has not signed in yet, so its answers are about that
 * phone alone. Then it signs in with the same Apple ID and joins the person who has the backup.
 */
const APPLE_ID = '000000.test';
const PORRIDGE = {
  id: 'f1',
  day: '2026-12-30',
  at: at('07:10'),
  meal: 'breakfast',
  item: {
    key: 'quick:Porridge:310',
    name: 'Porridge',
    brand: null,
    servingLabel: '1 bowl',
    perServing: { kcal: 310, proteinG: 11, carbsG: 50, fatG: 7 },
    barcode: null,
  },
  quantity: 1,
  source: 'quick',
};
const drink = (id: string) => ({ id, day: '2026-12-30', at: at('08:00'), ml: 500, vessel: null });
const BACKUP = { 'food:f1': PORRIDGE, 'water:d1': drink('d1') };

let db: TestD1;
let first: Phone;
let second: Phone;

beforeEach(async () => {
  stopTheClock();
  onlyApple();
  db = emptyD1();
  first = await newPhone(db);
  await signIn(first, APPLE_ID);
  await first.answer('food', true, at('07:00'));
  await push(first, edit('food:f1', PORRIDGE, at('08:00'), 0), edit('water:d1', drink('d1'), at('08:00'), 0));
  second = await newPhone(db);
});
afterEach(() => {
  realNetwork();
  jest.useRealTimers();
});

/** The person's stored answer to one question, as this phone is told. */
const answerTo = async (phone: Phone, kind: string) =>
  Me.parse((await phone.send('GET', '/v1/me')).body).consents.find((c) => c.kind === kind);

describe('a no given on a phone before it signed in', () => {
  it('[DATA-008] does not touch the backup it gets by signing in', async () => {
    await second.answer('food', false, at('09:00'));
    await signIn(second, APPLE_ID);
    expect((await readAll(second)).bodies).toEqual(BACKUP);
    expect((await readAll(first)).bodies).toEqual(BACKUP);
  });

  it('[DATA-008] is not the answer of the person, so their first phone goes on backing up', async () => {
    await second.answer('food', false, at('09:00'));
    await signIn(second, APPLE_ID);
    expect(await answerTo(first, 'food')).toMatchObject({ granted: true, at: at('07:00') });
    const answer = await push(first, edit('water:d2', drink('d2'), at('10:00'), 0));
    expect(answer).toMatchObject({ accepted: ['water:d2'], invalid: [] });
  });

  it('[DATA-004] deletes the copy that phone had sent itself, which never reaches the backup', async () => {
    // Builds before release 1 sent food without a sign-in, and migration 0002 copied it to `records`.
    const soup = JSON.stringify({ ...PORRIDGE, id: 'f9', item: { ...PORRIDGE.item, name: 'Lentil soup' } });
    const [own] = db.rows(
      'SELECT d.id AS device, p.id AS person FROM devices d JOIN people p ON p.id = d.person_id WHERE p.apple_sub IS NULL',
    );
    db.rows(
      "INSERT INTO entries (device_id, id, kind, body, updated_at) VALUES (?, 'food:f9', 'food', ?, ?)",
      own?.device,
      soup,
      at('06:00'),
    );
    db.rows(
      `INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, device_id, received_at)
       VALUES (?1, 'food:f9', 'food', 1, ?2, 1, ?3, ?4, ?2)`,
      own?.person,
      at('06:00'),
      soup,
      own?.device,
    );
    await second.answer('food', false, at('09:00'));
    await signIn(second, APPLE_ID);
    expect(db.tablesHolding('Lentil soup')).toEqual([]);
    expect(await readAll(second)).toMatchObject({ bodies: BACKUP, deleted: [] });
  });
});

describe('other answers of that phone', () => {
  it('[DATA-003] a yes given before it signed in comes along, with its date and the words that were shown', async () => {
    await second.answer('training', true, at('09:00'), '2026-12-01');
    await signIn(second, APPLE_ID);
    expect(await answerTo(second, 'training')).toEqual({
      kind: 'training',
      granted: true,
      at: at('09:00'),
      wording: '2026-12-01',
    });
  });

  it('[DATA-004] a no given after it signed in is the answer of the person, and the backup goes', async () => {
    await signIn(second, APPLE_ID);
    await second.answer('food', false, at('09:00'));
    expect(await answerTo(first, 'food')).toMatchObject({ granted: false });
    expect((await readAll(first)).bodies).toEqual({});
    expect(db.tablesHolding('Porridge')).toEqual([]);
  });
});
