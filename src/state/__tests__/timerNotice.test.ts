import { getTimerNoticeState, setTimerNoticeState, timerNoticeText } from '../useTimerNotice';

describe('timer notice', () => {
  it('says nothing when all is well', () => {
    expect(timerNoticeText({ alertsOff: false, countdownOff: false })).toBeNull();
  });

  it('names what is off', () => {
    expect(timerNoticeText({ alertsOff: true, countdownOff: false })).toBe(
      'Rest alerts are off. Turn them on in iPhone Settings.',
    );
    expect(timerNoticeText({ alertsOff: false, countdownOff: true })).toBe('Lock Screen countdown is off in iPhone Settings.');
    expect(timerNoticeText({ alertsOff: true, countdownOff: true })).toContain('Rest alerts and the Lock Screen countdown');
  });

  it('keeps the same state object when nothing changed', () => {
    setTimerNoticeState({ alertsOff: true, countdownOff: false });
    const before = getTimerNoticeState();
    setTimerNoticeState({ alertsOff: true, countdownOff: false });
    expect(getTimerNoticeState()).toBe(before);
  });
});
