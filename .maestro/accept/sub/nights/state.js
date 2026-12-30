/* global STATE, output -- from Maestro */
// Writes output.nights: 45 made-up nights of one person, this morning first, for sub/nights/nights.swift.
// One night is ago/hrv/heart/asleep/kind: days ago, HRV in ms, resting heart rate in bpm, minutes asleep, and
// whether the sleep has stages, no stages or was not recorded (stages, plain, none).
// Usual is 52 ms, 55 bpm and 8 hours, so by docs/scoring.md the usual score is 72.
//
// This morning never has more than 6h 02m of sleep: a walk just after midnight still has a whole night behind it.
const TODAY = {
  low: [39, 60, 362, 'stages'],
  'no-stages': [39, 60, 362, 'plain'],
  'no-sleep': [39, 60, 0, 'none'],
  days: [39, 60, 362, 'stages'],
  // Worked out with docs/scoring.md. Each is within 0.1 of the whole number.
  'score-44': [52, 59, 353, 'stages'],
  'score-45': [52, 58, 345, 'stages'],
  'score-75': [85, 54, 342, 'stages'],
};
if (!TODAY[STATE]) throw new Error('No made-up nights are called ' + STATE);

const nights = [];
for (let ago = 0; ago < 45; ago++) {
  let night = [52, 55, 480, 'stages'];
  // Every one of the last 13 days is different in all three, and none is like today.
  if (STATE === 'days' && ago <= 13) night = [45 + ago, 60 - ago, 480 - 5 * ago, 'stages'];
  // One short night this week, so that "0h 00m" is nowhere a true answer to how short the week was.
  if (STATE === 'no-sleep' && ago === 2) night = [52, 55, 420, 'stages'];
  if (ago === 0) night = TODAY[STATE];
  nights.push([ago].concat(night).join('/'));
}
output.nights = nights.join(',');
