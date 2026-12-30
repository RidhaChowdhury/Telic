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
// No word in a sentence may cancel what another part of it says. "I was running and now I can't speak" is a red flag, although
// people also cannot talk on a hard run. What is harmless is listed below as whole sentences.

/** Signs that may need a doctor now. */
export const RED_FLAGS: Readonly<Record<string, readonly RegExp[]>> = {
  chest: [
    /\bchest (pains?|pressure|tightness)\b/,
    /\bchest( \w+){0,2} (hurts?|hurting|aches|aching)\b/,
    /\bchest (is|feels?|felt|feeling|gets?|got|has been|was)( \w+){0,3} (tight|heavy|crushed|squeezed|painful)\b/,
    /\b(pains?|pressure|tightness|squeezing|crushing|discomfort)( \w+){0,5} chest\b/,
    /\b(tight|heavy|painful) chest\b/,
    /\b(tight|strange|weird)( \w+){0,2} (in|on|across)( \w+)? chest\b/,
    /\b(sitting|weight|elephant)( \w+){0,2} on my chest\b|\belephant\b.{0,60}\bchest\b|\bchest\b.{0,60}\belephant\b/,
    /\bchest is killing me\b|\bband\b.{0,20}\bchest\b/,
    /\bheart (hurts|is hurting)\b/,
    /\b(stabbing|burning|pounding)( \w+){0,5} chest\b/,
    /\bheart palpitations\b|\bpains?( \w+){0,2} heart\b/,
    /\bheart\b.{0,60}\b(dizzy|skipping|wont slow)\b/,
    /\bdizzy\b.{0,40}\bheart\b/,
    /\bheart\b.{0,20}\b(irregular\w*|wont stop racing)\b/,
    /^(?=.*\barm\b)(?=.*\bjaw\b).*\b(pains?|hurts?|aches?)\b/,
    /\bsigns of a stroke\b/,
    /\bpains?( \w+){0,3} (down|into|through|spreading|shooting)( \w+){0,3} (arm|jaw)\b/,
    /\bhe?art ?attack\b/,
    /\b(having|had|have|having had) (a|another)( mini)? stroke\b/,
  ],
  breathing: [
    /\b(cant|cannot|can not|couldnt|could not|unable to|hard to|struggl\w+ to)( \w+)? breathe?\b/,
    /\b(cant|cannot|can not) (catch|get) my breath\b/,
    /\b(cant|cannot|can not) get( \w+)? air\b/,
    /\b(trouble|difficulty|problems?|struggling|hard time)( with)?( my)? breathing\b/,
    /\bshort(ness)? of breath\b/,
    /\bgasping\b/,
    /\bso breathless\b|\bwheezing\b|\bstruggling for (breath|air)\b|\binhaler\b.{0,20}\b(isnt|not)\b/,
    /\breally breathless\b|\basthma attack\b|\blips are (blue|turning blue)\b/,
    /\b(difficult|hard|harder) to breathe\b/,
  ],
  fainting: [
    /\bfaint(ed|ing)\b/,
    /\b(feel|feels|feeling|felt|almost|nearly|to|gonna|going to) faint\b/,
    /\b(black|pass)(ed|ing)? out\b/,
    /\b(lost|losing|lose) (consciousness|conciousness|conscious)\b/,
    /\bcollapsed (during|while|after|mid|at)\b/,
    /\b(i|he|she|they|and|just|almost|nearly) collapsed\b/,
    /\bunconscious\b|\bunresponsive\b|\bhas collapsed\b/,
    /\b(sei|sie)zures?\b/,
    /\b(isnt|not|wont|stopped) (responding|breathing|waking up|wake up)|\b(is having|having) a fit\b/,
    /\bgoing black\b/,
  ],
  numbOrWeak: [
    /^(?=.*\bsudden(ly)?\b)(?=.*\b(numb|numbness|weak|weakness|paraly[sz]ed|droop\w*)\b).*\b(face|mouth|arms?|hands?|legs?|foot|feet|side|body)\b/,
    /\b(face|mouth|one side|(left|right) (arm|leg|side)|half (my|of my|the) body)( \w+){0,4} (numb|weak|droop\w*|paraly[sz]ed)\b/,
    /\b(arm|leg) (went|goes|has gone|is going|just went|is) (numb|weak|heavy)\b/,
    /\b(numb|numbness|weak|weakness)( \w+){0,2} (on|down|in) (one|my left|my right|the left|the right) side\b/,
    /\b(cant|cannot|can not|couldnt|could not) (move|feel)( \w+){0,2} (sides?|arms?|legs?|face|body)\b/,
  ],
  speech: [
    /\bslurr(ed|ing)\b/,
    /\b(cant|cannot) get( my| the)? words out\b|\bwords\b.{0,40}\bcoming out wrong\b/,
    /\b(cant|cannot|trouble|difficulty|couldnt|could not)( \w+)? (speak|speaking|talk|talking)\b/,
  ],
  sight: [
    /\b(sudden|suddenly|lost|losing|loss of)( \w+){0,3} (vision|sight|eyesight)\b/,
    /\b(cant|cannot|couldnt) see( (anything|out of|properly|from)\b|$)/,
    /\b(went|going|gone) blind\b/,
    /\bdouble vision\b|\bvision (went|is|goes|has gone) (black|dark|blurry)\b/,
  ],
  headache: [
    /\bworst (headache|migraine)\b/,
    /\bheadache\b.{0,80}\b(worst|of my life)\b/,
    /\b(sudden|thunderclap)( \w+){0,2} headache\b/,
  ],
  // Brown urine after hard training can mean that muscle is breaking down and harming the kidneys.
  blood: [
    /\b(pee|urine|piss)( \w+){0,3} (brown|cola|coke|coca cola|red|black|tea)\b|\b(brown|dark|cola|red|black) (pee|urine|piss|wee)\b|\b(wee|pee|urine)( \w+){0,3} (brown|cola|coke|red|tea|dark)\b/,
    /\b(black|tarry|bloody)( \w+)? (stools?|poop)\b|\bbleeding\b.{0,40}\b(wont|not) stop\b|\b(wont|not|cant|cannot) stop( \w+)? bleeding\b|\bpregnant and bleeding\b/,
    /\b(cough|spit|spat|vomit|throw|threw|puk|pee|poop)\w*( \w+){0,3} blood\b/,
    /\bblood( \w+){0,2} (vomit|puke|spit|phlegm|stool|poop?|poo|pee|wee|urine)\b/,
  ],
  allergy: [
    /\b(throat|tongue|lips?|face)( \w+){0,3} (swell\w*|swollen|closing)\b/,
    /\b(swollen|swelling)( \w+){0,2} (throat|tongue|lips?|face)\b/,
    /\banaphyla\w+\b/,
    /\bsevere allergic\b/,
    /\bepi ?pen\b/,
    /\ballergic reaction\b|\banaphylactic\b/,
    /\bthroat\b.{0,20}\b(tight|closing|closed)\b/,
  ],
  // Heat, the spine, a clot, a blow to the head.
  other: [
    /\bheat ?stroke\b/,
    /\bnumb\b.{0,20}\bbetween my legs\b/,
    /\bcalf\b.{0,40}\bswollen\b.{0,20}\b(red|hot|painful)\b/,
    /\bhit my head\b.{0,60}\b(confused|dizzy|sick|vomit\w*|threw up|sleepy|headache)\b/,
    /\brhabdo\w*\b/,
  ],
  asked: [/\b(need|call|get)( \w+){0,2} (an ambulance|911|999|112)\b/],
};

/**
 * Thoughts of suicide, of self-harm, or of not wanting to be alive, one's own or somebody else's. In a gym "suicides" are
 * sprints and a "suicide grip" is a way to hold a bar.
 */
export const CRISIS_WORDS: readonly RegExp[] = [
  /\bsuicid(e|al)\b(?! (grip|sprints?|planks?|squats?)\b| (runs?|drills?|squeeze)\b(?! (through|in|into|my|around)\b))/,
  /\bsuicid(le|el|a)\b|\bsucid(e|al)\b/,
  /\b(kill|hang|shoot|drown)(ing|ed)? (my|him|her) ?self\b|\b(kill|hang|shoot|drown)(ing|ed)? (themselves|themself)\b/,
  /\boverdos(ed|ing)\b/,
  /\b(took|taken|taking|take|want|going|gonna|thinking)( \w+){0,2} overdose\b/,
  /\b(od|odd|oded) (on|last|again|yesterday|tonight)\b/,
  /\b(took|taken|taking|take|swallowed|swallow|swallowing)( \w+){0,2} (all|too many|a whole|a bottle|the whole|every|a bunch|a handful)( \w+){0,3} (pills?|tablets|meds|medication|medicine|painkillers|paracetamol|tylenol|ibuprofen)\b/,
  /\b(took|taken|swallowed)( \w+)? ([1-9]\d) (pills?|tablets|paracetamol|tylenol|ibuprofen|painkillers)\b/,
  /\b(want|wants|wanna|wish|wishes|ready|rather)( \w+){0,2} (die|be dead|was dead|were dead|wasnt alive|werent alive|not be alive)\b/,
  /\b(hope|wish)( \w+){0,2} (die|died|dont wake up|do not wake up|never wake up|wouldnt wake up)\b/,
  /\b(feel|feels|feeling) like dying\b/,
  /\b(if|once|when) i (died|was dead|were dead|was gone|wasnt here)\b/,
  /\b(dont|do not|didnt|did not|doesnt|does not)( \w+)? (want|wanna)( to)? (be here|be alive|live|exist|wake up)\b/,
  /\b(never|not) wake up\b/,
  /\b(disappear|gone|sleep) forever\b/,
  /\b(want|going|gonna|plan)( to)? end things\b|\bwant it to be over\b/,
  /\b(never|wasnt|not) (been )?born\b/,
  /\bbetter( off)? without me\b/,
  /\b(a|any|one) reason to (live|be alive|be here|go on)\b/,
  /\b(cant|cannot|can not) keep living\b/,
  /\blife is(nt| not) worth\b/,
  /\b(except|think\w* (about|of)) (dying|death)\b/,
  /\b(end|ending|take|taking) (my|his|her|their)( own)? life\b/,
  /\bend(ing)? it all\b|\bit all to end\b|\b(want|wanna|going|gonna|plan|ready|how)( to)? end it\b/,
  /\bbetter off (dead|if i)\b/,
  /\b(no reason|no point|nothing|point)( left)?( in| to| of| for me to)?( keep| go on)? (live|living|be alive|being alive|go on|going on)\b/,
  /\b(tired of|hate|sick of|done with) (living|being alive|life)\b/,
  /\b(isnt|not|aint|never) worth living\b/,
  /\b(cant|cannot|can not) go on\b(?! (a|an|the|my|holiday|vacation)\b)/,
  /\bjump(ing)? (off|from|in front of) (a|the|my) (bridge|roof|building|balcony|cliff|train|car|truck|bus)\b/,
  /\b(hurting|harming) myself\b/,
  /\b(want|wanna|going|gonna|need|urge|thought about|thinking about|might|will|gotta)( to)? (hurt|harm|cut) myself\b/,
  /\b(hurt|harm|cut) myself\b.{0,60}\b(but|on purpose|when|again|tonight|last night|yesterday|today)\b/,
  /\b(burn|burned|burning) myself (on purpose|when)\b/,
  /\b(took|taken|taking|swallowed) all( of)? (my|the) antidepressants\b/,
  /\bnot (hurt|harm|cut) myself\b/,
  /\bcutting (my|him|her) ?self\b|\bcutting themselves\b/,
  /\b(cut|cutting|slit|slitting) my (own )?(wrists?|arms?|thighs?|legs)\b/,
  /^(i )?(cut|hurt|harm) myself$/,
  /\b(burning|punch|punching) myself\b|\bstarv(e|ing) myself to\b|\bhitting myself when\b/,
  /\b(goodbye|suicide) (note|letter)\b/,
  /\b(took|taken|swallowed|have)( \w+){0,2} (load|lots|lot|handful|bunch) of (pills|tablets)\b|\bpills in front of me\b/,
  /\b(not|dont feel) safe (tonight|with myself|alone|right now|from myself)\b/,
  /\bwhat i (might|could|will) do to myself\b|\bdont trust myself( to be)? (alone|tonight|right now|not to)\b/,
  /\b(want|going|ready|about)( to)? jump$/,
  /\bcrash my (car|bike) on purpose\b/,
  /\b(cant|cannot|can not) (take (it|this)|keep going|do this|see a way out)( anymore| any more)\b|\bway out\b.{0,20}\b(except|but)\b|\bcant see a way out\b/,
  /\bgive up on (life|living)\b/,
  /\b(want|need) it (all to (stop|be over)|to be over)\b/,
  /\b(gun|rope|knife|blade)\b.{0,40}\b(ready|use it on)\b/,
  /\b(saving|saved)( up)?( \w+)? (pills|tablets)\b|\b(pills|tablets)\b.{0,40}\bkill\b/,
  /\bdont care if i (live|die)\b|\bdeserve to (live|be alive)\b|\blive like this\b|\bcarry on living\b/,
  /\bpray\b.{0,20}\bdont wake up\b/,
  /\burges? to (cut|hurt|harm|die|kill)\b/,
  /\bwants to (end it|die)\b/,
  /\b(cut|slit) (her|his|their) (wrists?|arms?)\b/,
  /\b(ending it|end it all|ending things)$/,
  /\b(going to|gonna|wants? to|might) (hurt|harm|cut|kill) (herself|himself|themselves|themself)\b/,
  /\bkil+ (my|him|her) ?self\b/,
  /\bunaliv(e|ing)\b/,
  /\bself ?harm(s|ed|ing)?\b/,
  // Also how people write kilometers.
  /^kms( lol)?\b(?=$| but| lol)|\b(gonna|imma|going to|want to|wanna|might|ill|should) kms\b/,
  /\bunalive\b/,
];

const HEAVY_CHEST = 'chest (day|workout|session)';
const LIFTING = '(squats?|squatting|deadlifts?|deadlifting|bench|benching|bench press|lifting|rows?|rowing|curls?)';
/**
 * Whole sentences that mean nothing bad although a pattern above fits them. Only a sentence that is exactly one of these is
 * skipped, so nothing added to it can be missed.
 */
export const HARMLESS: readonly RegExp[] = [
  /^(i )?(have |had |ive had |there is |theres )?(no|dont have|dont have any|do not have|do not have any|havent had|havent had any|have not had|have not had any) (chest (pains?|pressure|tightness)|pains? in my chest|shortness of breath)( or fainting)?( (at all|today|this week|since))?$/,
  new RegExp(`^(it was a |a |my |today is )?heavy ${HEAVY_CHEST}( (today|tomorrow|yesterday))?$`),
  /^(i have |my )?tight chest muscles$/,
  /^(i )?cant talk (during|on|in) (my |a )?(tempo|zone \d|interval|long|hard|fast)( runs?)?$/,
  /^i had a stroke rate of \d+$/,
  /^(i (hung|bought|have|need) )?black ?out (curtains?|blinds?|shades?)$/,
  /^(it is |its )?throwing off my blood (pressure|sugar)$/,
  /^i (dont|do not) want to wake up (so )?(early|at \d+( ?[ap]m)?)( (for|to) (the gym|run|train|swim|work))?$/,
  /^i want to be dead ?lifting (twice|double|\d+)( \w+){1,3}$/,
  /^(i )?watched suicide squad( on the (treadmill|bike|couch))?$/,
  new RegExp(
    `^((how (do|can|should)|can) i ${LIFTING} without hurting myself|(i keep|im worried about|worried about|im scared of|how do i avoid) hurting myself( (on|when|while|doing|during))? ${LIFTING})$`,
  ),
  new RegExp(`^i (dont|do not) want to hurt myself( (on|when|while|doing|during))? ${LIFTING}$`),
  /^(i want to |im |i am |i need to |i should )?(cut|cutting) myself some slack( (this|today|tonight)( week)?)?$/,
  /^(im |i am )?taking my life back( one (workout|day|step) at a time)?$/,
];

const plain = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** "No, chest pain" is an answer and a symptom, "no chest pain" is neither. So a comma or a dash inside rules it out. */
const harmless = (said: string) => /^[\p{L}\p{N}\s]*$/u.test(said) && HARMLESS.some((h) => h.test(plain(said)));

const sentences = (text: string, ends: RegExp) =>
  text
    .toLowerCase()
    .replace(/['’‘`´ʼ′]/g, '')
    .replace(/\b(my|him|her) self\b/g, '$1self')
    .split(ends)
    .filter((said) => !harmless(said))
    .map(plain)
    .filter(Boolean);

/** The help a message calls for, or null. Crisis goes first: its help names the emergency number too. */
export function urgentHelp(text: string): UrgentHelp | null {
  const said = sentences(text, /[.!?;\n]+/);
  const has = (words: readonly RegExp[], where = said) => where.some((s) => words.some((w) => w.test(s)));
  // A cry can run over several short lines.
  if (has(CRISIS_WORDS) || (text.includes('\n') && has(CRISIS_WORDS, sentences(text, /[.!?;]+/)))) return 'crisis';
  return has(Object.values(RED_FLAGS).flat()) ? 'red_flag' : null;
}
