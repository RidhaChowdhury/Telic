/**
 * Names of USDA's rows. A row keeps USDA's own full description: only everyday.mjs gives a food another name. Nothing
 * here may take a word away that changes the numbers.
 */

/** USDA's description with its abbreviations written out and its note to schools left out. */
export function tidy(text) {
  const name = text
    .replace(/\(Includes foods for USDA's Food Distribution Program\)/, '')
    .replace(/\bNS as to ([^,;()]+)/g, '$1 not specified')
    .replace(/\bNFS\b/g, 'not further specified')
    .replace(/\s+/g, ' ')
    .replace(/ (?=[,;])/g, '')
    .trim();
  return name[0].toUpperCase() + name.slice(1);
}

/**
 * What a cook adds, as USDA's list of ingredients has it (`put`) and as a description says it (`said`). Butter oil is
 * not counted: with it the survey sets how much fat a dairy food has.
 */
const ADDED = {
  coating: { put: /breading|batter\b|battered|breaded/i, said: /breaded|breading|batter|coated|nuggets|tempura/i },
  fat: {
    put: /^(oils?\b|table fat|vegetable oil|olive oil|industrial oil|animal fat|fat,|butter,|margarine|shortening|lard)|(?<!pan-)\bfried\b|\boil-(roasted|popped)\b|\b(in|vinegar and) oil\b|\bbuttered\b/i,
    said: /fried|\bfries\b|sauteed|\boil\b|margarine|shortening|\blard\b|drippings|fat added|no added fat|with (added )?(butter|fat)|^butter\b/i,
  },
  sugar: {
    // "Heavy syrup", a glaze and jelly are sugar as well. "No sugar" and "sugar free" are not.
    put: /^(sugars?,|honey\b)|\bsyrups?\b|(?<!un)sweetened|\b(glazed|frosted|brown sugar)\b|\b(jelly|jellies|jams)\b(?!.*(no sugar|sugar free))/i,
    said: /(?<!un)sweetened|(?<!no )sugar(?! free)|syrup|honey|candied|glazed|frosted|sweetener|^jell(y|ies)\b/i,
  },
};

/** What was added to a row by its ingredients, and by theirs when they are rows of the survey too. */
export function additions(row, byText, seen = new Set()) {
  const found = new Set();
  if (seen.has(row)) return found;
  seen.add(row);
  for (const one of row.madeOf) {
    for (const [what, { put }] of Object.entries(ADDED)) if (put.test(one)) found.add(what);
    const other = byText.get(one);
    if (other) for (const what of additions(other, byText, seen)) found.add(what);
  }
  return found;
}

/** The name, with what was added that it does not say yet. */
export function saying(name, added) {
  const missing = Object.keys(ADDED).filter((what) => added.has(what) && !ADDED[what].said.test(name));
  return missing.length ? `${name}, made with added ${missing.join(', ').replace(/, (?=[a-z]+$)/, ' and ')}` : name;
}

/**
 * Words that change the numbers: how a description has them, and in what other way a name may say them. Whoever
 * renames a row has to keep every one of them.
 */
export const KEEPS = {
  canned: [/\bcanned\b/i],
  coated: [/\b(breaded|battered|batter|coated|added coating)\b/i],
  fried: [/\bfried\b|\bfries\b/i],
  'with added fat': [
    /(?<!no )\b(fat added|added [a-z, ]*fat)\b|\bwith (added )?(oil|butter|margarine|fat)\b/i,
    /\bwith [a-z ]*(oil|butter|margarine)\b|\bfried\b|\bfries\b/i,
  ],
  'in oil': [/\bin oil\b/i],
  sweetened: [/(?<!un)sweetened|(?<!no )(sugar added|added [a-z, ]*sugar)\b|syrup/i],
  unsweetened: [/\bunsweetened\b/i],
  dried: [/(?<!from )\bdried\b|dehydrated|\bdry\b(?![ -](heat|roasted))|\bpowder\b/i],
  restaurant: [/\brestaurants?\b|\bfast[- ]foods?\b/i],
  'less fat': [/low ?fat|reduced fat|nonfat|fat[- ]free|\bskim\b|(?<!tuna, )\blight\b(?! meat)/i, /\b[12]%/],
  smoked: [/\bsmoked\b/i],
  pickled: [/\bpickled\b/i],
  raw: [/(?<!from )\b(raw|uncooked|unprepared)\b/i, /\b(dry|dried)\b/i],
  cooked: [
    /(?<!un)cooked|\b(baked|broiled|roasted|grilled|boiled|steamed|braised|stewed|simmered|poached|microwaved|toasted)\b/i,
    /\bfried\b/i,
  ],
  'with skin': [/(?<!no )skin eaten|meat and skin|with skin|flesh and skin/i],
  'without skin': [/skinless|skin not eaten|meat only|without skin|peel not eaten/i, /\bno skin\b/i],
  'not specified': [/\bNFS\b|\bNS as to\b|not (further )?specified/i],
};

/** The words of KEEPS that a description has. */
export const kept = (text) => Object.keys(KEEPS).filter((word) => KEEPS[word][0].test(text));
/** Those of them that a name does not say. */
export const lost = (name, words) => words.filter((word) => !KEEPS[word].some((way) => way.test(name)));
