import { Me } from '@/contracts/api/payloads';

import { onlyApple, realNetwork, signIn } from './apple';
import { emptyD1, type TestD1 } from './d1';
import { readAsLastBuild } from './last-build';
import { newPhone, stopTheClock, type Phone } from './server';
import { at, edit, push, readAll, readSince } from './two-phones';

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

/**
 * Builds before release 1 sent records without a sign-in, and migration 0002 copied them to `records`. So the phone that
 * has not signed in can have some of its own on the server.
 */
function sentBeforeSigningIn(id: string, body: object, editedAt: string) {
  const [own] = db.rows(
    'SELECT d.id AS device, p.id AS person FROM devices d JOIN people p ON p.id = d.person_id WHERE p.apple_sub IS NULL',
  );
  const saved = JSON.stringify(body);
  db.rows(
    "INSERT INTO entries (device_id, id, kind, body, updated_at) VALUES (?, ?, 'food', ?, ?)",
    own?.device,
    id,
    saved,
    editedAt,
  );
  db.rows(
    `INSERT INTO records (person_id, id, kind, version, edited_at, seq, body, device_id, received_at)
     VALUES (?1, ?2, 'food', 1, ?3, 1, ?4, ?5, ?3)`,
    own?.person,
    id,
    editedAt,
    saved,
    own?.device,
  );
}
const SOUP = { ...PORRIDGE, id: 'f9', item: { ...PORRIDGE.item, name: 'Lentil soup' } };
const SOUP_AS_F1 = { ...SOUP, id: 'f1' };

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
    sentBeforeSigningIn('food:f9', SOUP, at('06:00'));
    await second.answer('food', false, at('09:00'));
    await signIn(second, APPLE_ID);
    expect(db.tablesHolding('Lentil soup')).toEqual([]);
    expect(await readAll(second)).toMatchObject({ bodies: BACKUP, deleted: [] });
  });
});

describe('what a phone had sent before it signed in, with a yes', () => {
  beforeEach(() => second.answer('food', true, at('09:00')));

  it('[DATA-008] is added to the backup, and both phones read it', async () => {
    sentBeforeSigningIn('food:f9', SOUP, at('06:00'));
    await signIn(second, APPLE_ID);
    expect((await readAll(second)).bodies).toEqual({ ...BACKUP, 'food:f9': SOUP });
    expect((await readAll(first)).bodies).toEqual({ ...BACKUP, 'food:f9': SOUP });
  });

  it('[DATA-008] is new to the first phone, also when that asks only for what changed since it last read', async () => {
    sentBeforeSigningIn('food:f9', SOUP, at('06:00'));
    const { cursor } = await readAll(first);
    await signIn(second, APPLE_ID);
    expect((await readSince(first, cursor)).bodies).toMatchObject({ 'food:f9': SOUP });
  });

  it.each([
    ['the backup’s, if that is the later edit', '07:30', PORRIDGE],
    ['that phone’s, if that is the later edit', '08:30', { ...PORRIDGE, quantity: 2 }],
  ])('[DATA-009] is one record with the backup’s of the same id: %s', async (_, clock, winner) => {
    sentBeforeSigningIn('food:f1', { ...PORRIDGE, quantity: 2 }, at(clock));
    await signIn(second, APPLE_ID);
    expect((await readAll(second)).bodies).toEqual({ ...BACKUP, 'food:f1': winner });
    expect((await readAll(first)).bodies).toEqual({ ...BACKUP, 'food:f1': winner });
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

describe('another Apple ID on the same phone', () => {
  it('[DATA-008] gives that person nothing of the first one, who still has all of it on another phone', async () => {
    await signIn(first, '000001.test');
    expect(await readAll(first)).toMatchObject({ deleted: [] });
    expect([(await readAll(first)).bodies, (await readAsLastBuild(first)).bodies]).toEqual([{}, {}]);
    await signIn(second, APPLE_ID);
    expect((await readAll(second)).bodies).toEqual(BACKUP);
  });

  it('[DATA-009] keeps what that person then logs apart from the first one’s', async () => {
    await signIn(first, '000001.test');
    await first.answer('food', true, at('09:00'));
    await push(first, edit('food:f1', SOUP_AS_F1, at('10:00'), 0));
    await signIn(second, APPLE_ID);
    expect((await readAll(first)).bodies).toEqual({ 'food:f1': SOUP_AS_F1 });
    expect((await readAll(second)).bodies).toEqual(BACKUP);
  });
});
