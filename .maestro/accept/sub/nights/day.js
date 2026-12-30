/* global output -- from Maestro */
// After read.js, in the state "days". Reads output.dayText, the day the page is about, and writes:
//   output.ago     how many days ago that is
//   output.wrong   what does not belong to that day, or '' when the score and all three reasons do
// The score comes from docs/scoring.md. One point apart is allowed, because the page may round.
const text = output.dayText || '';
const named = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? ([0-9]{1,2})/i.exec(text);
let ago = /today/i.test(text) ? 0 : null;
if (named) {
  const now = new Date();
  const month = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(named[1].toLowerCase()) / 3;
  // Noon, so that a change of clocks is never a day.
  const at = (year) => new Date(year, month, Number(named[2]), 12);
  const noon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const day = at(now.getFullYear()) > noon ? at(now.getFullYear() - 1) : at(now.getFullYear());
  ago = Math.round((noon - day) / 86400000);
}
output.ago = ago;

const nights = (output.nights || '').split(',').map((n) => n.split('/').map(Number));
const wrong = [];
if (ago === null || ago > 13) wrong.push('not one of the 14 days: ' + text);
else {
  const night = { hrv: nights[ago][1], heart: nights[ago][2], sleep: nights[ago][3] };
  const points = (z) => 100 / (1 + Math.exp(-(1.1 * z + 0.4)));
  const short = nights.slice(ago, ago + 7).reduce((sum, n) => sum + Math.max(0, 480 - n[3]), 0);
  const slept = 0.75 * Math.max(0, 100 - (1 - night.sleep / 480) * 250) + 0.25 * Math.max(0, 100 - short / 6);
  // The other nights are all alike, so the spread is its floor: 10% and 2 bpm.
  const score = 0.45 * points(Math.log(night.hrv / 52) / 0.1) + 0.25 * points((55 - night.heart) / 2) + 0.3 * slept;
  if (output.score === null || Math.abs(output.score - score) > 1.5)
    wrong.push('score ' + output.score + ', not ' + score.toFixed(1));
  ['hrv', 'sleep', 'heart'].forEach((what) => {
    if (output[what] !== night[what]) wrong.push(what + ' ' + output[what] + ', not ' + night[what]);
  });
}
output.wrong = wrong.join('. ');
console.log(ago + ' days ago (' + text + '). ' + (output.wrong || 'Everything fits.'));
