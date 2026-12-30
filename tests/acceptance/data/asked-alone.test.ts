import { ENDPOINTS } from '@/contracts/api/endpoints';
import { CONSENTS, type ConsentKind } from '@/contracts/consent';
import { mayLeave } from '@/data/consent';
import { mustAsk, sentToTelic } from '@/state/consent';
import { EMPTY_LOG, syncable } from '@/state/logStore';

import { answer, BACKUP, aDay } from './a-day';

/**
 * DATA-005, the rules behind the screens. Photos, places, and later routes, medicine and cycle are each asked for by
 * themselves, the first time they are needed. The flow accept/privacy.yml proves the screen for photos.
 */
const PHOTO = 'POST /v1/foods/photo' satisfies keyof typeof ENDPOINTS;
const record = (id: string) => ({ changes: [{ id, deleted: false, body: { id: 'x1' } }] });
const backedUp = () => answer(aDay(), BACKUP, true, '09:00');
const switches = (s = EMPTY_LOG) => Object.fromEntries(sentToTelic(s).map((row) => [row.kind, row.on]));

describe('the first photo or place', () => {
  it('[DATA-005] a photo is asked for on a phone that said yes to nothing', () => {
    expect(mustAsk(EMPTY_LOG, 'food_photo')).toBe(true);
  });

  it('[DATA-005] a photo is still asked for after a yes to backup and to the coach', () => {
    const s = answer(backedUp(), ['coach'], true, '09:30');
    expect(mustAsk(s, 'food_photo')).toBe(true);
    expect(mayLeave(s.consents, PHOTO)).toBe(false);
  });

  it('[DATA-005] a place is still asked for after a yes to backup', () => {
    const s = backedUp();
    expect(mustAsk(s, 'places')).toBe(true);
    expect(mayLeave(s.consents, 'POST /v1/entries', record('gym:g1'))).toBe(false);
  });

  it('[DATA-005] a place is not asked for while nothing is backed up, because it goes nowhere', () => {
    expect(mustAsk(aDay(), 'places')).toBe(false);
  });

  it('[DATA-005] after a yes the same thing is not asked again', () => {
    const s = answer(backedUp(), ['food_photo', 'places'], true, '10:00');
    expect(mustAsk(s, 'food_photo')).toBe(false);
    expect(mustAsk(s, 'places')).toBe(false);
  });

  it('[DATA-005] photos switched off are asked for again the next time', () => {
    const on = answer(EMPTY_LOG, ['food_photo'], true, '10:00');
    expect(mustAsk(answer(on, ['food_photo'], false, '11:00'), 'food_photo')).toBe(true);
  });
});

describe('a yes to one kind', () => {
  it('[DATA-005] a yes to photos lets a photo go and nothing else', () => {
    const s = answer(aDay(), ['food_photo'], true, '10:00');
    expect(mayLeave(s.consents, PHOTO)).toBe(true);
    expect(syncable(s)).toEqual([]);
    for (const id of ['gym:g1', 'route:r1', 'medicine:m1', 'medicine_log:l1', 'photo:p1'])
      expect(mayLeave(s.consents, 'POST /v1/entries', record(id))).toBe(false);
  });

  it.each(['training', 'food', 'recovery', 'body', 'food_photo', 'places'] as const)(
    '[DATA-005] a yes to %s turns on that switch alone',
    (kind) => {
      expect(switches(answer(EMPTY_LOG, [kind], true, '10:00'))).toEqual({ ...switches(), [kind]: true });
    },
  );

  it('[DATA-005] a yes is kept with its date and the version of the text that was shown', () => {
    const { consents } = answer(EMPTY_LOG, ['food_photo'], true, '10:00');
    expect(Object.keys(consents)).toEqual(['food_photo']);
    expect(consents.food_photo).toMatchObject({ granted: true, at: '2026-12-30T10:00:00.000Z' });
    expect(consents.food_photo?.wording).toMatch(/^\d{4}-\d{2}-\d{2}/);
  });
});

describe('a no to one kind', () => {
  it('[DATA-005] a no to photos and places leaves the backup as it was', () => {
    const s = answer(backedUp(), ['food_photo', 'places'], false, '10:00');
    expect(syncable(s)).toEqual(syncable(backedUp()));
    expect(switches(s)).toEqual(switches(backedUp()));
  });
});

describe('the switches under Sent to Telic', () => {
  it('[DATA-005] each kind this release can send has its own', () => {
    expect(Object.keys(switches())).toEqual(expect.arrayContaining([...BACKUP, 'food_photo', 'places']));
  });

  it('[DATA-005] routes, medicine, cycle and the rest of what comes later have none yet', () => {
    const later = (Object.keys(CONSENTS) as ConsentKind[]).filter((k) => CONSENTS[k].release !== 'R1');
    expect(Object.keys(switches()).filter((k) => later.includes(k as ConsentKind))).toEqual([]);
  });
});
