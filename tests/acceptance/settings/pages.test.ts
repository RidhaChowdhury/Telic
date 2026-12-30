import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { listSettings, NOT_BUILT } from '@/domain/settings';
import { settingsPages } from '@/ui/settings/pages';

import { appTexts } from '../safety/app-text';
import { CLIMBS, doing, EVERYTHING, LATER, LATER_IN_A_SPORT, LINKS, person, RUNS } from './table';

/**
 * What stands on the pages of Settings. "The app loads one list as data and draws every page from it" (docs/specs/settings.md),
 * so this is that list, and a page draws every row of it and none of its own. How it looks and what a tap does is proven
 * by the flows .maestro/accept/settings-*.yml. The tests need one name from src/ui/settings/pages.ts, a file that loads
 * nothing of React Native:
 *
 *   settingsPages(person, phone)   the pages of this person, in the order of the hub
 *     person   as for listSettings (every-key.test.ts). A row in its `notBuilt` is nowhere. Screens pass NOT_BUILT
 *     phone    { sex: 'male' | 'female' | null, signal, signedIn, development }, the last three true or false.
 *              `development` is true only in a development build
 *
 *   A page is { area, title, sections }. `area` is the end of its address: telic://settings/lifting. A page with nothing
 *   on it is not there. Places you train and Coach are no pages of this list: they stand in the hub once they are built.
 *   A section is { at, title, rows, more, moreSays }. `at` is what comes after ?at= in a link, such as rest. `more` holds the
 *   rows behind More, and `moreSays` is the second line of that More. Without rows behind it there is no More, and '' here.
 *   Each sport is a section of Training with the sport's name as title. The row that leads to it is not in the list.
 *   A row is { key, title, needs, opens }. The key is the one of the spec's table, for a link too.
 *     needs   '' for a row that works now, else what it says while it is dimmed: 'Needs signal' or 'Sign in first'
 *     opens   the address of the screen it opens, such as '/goal'. null for a row that does its work where it stands
 */
type Pages = ReturnType<typeof settingsPages>;
type Phone = Parameters<typeof settingsPages>[1];

const PHONE: Phone = { sex: 'female', signal: true, signedIn: true, development: false };
/** Somebody to whom every row applies, also those that show only while another setting is on. Nothing is left out as not built. */
const EVERY = person(EVERYTHING, { 'sleep.bed.on': true, 'hr.max': 'set_my_own' });
/** The same person in the app of today. */
const TODAY = { ...EVERY, notBuilt: NOT_BUILT };

const sectionsOf = (pages: Pages) => pages.flatMap((page) => page.sections.map((section) => ({ page, section })));
const rowsOf = (pages: Pages) => sectionsOf(pages).flatMap(({ section }) => [...section.rows, ...section.more]);
const keysOf = (pages: Pages) => rowsOf(pages).map((row) => row.key);
const withStar = (key: string) => key.replace(/^sport\.[^.]+\./, 'sport.*.');

/** Every row whose place in the spec's table ends in "> More". All the others are seen at once. */
const BEHIND_MORE = [
  ...['units.weight', 'units.distance', 'units.height', 'units.water', 'units.energy', 'units.temp'],
  ...['time.weekStart', 'time.clock', 'a11y.leftHand', 'a11y.speak', 'a11y.bigKeys'],
  ...['train.restIdeas', 'train.missed', 'train.fixed', 'hr.max', 'hr.maxOwn', 'session.count', 'session.auto'],
  ...['lift.effort.when', 'lift.effort.half', 'lift.effort.warm', 'lift.rest.warm', 'lift.rest.superset', 'lift.rest.bump'],
  ...['lift.log.max', 'lift.log.formula', 'lift.log.records', 'lift.log.dumbbell', 'lift.log.body', 'lift.log.warmVolume'],
  ...['today.first', 'today.card.recovery', 'today.card.food', 'today.card.water'],
  ...['food.group', 'food.dayEnds', 'food.amounts', 'food.health.write', 'food.health.read', 'water.other', 'water.health'],
  ...['recovery.source', 'recovery.baseline', 'recovery.naps', 'recovery.sick'],
  ...['notif.weigh', 'notif.water', 'notif.food', 'notif.backup', 'notif.badge', 'notif.summary'],
  ...['send.location', 'send.photos', 'backup.cell', 'backup.now'],
];

describe('the areas', () => {
  it('[SET-001] stand in the order of the hub, each at its address', () => {
    expect(settingsPages(EVERY, PHONE).map(({ area, title }) => [area, title])).toEqual([
      ['profile', 'About you'],
      ['display', 'Units and display'],
      ['training', 'Training'],
      ['lifting', 'Lifting'],
      ['today', 'Today'],
      ['food', 'Food'],
      ['recovery', 'Recovery'],
      ['notifications', 'Notifications'],
      ['privacy', 'Privacy and data'],
      ['account', 'Account'],
      ['plan', 'Your plan'],
      ['about', 'About'],
    ]);
  });

  it('[SET-001] do not include Lifting for somebody who does not lift', () => {
    const areas = settingsPages(person(doing(CLIMBS, RUNS)), PHONE).map((page) => page.area);
    expect(areas).toContain('training');
    expect(areas).not.toContain('lifting');
  });

  it('[SET-016] Lifting has a section that a rest can open by its name', () => {
    const lifting = settingsPages(EVERY, PHONE).find((page) => page.area === 'lifting');
    expect(lifting?.sections.find((section) => section.at === 'rest')?.title).toBe('Rest timer');
  });
});

describe('the rows of the release', () => {
  it('[SET-018] have every setting once, on the page and in the section of the table, behind More where the table says so', () => {
    const found = sectionsOf(settingsPages(EVERY, PHONE)).flatMap(({ page, section }) => {
      const path = [page.title, section.title].filter((part) => part !== '').join(' › ');
      return [
        ...section.rows.map((row) => [row, path, 'seen'] as const),
        ...section.more.map((row) => [row, path, 'More'] as const),
      ];
    });
    const settings = listSettings(EVERY);
    const isSetting = new Set(settings.map((row) => row.key));
    const lines = found.filter(([row]) => isSetting.has(row.key)).map(([row, path, where]) => `${row.key}, ${path}, ${where}`);
    const wanted = settings.map((row) => `${row.key}, ${row.path}, ${BEHIND_MORE.includes(withStar(row.key)) ? 'More' : 'seen'}`);
    expect(lines.sort()).toEqual(wanted.sort());
  });

  it('[SET-018] have every link, fact and action of the table once, and nothing else', () => {
    const isSetting = new Set(listSettings(EVERY).map((row) => row.key));
    // Manage shows only on a paid plan, which comes with S7-02.
    const others = keysOf(settingsPages(EVERY, PHONE)).filter((key) => !isSetting.has(key) && key !== 'plan.manage');
    expect(others.sort()).toEqual(LINKS.filter((key) => key !== 'plan.manage').sort());
  });

  it('[SET-018] have behind More, and everywhere else, none that the app says is not built', () => {
    const now = keysOf(settingsPages(TODAY, PHONE));
    expect(now.filter((key) => NOT_BUILT.includes(key) || NOT_BUILT.includes(withStar(key)))).toEqual([]);
    // And nothing more is missing than that.
    const all = keysOf(settingsPages(EVERY, PHONE));
    expect(all.filter((key) => !now.includes(key) && !NOT_BUILT.includes(key) && !NOT_BUILT.includes(withStar(key)))).toEqual([]);
  });

  it('[SET-018] More names what is behind it, and nothing that is not there', () => {
    for (const who of [EVERY, TODAY, { ...EVERY, notBuilt: ['a11y.speak', 'lift.rest.superset', 'units.energy'] }])
      for (const { section } of sectionsOf(settingsPages(who, PHONE)))
        expect(section.moreSays).toBe(section.more.map((row) => row.title).join(', '));
  });

  it('[SET-018] a section, and a page, go when nothing on them is built', () => {
    const all = keysOf(settingsPages(EVERY, PHONE));
    const notBuilt = all.filter((key) => key.startsWith('notif.') || key.startsWith('weight.'));
    const pages = settingsPages({ ...EVERY, notBuilt }, PHONE);
    expect(pages.map((page) => page.area)).not.toContain('notifications');
    const food = pages.find((page) => page.area === 'food');
    expect(food?.sections.map((section) => section.title)).toEqual(['Goal', 'Logging', 'Water']);
  });

  it('[SET-018] hold nothing of a later release', () => {
    const later = keysOf(settingsPages(EVERY, PHONE)).filter(
      (key) =>
        LATER.includes(key) ||
        /^(glp|privacy\.crew|send\.medicine)/.test(key) ||
        (key.startsWith('sport.') && LATER_IN_A_SPORT.includes(key.split('.')[2]!)),
    );
    expect(later).toEqual([]);
  });
});

/** The address of every screen in the app: src/app/lift/summary/[id].tsx is /lift/summary/[id]. */
const SCREENS = readdirSync(join(__dirname, '../../../src/app'), { recursive: true, encoding: 'utf8' })
  .map((file) => `/${file.replaceAll('\\', '/')}`)
  .filter((file) => /\/[^_+/][^/]*\.tsx$/.test(file))
  .map(
    (file) =>
      file
        .replace(/\.tsx$/, '')
        .replace(/\/\([^)]+\)/g, '')
        .replace(/\/index$/, '') || '/',
  );
const isScreen = (address: string) =>
  SCREENS.some((screen) => new RegExp(`^${screen.replace(/\[[^\]]+\]/g, '[^/]+')}$`).test(address));

describe('pregnant or breastfeeding', () => {
  it('[SET-015] can be turned on by somebody who is female, without looking behind a More', () => {
    const profile = settingsPages(TODAY, PHONE).find((page) => page.area === 'profile');
    expect(profile?.sections.flatMap((section) => section.rows.map((row) => row.key))).toContain('me.pregnant');
  });

  it.each(['male', null] as const)('[SET-015] is not there when sex is %s', (sex) => {
    expect(keysOf(settingsPages(EVERY, { ...PHONE, sex }))).not.toContain('me.pregnant');
  });
});

describe('a row that leads somewhere', () => {
  /** Rows that are only a way to another screen. */
  const WAYS = [
    ...['me.weight', 'train.sports', 'train.week', 'train.time', 'lift.gyms', 'lift.routines', 'lift.import', 'food.goal'],
    ...['food.targets', 'water.bottle', 'notif.coach', 'privacy.coach', 'data.import', 'src.health', 'about.repdb'],
  ];

  it('[SET-018] opens a screen that exists', () => {
    const pages = settingsPages(TODAY, PHONE);
    const areas = pages.map((page) => page.area);
    const dead = rowsOf(pages).filter(({ key, opens }) => {
      if (opens === null) return WAYS.includes(key);
      // Another app, or iOS itself.
      if (/^(https|app-settings):/.test(opens)) return false;
      const [address = ''] = opens.split(/[?#]/);
      // One file draws every area, so that file alone does not say that there is such an area.
      const area = SCREENS.includes(address) ? undefined : /^\/settings\/([^/]+)$/.exec(address)?.[1];
      return area ? !areas.includes(area) : !isScreen(address);
    });
    expect(dead.map(({ key, opens }) => `${key} opens ${opens}`)).toEqual([]);
  });

  it('[SET-005] on Food, the goal and the targets both open goal setup, and no other row is about them', () => {
    const food = settingsPages(EVERY, PHONE).find((page) => page.area === 'food');
    const goal = food?.sections.find((section) => section.title === 'Goal');
    expect(goal?.rows.map(({ key, opens }) => [key, opens])).toEqual([
      ['food.goal', '/goal'],
      ['food.targets', '/goal'],
    ]);
    expect(goal?.more).toEqual([]);
  });
});

describe('what is only for the people who build the app', () => {
  const PROMISES = /\b(not built|not in this build|coming soon|plan preview|preview (of )?the plans?)\b/i;

  it('[SET-008] demo data can be switched on in a development build, and is in no other', () => {
    expect(keysOf(settingsPages(EVERY, { ...PHONE, development: true }))).toContain('src.demo');
    const release = rowsOf(settingsPages(EVERY, PHONE));
    expect(release.filter((row) => row.key === 'src.demo' || /demo/i.test(row.title)).map((row) => row.key)).toEqual([]);
    expect(sectionsOf(settingsPages(EVERY, PHONE)).filter(({ section }) => /demo/i.test(section.moreSays))).toEqual([]);
  });

  it('[SET-008] no text of Settings previews a plan or says that something is not built yet', () => {
    const inSettings = appTexts().filter(({ at }) => /^src\/(app|ui)\/settings\//.test(at));
    expect(inSettings.length).toBeGreaterThan(0);
    expect(inSettings.filter(({ text }) => PROMISES.test(text)).map(({ at, text }) => `${at}: ${text}`)).toEqual([]);
  });
});

describe('without signal', () => {
  const offline = { ...PHONE, signal: false };
  const waiting = (phone: Phone, forWhat: string) =>
    rowsOf(settingsPages(EVERY, phone))
      .filter((row) => row.needs === forWhat)
      .map((row) => row.key)
      .sort();

  it('[SET-013] every row is still there, in its place', () => {
    const places = (phone: Phone) =>
      settingsPages(EVERY, phone).map(({ area, sections }) => [
        area,
        sections.map(({ at, rows, more }) => [at, rows.map((row) => row.key), more.map((row) => row.key)]),
      ]);
    expect(places(offline)).toEqual(places(PHONE));
  });

  it('[SET-013] no setting is dimmed', () => {
    const settings = new Set(listSettings(EVERY).map((row) => row.key));
    const dimmed = rowsOf(settingsPages(EVERY, offline)).filter((row) => settings.has(row.key) && row.needs !== '');
    expect(dimmed.map((row) => row.key)).toEqual([]);
  });

  it('[SET-013] signed in, only what needs the server, Fitbit or the App Store is dimmed', () => {
    expect(waiting(offline, 'Needs signal')).toEqual(['backup.now', 'data.delete', 'plan.restore', 'src.fitbit']);
  });

  it('[SET-013] signed out, signing in is dimmed too, and deleting what is only on this phone is not', () => {
    expect(waiting({ ...offline, signedIn: false }, 'Needs signal')).toEqual(['acct.signin', 'plan.restore', 'src.fitbit']);
  });

  it('[SET-013] with signal nothing says that it needs one', () => {
    expect(waiting(PHONE, 'Needs signal')).toEqual([]);
    expect(waiting({ ...PHONE, signedIn: false }, 'Needs signal')).toEqual([]);
  });

  it('[SET-013] signed in, no row asks to sign in first', () => {
    expect(waiting(PHONE, 'Sign in first')).toEqual([]);
    expect(waiting(offline, 'Sign in first')).toEqual([]);
  });
});
