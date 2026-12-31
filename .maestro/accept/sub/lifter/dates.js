/* global output -- from Maestro */
// The days that seed.mjs means, in words a screen may use. A pattern matches the short and the long name.
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const now = new Date();
const before = new Date(now.getFullYear(), now.getMonth() - 1, 14, 12);
const month = before.getMonth() + 1;
output.lastMonth = before.getFullYear() + '-' + (month < 10 ? '0' : '') + month; // 2026-11
output.lastMonthName = MONTHS[before.getMonth()]; // November
output.the14th = MONTHS[before.getMonth()].slice(0, 3) + '[a-z]*\\.? 14'; // Nov[a-z]*\.? 14
const tomorrow = WEEK[new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12).getDay()];
output.tomorrow = '(tomorrow|' + tomorrow.slice(0, 3) + '[a-z]*)'; // (tomorrow|Thu[a-z]*)
