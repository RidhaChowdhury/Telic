import { stopTheClock } from '../data/server';
import { atHealth, atTheDate, BORN, newPhone, NewPhone } from './new-phone';

/**
 * Before somebody has said that they are 18. `openFirstRun`, and the phone it runs on, are explained in new-phone.ts.
 * What Apple itself asks where the law applies can only be seen on a real iPhone: docs/build/PHONE_CHECKS.md.
 */
beforeEach(stopTheClock);
afterEach(() => jest.useRealTimers());

/** Where Apple's age range has to be asked for, with this answer. */
const whereTheLawApplies = async (says: NewPhone['apple']['says']) => {
  const phone = new NewPhone();
  phone.apple = { law: true, says };
  await phone.open();
  return phone.does((run) => run.start());
};

describe('nothing is asked, sent or made before a birth date of 18 or over', () => {
  it('[ONB-015] opening the app for the first time asks and sends nothing', async () => {
    const phone = await newPhone();

    expect(phone.step).toBe('welcome');
    expect(phone.heard).toEqual([]);
  });

  it('[ONB-015] nor does Continue on Welcome', async () => {
    const phone = await atTheDate();

    expect(phone.step).toBe('age');
    expect(phone.heard).toEqual([]);
  });

  it('[ONB-015] nor does a date that is refused', async () => {
    const phone = await atTheDate();
    await phone.does((run) => run.born({ month: '02', day: '30', year: '1990' }));

    expect(phone.step).toBe('age');
    expect(phone.heard).toEqual([]);
  });

  it('[ONB-015] nor does a date under 18', async () => {
    const phone = await atTheDate();
    await phone.does((run) => run.born({ month: '05', day: '05', year: '2012' }));

    expect(phone.heard).toEqual([]);
  });

  it('[ONB-015] nor does opening the app again before the question is answered', async () => {
    const phone = await atTheDate();
    await phone.open();

    expect(phone.heard).toEqual([]);
  });

  it('[ONB-015] nothing that could name this phone is kept', async () => {
    const phone = await atTheDate();

    expect([...phone.secrets.keys()]).toEqual([]);
  });

  it('[ONB-015] the steps after it cannot be reached before it', async () => {
    const phone = await atTheDate();
    await phone.does((run) => run.connectHealth());

    expect(phone.step).toBe('age');
    expect(phone.heard).toEqual([]);
  });

  it('[ONB-015] a birth date of 18 or over goes on to Apple Health, which is not asked before Continue', async () => {
    const phone = await atHealth();

    expect(phone.step).toBe('health');
    expect(phone.heard).not.toContain('Apple Health sheet');
  });
});

describe("Apple's age range, where the law applies", () => {
  it('[ONB-014] under 18 gets the stop screen before the birth date is asked', async () => {
    const phone = await whereTheLawApplies([13, 17]);

    expect(phone.step).toBe('stopped');
    expect(phone.heard).toEqual(['age range']);
  });

  it.each<[string, NewPhone['apple']['says']]>([
    ['18 or over', [18, null]],
    ['nothing, because the person declined', 'declined'],
    ['an error', 'error'],
    ['a range without ends', [null, null]],
  ])('[ONB-014] %s goes on to the question', async (_, says) => {
    expect((await whereTheLawApplies(says)).step).toBe('age');
  });

  it('[ONB-014] 18 or over from Apple does not stand in for the birth date', async () => {
    const phone = await whereTheLawApplies([18, null]);
    await phone.does((run) => run.born({ ...BORN, year: '2012' }));

    expect(phone.step).toBe('stopped');
  });

  it('[ONB-014] is not asked for where the law does not apply', async () => {
    const phone = new NewPhone();
    phone.apple = { law: false, says: [13, 17] };
    await phone.open();
    await phone.does((run) => run.start());

    expect(phone.step).toBe('age');
    expect(phone.heard).toEqual([]);
  });
});
