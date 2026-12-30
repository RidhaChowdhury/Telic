import { stepKeys } from '@/domain/lifting';

import { EDGES, ROWS, type Row } from './step-rules';

const answer = ([, q]: Row) => {
  const { down, up, forward, words } = stepKeys(q);
  return { minus: down?.by ?? null, plus: up?.by ?? null, ring: forward, words };
};

describe('the two keys beside the weight, as in the table One-Load-Rules', () => {
  it('[LIFT-014] has all 26 rows', () => expect(ROWS).toHaveLength(26));

  it.each(ROWS)('[LIFT-014] %s', (...row) => {
    const [, , minus, plus, ring, words] = row;
    expect(answer(row)).toEqual({ minus, plus, ring, words });
  });
});

describe('the edges of that table', () => {
  it.each(EDGES)('[LIFT-014] %s', (...row) => {
    const [, , minus, plus, ring, words] = row;
    expect(answer(row)).toEqual({ minus, plus, ring, words });
  });
});
