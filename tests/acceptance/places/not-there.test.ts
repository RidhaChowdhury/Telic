import { appTexts } from '../safety/app-text';

/**
 * GYM-011: what comes in a later release is not on the Gyms page or in Build a plan, not even as a promise. Every text of the
 * app is read from its code. The flow accept/places.yml reads the page on an iPhone.
 */
const texts = appTexts();
const inGyms = texts.filter((t) => /^src\/(app|ui)\/gyms\//.test(t.at));
const inBuilder = texts.filter((t) => /^src\/(app\/plan-builder|ui\/plan)\//.test(t.at));
const LATER =
  /near me|search by name|\bsharing\b|what other people report|coming soon|not yet|later (update|release|version)|soon\b/i;

it('[GYM-011] the pages about places are there, with Add by hand', () => {
  expect(inGyms.some((t) => /add by hand/i.test(t.text))).toBe(true);
});

it('[GYM-011] they do not name the map search, the search by name or the sharing, and promise nothing', () => {
  expect(inGyms.length).toBeGreaterThan(0);
  expect(inGyms.filter((t) => LATER.test(t.text))).toEqual([]);
});

it('[GYM-011] Build a plan does not either', () => {
  // S4-09 brings that page. Until it is there this holds for nothing, so the pages about places have to be there first.
  expect(inGyms.length).toBeGreaterThan(0);
  expect(inBuilder.filter((t) => LATER.test(t.text))).toEqual([]);
});

it('[GYM-011] no button anywhere else in the app has one of those names', () => {
  expect(inGyms.length).toBeGreaterThan(0);
  const NAMES = /^(find (a )?(places?|gyms?) near (me|you)|search by name|sharing( and privacy)?)[.]?$/i;
  expect(texts.filter((t) => NAMES.test(t.text))).toEqual([]);
});
