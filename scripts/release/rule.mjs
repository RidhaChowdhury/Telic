/**
 * The owner's rule of December 31, 2026 (docs/GUARDRAILS.md, section 3), as code.
 *
 * Landing and iPhone builds wait for the checks and the walk, and for nobody's yes. The one limit on builds is
 * Expo's free plan: 15 a month, of which three stay free for the owner to start himself.
 */
export const RELEASE_BRANCH = 'build/r1';
/** Only these are joined and landed. Others may hold what must not come along, such as an old history. */
export const WORK_BRANCH = /^build\/(?!r1$)[\w.-]+$/;
export const MAX_BUILDS = 12;
/** Longer than any month, so the count is right whichever day Expo's month begins on. */
export const COUNTED_DAYS = 31;

/** The calendar day in Houston, as YYYY-MM-DD. */
export const houstonDay = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now);

/**
 * TELIC_OWNER_YES holds items like "rules:2026-12-30", separated by commas. Each lasts until the end of its day.
 * rules: changing the files in GUARDRAILS section 4 (for the set-up tasks). build: a phone build over the limit.
 * Only the owner sets it, in the environment settings. Hooks stop agents from doing so.
 */
export function ownerYes(what, now, env = process.env) {
  return (env.TELIC_OWNER_YES ?? '')
    .split(',')
    .map((s) => s.trim())
    .some((s) => {
      const m = /^(build|rules):(\d{4}-\d{2}-\d{2})$/.exec(s);
      return m !== null && m[1] === what && houstonDay(now) <= m[2];
    });
}

const no = (reason) => ({ ok: false, reason });
const yes = (reason) => ({ ok: true, reason });

/** `used` is what countBuilds found in Expo's list, or null when that is unknown. */
export function mayBuild(now, used, env = process.env) {
  if (ownerYes('build', now, env)) return yes('dated yes from the owner');
  if (!Number.isInteger(used)) return no("Could not read Expo's list of builds, so the count is unknown. No build is started.");
  if (used >= MAX_BUILDS) return no(`${used} of ${MAX_BUILDS} builds are used in ${COUNTED_DAYS} days. The next one needs the owner.`);
  return yes(`build ${used + 1} of ${MAX_BUILDS} in ${COUNTED_DAYS} days`);
}

/**
 * Counts the iPhone builds of the last COUNTED_DAYS from `eas build:list --json`. Failed, cancelled and the
 * owner's own builds count too. Returns null when the list cannot be trusted.
 */
export function countBuilds(list, now) {
  if (!Array.isArray(list)) return null;
  const from = now.getTime() - COUNTED_DAYS * 86_400_000;
  let n = 0;
  for (const b of list) {
    const at = new Date(b?.createdAt).getTime();
    if (typeof b?.platform !== 'string' || Number.isNaN(at)) return null;
    if (b.platform.toLowerCase() === 'ios' && at >= from) n++;
  }
  return n;
}
