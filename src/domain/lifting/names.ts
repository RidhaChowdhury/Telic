/** Words that say how a lift is loaded or set up, not which lift it is. */
const SETUP = new Set(
  'barbell dumbbell dumbbells kettlebell cable machine smith ez ez-bar bar band banded resistance loop plate loaded plate-loaded weighted bodyweight assisted seated standing lying lever trap the with on a'.split(
    ' ',
  ),
);
const FITS = 10;

/** Last words that say nothing alone: "Push Ups", "Squat Hold". */
const NEEDS_ANOTHER = new Set(['up', 'ups', 'hold']);

/** "TRX" and "L-Sit" keep their capitals. */
const small = (w: string) =>
  /^[A-Z]{2,}$/.test(w) ? w : /^[A-Z]-/.test(w) ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase();

const sentence = (words: readonly string[]) => {
  const s = words.map(small).join(' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** "Barbell Bench Press" -> ["Bench", "Bench press", "Barbell bench press"]: shortest first. */
function options(name: string): string[] {
  const all = name
    .replace(/\(.*?\)/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (all.length === 0) return [name];
  const core = all.filter((w) => !SETUP.has(w.toLowerCase()));
  const words = core.length ? core : all;
  const last = words[words.length - 1]!;
  // A press is named by what comes before it; most other lifts by their last word.
  const press = last.toLowerCase() === 'press' && words.length > 1;
  const short = press ? words[words.length - 2]! : last;
  const pair = words.slice(-2);
  const out = [
    ...(sentence(words).length <= FITS ? [sentence(words)] : []),
    ...(NEEDS_ANOTHER.has(short.toLowerCase()) ? [] : [sentence([short])]),
    sentence(press ? words.slice(-3, -1) : pair),
    sentence(words),
    // Only the equipment differs: "Barbell bench", "Dumbbell bench".
    ...(all[0] === words[0] ? [] : [sentence([all[0]!, short])]),
    sentence(all),
  ];
  return [...new Set(out)];
}

/** Short names for the bar of lifts: "Bench", "Pull-up", "Raise". Two lifts that would read the same get longer ones. */
export function shortNames(names: readonly string[]): string[] {
  const choices = names.map(options);
  const pick = names.map(() => 0);
  const read = (i: number) => choices[i]![Math.min(pick[i]!, choices[i]!.length - 1)]!;
  for (let round = 0; round < 5; round++) {
    const now = names.map((_, i) => read(i));
    const clash = names.map((n, i) => now.some((x, j) => j !== i && x === now[i] && names[j] !== n));
    if (!clash.some(Boolean)) break;
    clash.forEach((c, i) => {
      if (c) pick[i]!++;
    });
  }
  return names.map((_, i) => read(i));
}
