import { settingDef } from '@/contracts/settings';
import { listSettings, searchSettings } from '@/domain/settings';

import { BIKES, CLIMBS, doing, FLOW, FOUR, LIFTS, MOBILITY, person, RUNS } from './table';

/** Settings and their search show a person's own sports and no other. The names are explained in every-key.test.ts. */
type Sports = typeof FOUR;
type Row = ReturnType<typeof listSettings>[number];
const list = (sports: Sports) => listSettings(person(sports));
const find = (text: string, sports: Sports = FOUR) => searchSettings(text, person(sports));
const sportOf = (row: Row) => /^sport\.([^.]+)\./.exec(row.key)?.[1];
/** The sports in a list, in the order they first appear. */
const sportsIn = (rows: readonly Row[]) => [...new Set(rows.flatMap((row) => sportOf(row) ?? []))];
const words = (row: Row) => `${row.path} › ${row.title}: ${row.value}`;
const about = (rows: readonly Row[], what: RegExp) => rows.map(words).filter((text) => what.test(text));

const RUNNING = /\b(runs?|runner|running|jog|jogging)\b/i;
const LIFTING = /\b(lifts?|lifter|lifting|superset|barbell|plates?|compounds?)\b/i;

describe('the sports in Settings', () => {
  it('[SET-011] climbing, biking, lifting and mobility show in that order, and no other', () => {
    expect(sportsIn(list(FOUR))).toEqual(['climb', 'bike', 'lift', 'mobility']);
  });

  it('[SET-011] another order shows in that order', () => {
    expect(sportsIn(list(doing(MOBILITY, LIFTS, BIKES, CLIMBS)))).toEqual(['mobility', 'lift', 'bike', 'climb']);
  });

  it('[SET-011] each has its own settings: effort and Apple Health for all, holds only where there are any', () => {
    const of = (id: string) =>
      list(FOUR)
        .filter((row) => sportOf(row) === id)
        .map((row) => row.key.split('.')[2]);
    expect(['climb', 'bike', 'lift'].map(of)).toEqual([
      ['effort', 'health'],
      ['effort', 'health'],
      ['effort', 'health'],
    ]);
    expect(of('mobility')).toEqual(['effort', 'health', 'holdSound', 'sidePause']);
  });

  it.each(FLOW)('[SET-011] %s has timed holds and two sides', (id, name) => {
    const keys = list(doing([id, name])).map((row) => row.key);
    expect(keys).toEqual(expect.arrayContaining([`sport.${id}.holdSound`, `sport.${id}.sidePause`]));
  });

  it('[SET-011] each is called what the person calls it', () => {
    const sports = doing(['climb', 'Bouldering'], ['custom:slackline', 'Slackline']);
    const names = (id: string) => list(sports).filter((row) => sportOf(row) === id);
    expect(about(names('climb'), /Bouldering/)).toHaveLength(2);
    expect(about(names('custom:slackline'), /Slackline/)).toHaveLength(2);
  });

  it('[SET-011] somebody who picked none sees no sport', () => {
    expect(sportsIn(list([]))).toEqual([]);
  });
});

describe('a sport the person does not do', () => {
  it('[SET-011] running is on no row', () => {
    expect(about(list(FOUR), RUNNING)).toEqual([]);
  });

  it.each(['run', 'running', 'Running effort', 'jog'])('[SET-011] a search for "%s" finds no running setting', (text) => {
    const found = find(text);
    expect(sportsIn(found)).not.toContain('run');
    expect(about(found, RUNNING)).toEqual([]);
  });

  it('[SET-011] the same search finds it for somebody who runs', () => {
    expect(sportsIn(find('running', doing(CLIMBS, RUNS)))).toEqual(['run']);
  });

  it('[SET-011] somebody who does not lift is shown nothing about lifting', () => {
    const sports = doing(CLIMBS, RUNS, MOBILITY);
    expect(list(sports).filter((row) => row.key.startsWith('lift.'))).toEqual([]);
    expect(about(list(sports), LIFTING)).toEqual([]);
    expect(['superset', 'barbell', 'big compounds'].flatMap((text) => find(text, sports))).toEqual([]);
  });
});

describe('the search', () => {
  it('[SET-011] superset finds one row, with its page, section and value', () => {
    expect(find('superset')).toMatchObject([
      { key: 'lift.rest.superset', title: 'Between paired lifts', path: 'Lifting › Rest timer', value: '0:00' },
    ]);
  });

  it('[SET-011] shows the value of now', () => {
    const found = searchSettings('compounds', person(FOUR, { 'lift.rest.big': 210 }));
    expect(found.find((row) => row.key === 'lift.rest.big')?.value).toBe('3:30');
  });

  it('[SET-011] rest finds every row of the rest timer', () => {
    const timer = ['auto', 'big', 'two', 'iso', 'warm', 'superset', 'bump'].map((name) => `lift.rest.${name}`);
    expect(find('rest').map((row) => row.key)).toEqual(expect.arrayContaining(timer));
  });

  it.each([
    ['part of a title', 'compou', 'lift.rest.big'],
    ['a page and a title', 'lifting compounds', 'lift.rest.big'],
    ['words in another order', 'compounds big', 'lift.rest.big'],
    ['capitals and spaces', '  BIG   Compounds ', 'lift.rest.big'],
    ['the name of a choice', 'brzycki', 'lift.log.formula'],
    ['the name of a sport', 'climbing', 'sport.climb.effort'],
  ])('[SET-011] finds by %s: "%s"', (_, text, key) => {
    expect(find(text).map((row) => row.key)).toContain(key);
  });

  // The words are from "What it changes" in the settings spec. They stand on no row.
  it.each([
    ['squat', 'lift.rest.big'],
    ['voiceover', 'a11y.speak'],
    ['time sensitive', 'lift.rest.focus'],
    ['bedtime', 'notif.winddown'],
  ])('[SET-011] finds by a word that people use for it: "%s"', (text, key) => {
    expect(find(text).map((row) => row.key)).toContain(key);
  });

  it('[SET-011] plates finds the switch and the link to the places', () => {
    expect(find('plates')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'lift.plates.show', title: 'Show plates to load', value: 'On' }),
        expect.objectContaining({ key: 'lift.gyms', title: 'Places you train', value: '' }),
      ]),
    );
  });

  it.each([
    ['goal', 'food.goal'],
    ['apple health', 'src.health'],
    ['export everything', 'data.export'],
    ['delete everything', 'data.delete'],
  ])('[SET-011] "%s" finds what is no setting too', (text, key) => {
    expect(find(text).map((row) => row.key)).toContain(key);
  });

  it.each(['crew', 'glp-1', 'demo data'])('[SET-018] "%s" finds nothing of the kind: it is not in this release', (text) => {
    expect(about(find(text), /crew|glp|medicine|demo/i)).toEqual([]);
  });

  it.each(['', '   '])('[SET-011] finds nothing before anything is typed: "%s"', (text) => {
    expect(find(text)).toEqual([]);
  });

  it('[SET-011] finds nothing when one of the words is nowhere', () => {
    expect(find('zzz')).toEqual([]);
    expect(find('compounds zzz')).toEqual([]);
  });

  const SEARCHES = ['a', 'e', 'on', 'rest', 'water', 'sleep', 'weight', 'time', 'lifting', 'health', 'climbing', 'food'];

  it.each(SEARCHES)('[SET-011] "%s" finds at most 14 rows, each once, and only of this person', (text) => {
    const found = find(text);
    const listed = new Map(list(FOUR).map((row) => [row.key, words(row)]));
    expect(found.length).toBeGreaterThan(0);
    expect(found.length).toBeLessThanOrEqual(14);
    expect(new Set(found.map((row) => row.key)).size).toBe(found.length);
    const links = found.filter((row) => !settingDef(row.key));
    expect(found.filter((row) => !links.includes(row) && listed.get(row.key) !== words(row))).toEqual([]);
    expect(links.filter((row) => row.value !== '' || !row.title.trim() || RUNNING.test(words(row)))).toEqual([]);
  });

  it.each(['rest', 'water', 'sleep', 'weight', 'health'])(
    '[SET-011] "%s" in the title comes before the same word elsewhere',
    (text) => {
      const titles = find(text).map((row) => row.title.toLowerCase());
      const lastWithTheWord = titles.findLastIndex((title) => title.split(/\W+/).includes(text));
      const firstWithout = titles.findIndex((title) => !title.includes(text));
      expect(firstWithout === -1 || lastWithTheWord < firstWithout).toBe(true);
    },
  );

  it('[SET-011] takes signs as they are typed', () => {
    expect(() => ['(', '[', '\\', '+15'].map((text) => find(text))).not.toThrow();
    expect(['.*', 'sport.*', '🧗'].flatMap((text) => find(text))).toEqual([]);
  });
});
