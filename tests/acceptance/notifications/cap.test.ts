import {
  at,
  BACKUP,
  FOOD,
  kinds,
  MORNING,
  plan,
  planFresh,
  row,
  SESSION,
  THURSDAY,
  times,
  TUESDAY,
  want,
  WATER,
  WEIGH,
  WINDDOWN,
  type Want,
} from './day';

const cap = (value: string) => ({ settings: { 'notif.cap': value } });
/** Every order these can be in. */
const orders = (wants: readonly Want[]): Want[][] =>
  wants.length < 2 ? [[...wants]] : wants.flatMap((w, i) => orders(wants.filter((_, j) => j !== i)).map((rest) => [w, ...rest]));

describe('which notifications go out on a day', () => {
  it('[NOTIF-001] with a cap of 2 and four that want to send, it is the morning call and the session', () => {
    // Weigh-in wants to go before the morning call, and water before the session. Neither gets a place.
    const sent = plan([WATER, SESSION, WEIGH, MORNING], cap('2'));
    expect(times(sent)).toEqual([
      ['morning', at('07:30')],
      ['session', at('17:15')],
    ]);
  });

  it('[NOTIF-001] a new install has a cap of 2', () => {
    expect(kinds(planFresh([BACKUP, SESSION, WINDDOWN, MORNING]))).toEqual(['morning', 'session']);
  });

  it('[NOTIF-001] the order in which they ask changes nothing', () => {
    for (const wants of orders([WATER, SESSION, WEIGH, MORNING])) expect(kinds(plan(wants))).toEqual(['morning', 'session']);
  });

  it('[NOTIF-001] with a cap of 1 it is the morning call', () => {
    expect(kinds(plan([WEIGH, SESSION, MORNING], cap('1')))).toEqual(['morning']);
  });

  it('[NOTIF-001] winding down comes third, before what wants to go earlier in the day', () => {
    expect(kinds(plan([WEIGH, WATER, WINDDOWN, SESSION, MORNING], cap('3')))).toEqual(['morning', 'session', 'winddown']);
  });

  it('[NOTIF-001] after those, the earlier one gets the place', () => {
    expect(kinds(plan([FOOD, WATER, BACKUP, SESSION, MORNING], cap('3')))).toEqual(['morning', 'backup', 'session']);
  });

  it('[NOTIF-001] two sessions on one day both come before winding down', () => {
    const climb = want('session', '17:15', { id: 'climb' });
    const swim = want('session', '08:15', { id: 'swim' });
    expect(plan([WINDDOWN, climb, swim, MORNING], cap('3')).map((n) => n.id)).toEqual([MORNING.id, 'swim', 'climb']);
  });

  it('[NOTIF-001] fewer than the cap all go out', () => {
    expect(kinds(plan([WATER], cap('3')))).toEqual(['water']);
  });

  it('[NOTIF-001] a day on which nothing wants to send has none', () => {
    expect(plan([])).toEqual([]);
  });
});

describe('never more than 3', () => {
  /** 60 notifications, one each quarter of an hour from 07:00. */
  const many = Array.from({ length: 60 }, (_, i) => {
    const minute = 7 * 60 + i * 15;
    return want('coach', `${Math.floor(minute / 60)}:${minute % 60}`, { id: `coach-${i}` });
  });

  it('[NOTIF-001] a cap of 3 lets 3 of 60 out', () => {
    expect(plan(many, cap('3'))).toHaveLength(3);
  });

  // From a newer app, or a broken record.
  it.each(['4', '10', '1000', 'all', '-1', ''])('[NOTIF-001] a stored cap of "%s" lets out no more than 3', (value) => {
    expect(plan(many, cap(value)).length).toBeLessThanOrEqual(3);
  });
});

describe('a day that is planned again', () => {
  it('[NOTIF-001] what already went out counts', () => {
    // The morning call and the backup went out. The session wants to, at 17:15.
    const earlier = [row(MORNING, 'sent'), row(BACKUP, 'sent')];
    expect(plan([MORNING, BACKUP, SESSION], { ...cap('2'), earlier, now: new Date(at('13:00')) })).toEqual([]);
  });

  it('[NOTIF-001] what iOS sent while Telic was closed counts too', () => {
    const earlier = [row(MORNING, 'planned'), row(BACKUP, 'planned')];
    expect(plan([MORNING, BACKUP, SESSION], { ...cap('2'), earlier, now: new Date(at('13:00')) })).toEqual([]);
  });

  it('[NOTIF-001] what is still to come does not count twice', () => {
    const earlier = [row(MORNING, 'sent'), row(SESSION, 'planned')];
    expect(times(plan([MORNING, SESSION], { ...cap('2'), earlier, now: new Date(at('13:00')) }))).toEqual([
      ['session', at('17:15')],
    ]);
  });

  it('[NOTIF-001] a time that has passed is not made up for', () => {
    // Telic is opened for the first time that day at 13:00.
    expect(kinds(plan([MORNING, SESSION], { now: new Date(at('13:00')) }))).toEqual(['session']);
  });
});

describe('none is kept for tomorrow', () => {
  const wants = [MORNING, SESSION, WATER, FOOD];
  const earlier = [row(MORNING, 'sent'), row(SESSION, 'sent'), row(WATER, 'dropped'), row(FOOD, 'dropped')];
  const tomorrow = { day: THURSDAY, now: new Date(at('21:00')), earlier };

  it('[NOTIF-001] what was dropped today is not sent on a day with room for it', () => {
    expect(plan(wants, tomorrow)).toEqual([]);
  });

  it('[NOTIF-001] tomorrow has only what wants to go out tomorrow, and starts at none', () => {
    const next = [want('morning', '07:30', { on: THURSDAY }), want('session', '17:15', { on: THURSDAY })];
    expect(times(plan([...wants, ...next], tomorrow))).toEqual([
      ['morning', at('07:30', THURSDAY)],
      ['session', at('17:15', THURSDAY)],
    ]);
  });

  it('[NOTIF-001] a day ends at midnight, also for the count', () => {
    // Quiet hours are off. Two went out late on Tuesday, and that is Tuesday's cap.
    const late = [want('coach', '23:40', { id: 'a', on: TUESDAY }), want('coach', '23:59', { id: 'b', on: TUESDAY })];
    const night = want('coach', '00:10', { id: 'c' });
    const sent = plan([...late, night], {
      settings: { 'notif.quiet.on': false },
      now: new Date(at('00:01')),
      earlier: late.map((w) => row(w, 'sent', TUESDAY)),
    });
    expect(sent.map((n) => n.id)).toEqual(['c']);
  });
});

describe('what may send at all', () => {
  it.each([
    ['winddown', WINDDOWN],
    ['weigh', WEIGH],
    ['water', WATER],
    ['food', FOOD],
    ['backup', BACKUP],
  ])('[NOTIF-001] %s takes no place when it is switched off in Settings', (kind, wish) => {
    const coach = want('coach', '21:45');
    expect(kinds(plan([wish, coach], { settings: { 'notif.cap': '1', [`notif.${kind}`]: false } }))).toEqual(['coach']);
  });

  it('[NOTIF-001] on a new install winding down and a missing backup may send, weigh-in, water and food may not', () => {
    const wants = [WEIGH, BACKUP, WATER, FOOD, WINDDOWN];
    expect(kinds(planFresh(wants, cap('3')))).toEqual(['backup', 'winddown']);
  });
});

describe('a reminder the person asked for', () => {
  const reminder = want('reminder', '18:00');

  it('[NOTIF-001] is one of the three', () => {
    expect(plan([MORNING, SESSION, reminder, WINDDOWN], cap('3'))).toHaveLength(3);
  });

  it('[NOTIF-001] comes before something else the coach has to say, also when that is earlier', () => {
    expect(kinds(plan([want('coach', '12:00'), reminder], cap('1')))).toEqual(['reminder']);
  });
});
