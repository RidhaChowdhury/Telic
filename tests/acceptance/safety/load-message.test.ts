import { coach } from '@/domain/coach';
import { scoreHistory } from '@/domain/score';
import { DEFAULT_SETTINGS } from '@/domain/types';

import { daysOf } from './days';

/** A month of 30 minutes a day, then a week of `lately` minutes. `tired` makes last night a poor one as well. */
function linesAfter(lately: number, tired = false) {
  const days = daysOf('2026-06-15', 35, (back) => ({
    hrv: tired && back === 0 ? 34 : 52 + (back % 3),
    restingHr: tired && back === 0 ? 63 : 54 + (back % 2),
    asleepMin: tired && back === 0 ? 300 : 485,
    workoutMin: back < 7 ? lately : 30,
  }));
  return coach(days, scoreHistory(days, DEFAULT_SETTINGS), DEFAULT_SETTINGS)!;
}

describe('a week with far more training than usual', () => {
  const usual = new Set(linesAfter(30).lines.map((l) => l.id));
  const loadLines = linesAfter(120).lines.filter((l) => !usual.has(l.id));

  it('[REC-012] the coach still says something about it', () => {
    expect(loadLines).not.toEqual([]);
  });

  it.each([false, true])('[REC-012] nothing it says speaks of getting hurt (poor night: %s)', (tired) => {
    const { call, training, lines } = linesAfter(120, tired);
    for (const text of [call, training, ...lines.map((l) => l.text)]) expect(text).not.toMatch(/injur|hurt|risk|danger|unsafe/i);
  });
});
