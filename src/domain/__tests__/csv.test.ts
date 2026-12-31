import { toCsv } from '@/domain/csv';

const second = (row: object) => toCsv([row]).split('\r\n').slice(1).join('\r\n');

describe('toCsv', () => {
  it.each(['=HYPERLINK("https://example.com","Oats")', '+1+1', '-1+1', '@SUM(A1)', ' =1+1', '\t=1+1', '\r=1+1', '\n=1+1'])(
    'writes %j as text, which a spreadsheet does not run',
    (name) => {
      expect(second({ name }).replace(/^"/, '').startsWith("'")).toBe(true);
    },
  );

  it('does the same for the name of a column', () => {
    expect(toCsv([{ '=1+1': 'a' }]).startsWith("'=1+1")).toBe(true);
  });

  it('keeps numbers as numbers, also below zero', () => {
    expect(second({ change: -1.5, kcal: 120 })).toBe('-1.5,120');
  });

  it('leaves ordinary words, days and times alone', () => {
    expect(second({ name: 'Half-fat milk', day: '2026-12-31', at: '2026-12-31T05:59:00.000Z' })).toBe(
      'Half-fat milk,2026-12-31,2026-12-31T05:59:00.000Z',
    );
  });

  it('still doubles a quote and wraps a comma', () => {
    expect(second({ name: 'Oats, "rolled"' })).toBe('"Oats, ""rolled"""');
  });
});
