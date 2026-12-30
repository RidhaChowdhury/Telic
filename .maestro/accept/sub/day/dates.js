/* global output -- from Maestro */
// The days that seed.mjs means, in words a screen may use. A pattern matches the short and the long name.
// Before 4 AM Telic may count from yesterday or from today, and either is fine here.
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const now = new Date();
const late = now.getHours() < 4;
const name = (n) => WEEK[new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 12).getDay()].slice(0, 3) + '[a-z]*';
output.tomorrow = '(tomorrow|' + name(1) + (late ? '|today|' + name(0) : '') + ')'; // (tomorrow|Thu[a-z]*)
output.inTwoDays = '(' + name(2) + (late ? '|' + name(1) : '') + ')'; // (Fri[a-z]*)
output.lowerDay = name(2); // Fri[a-z]*
// A day of rest on the plan of set weekdays: the one after today.
output.restDay = '(' + (late ? '' : 'tomorrow|') + name(1) + ')'; // (tomorrow|Thu[a-z]*)
