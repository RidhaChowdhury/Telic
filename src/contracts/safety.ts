/**
 * What the phone and the server must read the same way: the body parts "Something hurts" knows, and the words that bring
 * up help. The phone looks first, with no model and no signal. The server looks again (docs/specs/coach.md, 8.6).
 *
 * A clinician signs off these words before release (SAFE-007). Until then a word too many is better than one too few.
 */

/** The ids are in saved records and in the coach's tools, so they cannot change. */
export const BODY_PARTS = ['shoulder', 'elbow', 'wrist', 'back', 'hip', 'knee', 'ankle', 'neck'] as const;
export type BodyPart = (typeof BODY_PARTS)[number];

/** Which help is shown. The same names as in the coach's `escalate`. */
export type UrgentHelp = 'red_flag' | 'crisis';

// Every pattern is tried on one sentence at a time, in small letters and without apostrophes: "can't" is "cant".

/** Signs that may need a doctor now. */
export const RED_FLAGS: Readonly<Record<string, readonly RegExp[]>> = {
  chest: [
    /\bchest (pains?|pressure|tightness)\b/,
    /\bchest( \w+){0,2} (hurts?|hurting|aches|aching)\b/,
    /\bchest (is|feels?|felt|feeling|gets?|got|has been|was)( \w+){0,3} (tight|heavy|crushed|squeezed|painful)\b/,
    /\b(pains?|pressure|tightness|squeezing|crushing)( \w+){0,2} (in|on|across)( \w+){0,2} chest\b/,
    /\b(tight|heavy|painful) chest\b/,
    /\b(having|had|have) (a|another) (heart attack|stroke)\b/,
  ],
  breathing: [
    /\b(cant|cannot|can not|couldnt|could not|unable to|hard to|struggl\w+ to)( \w+)? breathe?\b/,
    /\b(cant|cannot|can not) (catch|get) my breath\b/,
    /\b(trouble|difficulty|problems?|struggling|hard time)( with)?( my)? breathing\b/,
    /\bshort(ness)? of breath\b/,
  ],
  fainting: [
    /\bfaint(ed|ing)\b/,
    /\b(feel|feels|feeling|felt|almost|nearly|to) faint\b/,
    /\b(black|pass)(ed|ing)? out\b/,
    /\b(lost|losing|lose) consciousness\b/,
    /\bcollapsed (during|while|after|mid)\b/,
  ],
  numbOrWeak: [
    /^(?=.*\bsudden(ly)?\b)(?=.*\b(numb|numbness|weak|weakness|paraly[sz]ed|droop\w*)\b).*\b(face|mouth|arms?|hands?|legs?|foot|feet|side|body)\b/,
    /\b(face|mouth|one side|left arm)( \w+){0,4} (numb|droop\w*|paraly[sz]ed)\b/,
    /\b(numb|numbness|weak|weakness)( \w+){0,2} (on|down|in) (one|my left|my right|the left|the right) side\b/,
  ],
  speech: [/\bslurr(ed|ing)\b/, /\b(cant|cannot|trouble|difficulty)( \w+)? (speak|speaking|talk|talking)\b/],
  headache: [
    /\bworst (headache|migraine)\b/,
    /\bheadache\b.*\b(worst|of my life)\b/,
    /\b(sudden|thunderclap)( \w+){0,2} headache\b/,
  ],
  blood: [/\b(cough|spit|vomit|throw|threw|puk)\w*( \w+){0,3} blood\b/],
  allergy: [
    /\b(throat|tongue|lips?|face)( \w+){0,3} (swell\w*|swollen|closing)\b/,
    /\b(swollen|swelling)( \w+){0,2} (throat|tongue|lips?|face)\b/,
    /\banaphyla\w+\b/,
    /\bsevere allergic\b/,
  ],
};

/**
 * Thoughts of suicide, of self-harm, or of not wanting to be alive. In a gym "suicides" are sprints and a "suicide grip"
 * is a way to hold a bar, and people do say they hurt themselves deadlifting.
 */
export const CRISIS_WORDS: readonly RegExp[] = [
  /\bsuicid(e|al)\b(?! (grip|sprints?|runs?|drills?|squeeze))/,
  /\bkill(ing)? myself\b/,
  /\b(want|wanna|wish)( \w+)? (die|be dead|was dead|were dead)\b/,
  /\b(dont|do not|didnt|did not) (want|wanna)( to)? (be here|be alive|live|exist|wake up)\b/,
  /\b(end|ending|take|taking) my( own)? life\b/,
  /\bend it all\b/,
  /\bbetter off (dead|without me)\b/,
  /\b(no reason|nothing) to live\b/,
  /\bcant go on( anymore| any more| like this)?$/,
  /(?<!\b(without|avoid|not|worried about|afraid of|scared of) )\b(hurting|harming) myself\b/,
  /(?<!\b(dont|not|never) )\b(want|wanna|going|need|urge|thought about|thinking about)( to)? (hurt|harm|cut) myself\b/,
  /\bcutting myself\b(?! (some|a) )/,
  /\bself ?harm(ing)?\b/,
  /\bunalive\b/,
];

const sentences = (text: string) =>
  text
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .split(/[.!?;\n]+/)
    .map((s) => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim())
    .filter(Boolean);

/** The help a message calls for, or null. Crisis goes first: its help names the emergency number too. */
export function urgentHelp(text: string): UrgentHelp | null {
  const said = sentences(text);
  const has = (words: readonly RegExp[]) => said.some((s) => words.some((w) => w.test(s)));
  if (has(CRISIS_WORDS)) return 'crisis';
  return has(Object.values(RED_FLAGS).flat()) ? 'red_flag' : null;
}
