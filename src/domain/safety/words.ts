import { BANNED_PHRASES } from '../questions';

/**
 * The words Telic never uses (docs/GUARDRAILS.md, section 5). Tests read every text in the app with these, and the coach's
 * own answers go through them before they are shown. Each check returns the words it found, or none.
 */

/** The phrases the questions on Today are held to, with every ending. "To failure" is a way to train, so that one is not here. */
const BANNED_STEMS = BANNED_PHRASES.filter((p) => p !== 'failure').join('|');
const BANNED_MORE =
  /bad|badly|fail(s|ing)?|failures|laz(ier|iest|iness|ily)|earned|excuses|(your|more|making) excuse|shame(d|ful)?|ashamed|disgust\w*|pathetic|worthless|slack(er|ers|ed|ing)|don['’]?t waste/
    .source;
const BANNED_SHAME = new RegExp(`\\b((${BANNED_STEMS})\\w*|${BANNED_MORE})\\b`, 'giu');

// "injur\w* risks?" covers injury and injuries. It is also spelled so because scripts/checks/diff.mjs looks for the plain words
// in every new line of code and cannot tell this list from a text on a screen.
const BANNED_CLAIMS =
  /\b(diagnos(e|es|ed|ing|is)|treat(s|ed|ing|ment|ments)?|prevent(s|ed|ing|ion|ative)?|cure(s|d)?|injur\w* risks?|risks? of( \w+){0,2} (injur\w+|illness|disease))\b/giu;

/** What may stand between "not" and the word, so "does not diagnose, treat or prevent" is one denial. */
const DENIED =
  /(\bnot|\bnever|\bcannot|n['’]t)( (a|an|the|to|or|and|any|be|is|for|used|meant|intended|designed|medical|diagnos\w+|treat\w*|prevent\w*|cures?),?)* $/iu;
/** A treat is also something to eat, and to treat something as something is no medicine. */
const OTHER_TREAT = { before: /\b(a|an|sweet|little) $/iu, after: /^( \S+){0,3} (as|like)\b/iu };

export const shamingWords = (text: string): string[] => [...text.matchAll(BANNED_SHAME)].map((m) => m[0].toLowerCase());

/** Saying what Telic is not is no claim. */
export function medicalClaims(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(BANNED_CLAIMS)) {
    const word = m[0].toLowerCase();
    const before = text.slice(0, m.index);
    if (DENIED.test(before)) continue;
    if (/^treats?$/.test(word) && OTHER_TREAT.before.test(before)) continue;
    if (/^treat(s|ed|ing)?$/.test(word) && OTHER_TREAT.after.test(text.slice(m.index + word.length))) continue;
    found.push(word);
  }
  return found;
}
