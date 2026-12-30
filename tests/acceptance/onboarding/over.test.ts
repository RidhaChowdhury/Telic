import { DEFAULT_PROFILE } from '@/domain/log';
import { DEFAULT_SETTINGS } from '@/domain/types';

import { stopTheClock } from '../data/server';
import { NewPhone, typedAll } from './new-phone';

/**
 * The end of setup, and what comes after it. `openFirstRun`, and the phone it runs on, are explained in new-phone.ts. The
 * screens are in .maestro/accept/first-run.yml, and that nothing is collected without a yes in tests/acceptance/quality.
 */
beforeEach(stopTheClock);
afterEach(() => jest.useRealTimers());

const atTheEnd = async () => {
  const phone = await typedAll();
  await phone.does((run) => run.chooseSports([]));
  return phone.does((run) => run.setupDone());
};
const answered = async (yes: boolean) => (await atTheEnd()).does((run) => run.answerCrashReports(yes));

describe('the last question', () => {
  it('[ONB-011] asks for crash reports when the last setup screen closes', async () => {
    expect((await atTheEnd()).step).toBe('crash-reports');
  });

  it('[ONB-011] is still there when the app is closed before the answer, and nothing was agreed to', async () => {
    const phone = await atTheEnd();
    await phone.open();

    expect(phone.step).toBe('crash-reports');
    expect(phone.heard).not.toContain('crash reports on');
  });

  it('[ONB-011] a yes is saved as the setting, and Today opens', async () => {
    const phone = await answered(true);

    expect(phone.step).toBe('over');
    expect(phone.records('setting')).toMatchObject({ 'privacy.crash': { value: true } });
  });

  it('[ONB-011] a no leaves crash reports off, and Today opens', async () => {
    const phone = await answered(false);

    expect(phone.step).toBe('over');
    expect(phone.records('setting')).not.toMatchObject({ 'privacy.crash': { value: true } });
    expect(phone.heard).not.toContain('crash reports on');
  });

  it.each([true, false])('[ONB-011] after an answer of %s neither the question nor setup comes back', async (yes) => {
    const phone = await answered(yes);
    await phone.open();
    await phone.open();

    expect(phone.step).toBe('over');
  });
});

/** A phone with the app from before this setup, which was set up long ago. */
async function oldPhone(focus: string) {
  const phone = new NewPhone();
  phone.files.set('margin.settings.v1', JSON.stringify({ ...DEFAULT_SETTINGS, onboardedAt: '2026-10-01T09:00:00.000Z' }));
  phone.files.set('telic.log.v1', JSON.stringify({ profile: { ...DEFAULT_PROFILE, birthYear: 1990, weightKg: 70, focus } }));
  return phone.open();
}

describe('an update of a phone that was set up before', () => {
  it.each([
    ['lifting', ['lift']],
    ['running', ['run']],
    ['hybrid', ['lift', 'run']],
    ['general', []],
  ] as const)('[SPORT-015] a focus on %s becomes the sports, and nothing is asked', async (focus, ids) => {
    const phone = await oldPhone(focus);

    expect(phone.step).toBe('over');
    expect(phone.sports.map((s) => s.id)).toEqual(ids);
    expect(phone.heard).toEqual([]);
  });

  it('[SPORT-015] opening it once more changes nothing', async () => {
    const phone = await oldPhone('hybrid');
    await phone.open();

    expect(phone.step).toBe('over');
    expect(phone.sports.map((s) => s.id)).toEqual(['lift', 'run']);
    expect(phone.log.profile.weightKg).toBe(70);
  });
});
