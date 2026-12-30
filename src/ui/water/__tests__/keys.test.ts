import type { KeypadKey } from '@/ui/kit';

import { press } from '../keys';

const typed = (keys: KeypadKey[], from = '') => keys.reduce(press, from);

describe('the keypad on the water sheet', () => {
  it('writes an amount with one decimal and no more', () => {
    expect(typed(['1', '2', '.', '5', '7', '.'])).toBe('12.5');
  });

  it('starts a decimal with a zero, and drops a zero in front', () => {
    expect(typed(['.', '5'])).toBe('0.5');
    expect(typed(['0', '8'])).toBe('8');
  });

  it('deletes one at a time, and stays empty', () => {
    expect(typed(['delete', 'delete', 'delete'], '16')).toBe('');
  });

  it('stops at five characters', () => {
    expect(typed(['1', '2', '3', '4', '5', '6'])).toBe('12345');
    expect(typed(['1', '5', '9', '.', '9'])).toBe('159.9');
  });
});
