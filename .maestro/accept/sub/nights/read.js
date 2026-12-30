/* global output -- from Maestro */
// Understands what the page says. Reads output.scoreText, scaleText, hrvText, sleepText and heartText, as they were
// copied from the page, and writes:
//   output.score                   the score
//   output.scaleSays               'score and usual' when the scale's spoken sentence has both numbers
//   output.hrv, .sleep, .heart     the value: ms, minutes asleep, bpm
//   output.hrvPoints and so on     the points, with their sign
// Any order of words will do, a real minus or a hyphen, "6h 02m" or "6 hours 2 minutes", "39 ms" or "39 milliseconds".
// A thing that is not there is null.
const number = (found) => (found ? Number(found[1]) : null);

output.score = number(/([0-9]+)/.exec(output.scoreText || ''));
const scale = output.scaleText || '';
output.scaleSays =
  new RegExp('(^|[^0-9])' + output.score + '([^0-9]|$)').test(scale.replace(/usual[^0-9]*[0-9]+/i, '')) &&
  /usual[^0-9]*72([^0-9]|$)/i.test(scale)
    ? 'score and usual'
    : scale;

const TIME = /([0-9]+) ?h(?:ours?)?,? ?(?:([0-9]+) ?m(?:in(?:utes?)?)?)?/i;
const BEATS = /([0-9]+) ?(?:bpm|beats(?: per minute| a minute)?)/i;
const MS = /([0-9]+) ?(?:ms|milliseconds)/i;

function reason(text, unit) {
  // What it is measured against says nothing about last night.
  let left = (text || '').replace(new RegExp('(?:usual(?:ly)?|of|target)[^0-9]*' + unit.source, 'ig'), ' ');
  const found = unit.exec(left);
  left = left.replace(unit, ' ');
  const points = /(minus |plus |down |up |[-+\u2212\u2013] ?)?([0-9]+)(?: points?)?( (?:under|below|less|fewer|off|down))?/i.exec(
    left,
  );
  const down = points && (/minus|down|[-\u2212\u2013]/i.test(points[1] || '') || points[3]);
  return {
    value: found && (unit === TIME ? 60 * Number(found[1]) + Number(found[2] || 0) : Number(found[1])),
    points: points && (down ? -1 : 1) * Number(points[2]),
  };
}
const hrv = reason(output.hrvText, MS);
const sleep = reason(output.sleepText, TIME);
const heart = reason(output.heartText, BEATS);
output.hrv = hrv.value;
output.sleep = sleep.value;
output.heart = heart.value;
output.hrvPoints = hrv.points;
output.sleepPoints = sleep.points;
output.heartPoints = heart.points;
console.log(JSON.stringify({ score: output.score, scale: output.scaleSays, hrv: hrv, sleep: sleep, heart: heart }));
