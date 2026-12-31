import { shortDay, startOfDay } from '../dates';

describe('shortDay', () => {
  it('names the day', () => {
    expect(shortDay('2026-12-16')).toBe('Wed, Dec 16');
    expect(shortDay('2028-02-29')).toBe('Tue, Feb 29');
    expect(shortDay('2027-01-01')).toBe('Fri, Jan 1');
  });

  it('says what the phone itself says about each day of a year, also when the clocks change', () => {
    for (let n = 1; n <= 365; n++) {
      const day = new Date(2027, 0, n);
      const key = `2027-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
      expect(shortDay(key)).toBe(
        startOfDay(key).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
      );
    }
  });

  it('makes no formatter for a day, so a chart with many bars stays quick', () => {
    const made = jest.spyOn(Intl, 'DateTimeFormat');
    const asked = jest.spyOn(Date.prototype, 'toLocaleDateString');
    for (let n = 1; n <= 28; n++) shortDay(`2027-01-${String(n).padStart(2, '0')}`);
    expect(made).not.toHaveBeenCalled();
    expect(asked).not.toHaveBeenCalled();
    made.mockRestore();
    asked.mockRestore();
  });
});
