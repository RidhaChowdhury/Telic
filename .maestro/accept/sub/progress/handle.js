/* global output -- from Maestro */
// Reads the date in output.handle, what the date handle says: "Compare from November 15. Swipe up or down ...".
//   output.date   a pattern for the same date with a short or a long month: Nov[a-z]* 15
//   output.ago    how many days ago it is. -1: there was no date
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const found = /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* ([0-9]{1,2})(?![0-9])/.exec(output.handle || '');
output.date = found ? found[1] + '[a-z]* ' + found[2] : 'no date';
output.ago = -1;
if (found) {
  const now = new Date();
  const noon = (year) => new Date(year, MONTHS.indexOf(found[1]), Number(found[2]), 12);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  // The handle never stands on a day to come, so such a date is one of last year.
  const day = noon(now.getFullYear()) > today ? noon(now.getFullYear() - 1) : noon(now.getFullYear());
  output.ago = Math.round((today - day) / 86400000);
}
