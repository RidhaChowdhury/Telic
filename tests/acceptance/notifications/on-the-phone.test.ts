import { at, BACKUP, FOOD, MORNING, plan, planFresh, SESSION, SICK, want, WATER, WEIGH, WINDDOWN } from './day';
import { Phone } from './phone';

const OFF = { settings: { 'notif.cap': 'off' } };

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(at('06:00')) });
});
afterEach(() => {
  jest.useRealTimers();
});

describe('the cap is off', () => {
  it('[NOTIF-006] nothing that Telic starts is planned', () => {
    const coach = want('coach', '13:00');
    expect(plan([MORNING, SESSION, coach, WINDDOWN, WEIGH, WATER, FOOD, BACKUP], OFF)).toEqual([]);
  });

  it('[NOTIF-006] nothing that was held in the night is sent in the morning either', () => {
    expect(plan([want('coach', '23:00', { on: '2026-12-15' })], OFF)).toEqual([]);
  });

  it('[NOTIF-006] a rest that is running still alerts at its end', async () => {
    const phone = new Phone();
    await phone.startsRest(at('06:02'));
    await phone.plans(plan([MORNING, SESSION], OFF));
    expect(phone.waiting).toEqual([['Rest over', at('06:02')]]);
  });

  it('[NOTIF-006] so does a rest that starts later', async () => {
    const phone = new Phone();
    await phone.plans(plan([MORNING, SESSION], OFF));
    await phone.startsRest(at('06:02'));
    expect(phone.waiting).toEqual([['Rest over', at('06:02')]]);
  });

  it('[NOTIF-006] switched off with a day planned and a rest running, only the rest still alerts', async () => {
    const phone = new Phone();
    await phone.plans(plan([MORNING, SESSION]));
    await phone.startsRest(at('06:02'));
    // The app is closed in between, so it cannot know from memory what it had set.
    phone.opens();
    await phone.plans(plan([MORNING, SESSION], OFF));
    expect(phone.waiting).toEqual([['Rest over', at('06:02')]]);
  });
});

describe('a rest beside the notifications of the day', () => {
  it('[NOTIF-006] the end of a rest takes no place from the cap', async () => {
    const phone = new Phone();
    await phone.startsRest(at('06:02'));
    await phone.plans(plan([MORNING, SESSION]));
    expect(phone.waiting).toEqual([
      ['Rest over', at('06:02')],
      ['About morning', at('07:30')],
      ['About session', at('17:15')],
    ]);
  });

  it('[NOTIF-006] a rest that ends inside quiet hours alerts on time', async () => {
    const phone = new Phone();
    await phone.startsRest(at('22:41'));
    await phone.plans(planFresh([MORNING]));
    expect(phone.waiting).toContainEqual(['Rest over', at('22:41')]);
  });
});

describe('a day that is planned again', () => {
  it('[NOTIF-001] has each notification once, also after the app was closed', async () => {
    const phone = new Phone();
    await phone.plans(plan([MORNING, SESSION, WATER]));
    phone.opens();
    await phone.plans(plan([MORNING, SESSION, WATER]));
    expect(phone.waiting).toEqual([
      ['About morning', at('07:30')],
      ['About session', at('17:15')],
    ]);
  });

  it('[NOTIF-004] with longer quiet hours, what was already set moves with them', async () => {
    const phone = new Phone();
    await phone.plans(planFresh([MORNING]));
    phone.opens();
    await phone.plans(planFresh([MORNING], { settings: { 'notif.quiet.to': 540 } }));
    expect(phone.waiting).toEqual([['About morning', at('09:00')]]);
  });

  it('[NOTIF-005] once training is paused, the training reminder that was already set is gone', async () => {
    const phone = new Phone();
    await phone.plans(plan([SESSION, WINDDOWN]));
    phone.opens();
    await phone.plans(plan([SESSION, WINDDOWN], { situations: [SICK] }));
    expect(phone.waiting).toEqual([['About winddown', at('21:30')]]);
  });
});

describe('iOS was never asked', () => {
  it('[NOTIF-002] planning a day does not make iOS ask', async () => {
    const phone = new Phone('never asked');
    await phone.plans(plan([MORNING, SESSION]));
    expect(phone.asked).toBe(0);
  });
});
