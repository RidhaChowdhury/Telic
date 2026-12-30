/**
 * The owner's rule of December 29, 2026 (docs/GUARDRAILS.md, section 3), as code.
 *
 * January 3 to 8, 2027, Houston time, agents may merge into the release branch and use
 * up to 4 Expo builds. Outside those days each needs the owner's own dated yes, which he
 * sets as TELIC_OWNER_YES in the environment settings. Hooks stop agents from setting it.
 */
export const RELEASE_BRANCH = 'build/r1';
export const MAX_BUILDS = 4;
export const WINDOW = { from: '2027-01-03T00:00:00-06:00', until: '2027-01-09T00:00:00-06:00' };

/** The calendar day in Houston, as YYYY-MM-DD. */
export const houstonDay = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now);

export const inWindow = (now) => now >= new Date(WINDOW.from) && now < new Date(WINDOW.until);

/**
 * TELIC_OWNER_YES holds items like "merge:2026-12-30", separated by commas. Each lasts until the end of its day.
 * merge: joining work. build: phone builds. rules: changing the files in GUARDRAILS section 4 (for the set-up tasks).
 */
export function ownerYes(what, now, env = process.env) {
  return (env.TELIC_OWNER_YES ?? '')
    .split(',')
    .map((s) => s.trim())
    .some((s) => {
      const m = /^(merge|build|rules):(\d{4}-\d{2}-\d{2})$/.exec(s);
      return m !== null && m[1] === what && houstonDay(now) <= m[2];
    });
}

const no = (reason) => ({ ok: false, reason });
const yes = (reason) => ({ ok: true, reason });

export function mayMerge(now, env = process.env) {
  if (inWindow(now)) return yes('January 3 to 8 rule');
  if (ownerYes('merge', now, env)) return yes('dated yes from the owner');
  return no('Merging needs the owner outside January 3 to 8, 2027. He gives a dated yes with TELIC_OWNER_YES=merge:YYYY-MM-DD.');
}

/** `used` is the number of iPhone builds Expo has listed since the window opened, or null when that is unknown. */
export function mayBuild(now, used, env = process.env) {
  if (ownerYes('build', now, env)) return yes('dated yes from the owner');
  if (!inWindow(now)) return no('Phone builds need the owner outside January 3 to 8, 2027.');
  if (!Number.isInteger(used)) return no("Could not read Expo's list of builds, so the count is unknown. No build is started.");
  if (used >= MAX_BUILDS) return no(`${used} of ${MAX_BUILDS} builds are used since January 3. The next one needs the owner.`);
  return yes(`build ${used + 1} of ${MAX_BUILDS}`);
}

/**
 * Counts iPhone builds since the window opened from `eas build:list --json`. Failed, cancelled and the
 * owner's own builds count too. Returns null when the list cannot be trusted.
 */
export function countBuilds(list) {
  if (!Array.isArray(list)) return null;
  const from = new Date(WINDOW.from);
  let n = 0;
  for (const b of list) {
    const at = new Date(b?.createdAt);
    if (typeof b?.platform !== 'string' || Number.isNaN(at.getTime())) return null;
    if (b.platform.toLowerCase() === 'ios' && at >= from) n++;
  }
  return n;
}
