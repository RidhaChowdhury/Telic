import type { KeypadKey } from '@/ui/kit';

/** Room for 99999 and for 159.9. Longer than any amount that could be meant. */
const LONGEST = 5;

/** What the field says after a key: one decimal sign, one figure after it, no zeros in front. */
export function press(text: string, key: KeypadKey): string {
  if (key === 'delete') return text.slice(0, -1);
  if (key === '.') return text.includes('.') ? text : `${text || '0'}.`;
  if (/\.\d$/.test(text)) return text;
  const next = text === '0' ? key : text + key;
  return next.length > LONGEST ? text : next;
}
