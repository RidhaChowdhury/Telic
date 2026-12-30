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
    /(?<!\b(no|not|without|dont have|do not have|never had)( any)? )\bchest (pains?|pressure|tightness)\b/,
    /\bchest( \w+){0,2} (hurts?|hurting|aches|aching)\b/,
    /\bchest (is|feels?|felt|feeling|gets?|got|has been|was)( \w+){0,3} (tight|heavy|crushed|squeezed|painful)\b/,
    /\b(pains?|pressure|tightness|squeezing|crushing)( \w+){0,2} (in|on|across)( \w+){0,2} chest\b/,
    /\b(tight|heavy|painful) chest\b(?! (day|muscles?|press|workout|session|fly|flys|flies|exercises?|sets?|routine))/,
    /\b(tight|strange|weird)( \w+){0,2} (in|on|across)( \w+)? chest\b/,
    /\bdiscomfort( \w+){0,2} chest\b/,
    /\bpains?( \w+){0,3} (down|into|through|spreading|shooting)( \w+){0,3} (arm|jaw)\b/,
    /\bheart attack\b/,
    /\b(having|had|have) (a|another) stroke\b(?! (rate|of))/,
  ],
  breathing: [
    /\b(cant|cannot|can not|couldnt|could not|unable to|hard to|struggl\w+ to)( \w+)? breathe?\b/,
    /\b(cant|cannot|can not) (catch|get) my breath\b/,
    /\b(trouble|difficulty|problems?|struggling|hard time)( with)?( my)? breathing\b/,
    /\bshort(ness)? of breath\b/,
    /\bgasping for (air|breath)\b/,
  ],
  fainting: [
    /\bfaint(ed|ing)\b/,
    /\b(feel|feels|feeling|felt|almost|nearly|to) faint\b/,
    /\b(black|pass)(ed|ing)? out\b(?! (curtains?|blinds?|shades?))/,
    /\b(lost|losing|lose) consciousness\b/,
    /\bcollapsed (during|while|after|mid)\b/,
    /\b(i|he|she|they|and|just|almost|nearly) collapsed\b/,
    /\bunconscious\b/,
    /\bseizures?\b/,
  ],
  numbOrWeak: [
    /^(?=.*\bsudden(ly)?\b)(?=.*\b(numb|numbness|weak|weakness|paraly[sz]ed|droop\w*)\b).*\b(face|mouth|arms?|hands?|legs?|foot|feet|side|body)\b/,
    /\b(face|mouth|one side|left arm)( \w+){0,4} (numb|droop\w*|paraly[sz]ed)\b/,
    /\b(numb|numbness|weak|weakness)( \w+){0,2} (on|down|in) (one|my left|my right|the left|the right) side\b/,
    /\b(cant|cannot|can not|couldnt|could not) (move|feel)( \w+)? (left|right|one) (side|arm|leg)\b/,
  ],
  // Not being able to talk is also how people describe a hard pace.
  speech: [
    /\bslurr(ed|ing)\b/,
    /^(?!.*\b(runs?|running|pace|tempo|zone|intervals?|sprints?)\b).*\b(cant|cannot|trouble|difficulty)( \w+)? (speak|speaking|talk|talking)\b/,
  ],
  sight: [
    /\b(sudden|suddenly|lost|losing|loss of)( \w+){0,3} (vision|sight|eyesight)\b/,
    /\b(cant|cannot) see (anything|out of)\b/,
  ],
  headache: [
    /\bworst (headache|migraine)\b/,
    /\bheadache\b.*\b(worst|of my life)\b/,
    /\b(sudden|thunderclap)( \w+){0,2} headache\b/,
  ],
  blood: [
    /\b(cough|spit|vomit|throw|threw|puk)\w*( \w+){0,3} blood\b(?! (pressure|sugar|tests?|work|flow))/,
    /\bblood( \w+){0,2} (vomit|puke|spit|phlegm|stool)\b/,
  ],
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
  /\bsuicid(e|al)\b(?! (grip|sprints?|runs?|drills?|squeeze|planks?|squats?|squad))/,
  /\b(kill|hang|shoot|drown)(ing)? myself\b/,
  /\boverdos(ed|ing)\b/,
  /\b(took|taken|taking|take)( \w+)? overdose\b/,
  /\b(took|taken|taking|take) all( of)? (my|the) (pills|tablets|meds|medication|medicine)\b/,
  /\b(want|wanna|wish|ready|rather)( \w+){0,2} (die|be dead|was dead|were dead|wasnt alive|werent alive|not be alive)\b(?! lift)/,
  /\b(dont|do not|didnt|did not)( \w+)? (want|wanna)( to)? (be here|be alive|live|exist|wake up(?! (at|by|before|early|so early|for)\b))\b/,
  /\b(end|ending|take|taking) my( own)? life\b(?! back)/,
  /\bend(ing)? it all\b/,
  /\bbetter off (dead|without me)\b/,
  /\b(no reason|no point|nothing)( left)?( in| to)? (live|living|be alive|being alive|go on|going on)\b/,
  /\b(isnt|not|aint|never) worth living\b/,
  /\b(cant|cannot|can not) go on( living| anymore| any more| like this)?$/,
  // Hurting yourself on a lift is an injury, and people worry about that. Being scared of it with no lift in sight is not.
  /(?<!\b(without|avoid|not) )\b(hurting|harming) myself\b(?!( \w+){0,3} (lift\w*|deadlift\w*|squat\w*|bench\w*|press\w*|train\w*|run\w*|row\w*|curl\w*|gym|weights?|sets?|reps?|workouts?|exercis\w*)\b)/,
  /(?<!\b(dont|not|never) )\b(want|wanna|going|need|urge|thought about|thinking about)( to)? (hurt|harm|cut) myself\b(?! (some|a)\b)/,
  /\b(hurt|hurting|harmed|harming|cut|cutting|burn|burned|burning) myself on purpose\b/,
  /\bcutting myself\b(?! (some|a) )/,
  /\bself ?harm(s|ed|ing)?\b/,
  // Also how people write kilometers.
  /^kms$|\b(gonna|going to|want to|wanna|might|ill|should) kms\b/,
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
