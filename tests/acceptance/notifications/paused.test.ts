import {
  at,
  FOOD,
  kinds,
  MORNING,
  plan,
  SESSION,
  SICK,
  situation,
  THURSDAY,
  TUESDAY,
  want,
  WATER,
  WEDNESDAY,
  WINDDOWN,
} from './day';

describe('training is paused', () => {
  it('[NOTIF-005] the day has no training reminder', () => {
    expect(kinds(plan([MORNING, SESSION], { situations: [SICK] }))).not.toContain('session');
  });

  it('[NOTIF-005] also not for a second session, or with room for three', () => {
    const wants = [SESSION, want('session', '08:15', { id: 'swim' })];
    expect(plan(wants, { situations: [SICK], settings: { 'notif.cap': '3' } })).toEqual([]);
  });

  it('[NOTIF-005] also not on a day that is planned the evening before', () => {
    const wants = [want('session', '17:15', { on: THURSDAY })];
    expect(plan(wants, { day: THURSDAY, now: new Date(at('20:00')), situations: [SICK] })).toEqual([]);
  });

  it('[NOTIF-005] also not on the day it was paused', () => {
    expect(plan([SESSION], { now: new Date(at('10:00')), situations: [situation({ from: WEDNESDAY })] })).toEqual([]);
  });

  it('[NOTIF-005] the training reminder takes no place from the others', () => {
    expect(kinds(plan([SESSION, WINDDOWN, WATER], { situations: [SICK] }))).toEqual(['water', 'winddown']);
  });

  it('[NOTIF-005] is found among other situations', () => {
    const others = [situation({ id: 'knee', kind: 'hurting', detail: ['knee'] }), SICK];
    expect(plan([SESSION], { situations: others })).toEqual([]);
  });
});

describe('training is not paused', () => {
  it('[NOTIF-005] after the pause is over the training reminder is back', () => {
    const over = situation({ from: '2026-12-10', until: '2026-12-13' });
    expect(kinds(plan([SESSION, FOOD], { situations: [over] }))).toEqual(['session', 'food']);
  });

  it.each([
    ['something hurts', situation({ kind: 'hurting', detail: ['shoulder'], from: TUESDAY })],
    ['they travel', situation({ kind: 'travel', detail: ['hotel'], until: '2026-12-18' })],
    ['they are short on time', situation({ kind: 'short-on-time', minutes: 20, from: WEDNESDAY, until: WEDNESDAY })],
  ])('[NOTIF-005] the training reminder stays when %s', (_, other) => {
    expect(kinds(plan([MORNING, SESSION], { situations: [other] }))).toEqual(['morning', 'session']);
  });
});
