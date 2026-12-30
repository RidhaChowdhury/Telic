import { checkBody, readSyncId } from '@/contracts/records';
import { judge, type Change } from '@/contracts/sync';
import { readSetting, settingChange } from '@/domain/settings';

import { EVERYTHING, impossibleValues, NOT_SETTINGS, otherValues, settingsOf, type Value } from './table';

/**
 * SET-017, the part of Settings: every changed key goes into the backup as a change of its own, so that the later edit
 * wins for each key (docs/ARCHITECTURE.md, section 4). The server and the phones' databases have their own tests, in
 * two-phones.test.ts and two-databases.test.ts of S2-02 and S2-03.
 */
const ALL = settingsOf(EVERYTHING);
const kept = (where: 'backup' | 'phone') => ALL.filter(([, , , on]) => (on === 'phone') === (where === 'phone'));
const at = (clock: string) => `2026-12-30T${clock}:00.000Z`;

/** The backup of one person. Both phones made their edits before either heard from the other. */
function backup() {
  const rows = new Map<string, { version: number; editedAt: string; deleted: boolean; body: unknown }>();
  return {
    take(key: string, value: Value, clock: string) {
      const change = settingChange(key, value);
      if (!change) throw new Error(`${key} never reached the backup`);
      const verdict = judge({ editedAt: at(clock), baseVersion: 0 }, rows.get(change.id) ?? null, at('23:00'));
      const { version } = verdict;
      if (verdict.take) rows.set(change.id, { version, editedAt: verdict.editedAt, deleted: change.deleted, body: change.body });
    },
    /** What a phone reads that hears all of it. */
    read(key: string) {
      const live = [...rows].filter(([, row]) => !row.deleted);
      const changed = live.map(([id, row]) => [readSyncId(id)!.id, (row.body as { value: Value }).value] as const);
      return readSetting(Object.fromEntries(changed), key);
    },
  };
}

type Edit = readonly [key: string, value: Value, clock: string];
const bothOrders = (...edits: Edit[]) =>
  [edits, [...edits].reverse()].map((order) => {
    const held = backup();
    for (const edit of order) held.take(...edit);
    return held;
  });

describe('a changed setting in the backup', () => {
  it('[SET-017] is a record of its own, named by its key, in the shape of the contract', () => {
    for (const setting of kept('backup')) {
      const [key] = setting;
      for (const value of otherValues(setting)) {
        const change = settingChange(key, value) as Pick<Change, 'id' | 'deleted' | 'body'> | null;
        expect(change).toMatchObject({ id: `setting:${key}`, deleted: false, body: { value } });
        expect(checkBody('setting', change?.body)).toEqual({ ok: true });
      }
    }
  });

  it('[SET-017] is taken out when it is put back to its default', () => {
    for (const [key, , fresh] of kept('backup'))
      expect(settingChange(key, fresh)).toMatchObject({ id: `setting:${key}`, deleted: true, body: null });
  });

  it('[SET-017] is not there at all for what is kept on this phone, such as the theme and Face ID', () => {
    const sent = kept('phone').flatMap((setting) =>
      [...otherValues(setting), setting[2]].filter((value) => settingChange(setting[0], value) !== null).map(() => setting[0]),
    );
    expect(kept('phone').length).toBeGreaterThan(10);
    expect(sent).toEqual([]);
  });
});

describe('what must not leave the phone as a setting', () => {
  // Settings go out under the yes for training. A fact about a body or a yes sent this way would go without its own.
  it.each(NOT_SETTINGS)('[SET-017] %s is never sent: %s', (key, value) => {
    expect(settingChange(key, value)).toBeNull();
  });

  it('[SET-017] a value that cannot be is never sent', () => {
    const sent = kept('backup').flatMap((setting) =>
      impossibleValues(setting)
        .filter((value) => settingChange(setting[0], value as Value) !== null)
        .map((value) => `${setting[0]}: ${String(value)}`),
    );
    expect(sent).toEqual([]);
  });
});

describe('settings changed on two phones', () => {
  it('[SET-017] different ones are both kept, whichever arrives first', () => {
    for (const held of bothOrders(['units.weight', 'kg', '09:00'], ['units.water', 'ml', '10:00'])) {
      expect([held.read('units.weight'), held.read('units.water')]).toEqual(['kg', 'ml']);
    }
  });

  it('[SET-017] of one setting the later edit is kept, and the others of the phone that lost too', () => {
    const edits: Edit[] = [
      ['lift.rest.big', 240, '09:00'],
      ['lift.rest.two', 150, '09:00'],
      ['lift.rest.big', 210, '10:00'],
    ];
    for (const held of bothOrders(...edits)) {
      expect([held.read('lift.rest.big'), held.read('lift.rest.two')]).toEqual([210, 150]);
    }
  });

  it('[SET-017] one put back later stays at its default', () => {
    for (const held of bothOrders(['privacy.usage', true, '09:00'], ['privacy.usage', false, '10:00']))
      expect(held.read('privacy.usage')).toBe(false);
  });

  it('[SET-017] one put back earlier does not undo a later change', () => {
    for (const held of bothOrders(['sleep.target', 480, '09:00'], ['sleep.target', 510, '10:00']))
      expect(held.read('sleep.target')).toBe(510);
  });

  it('[SET-017] a setting of a sport the person named is kept like any other', () => {
    const key = 'sport.custom:slackline.effort';
    expect(settingChange(key, false)).toMatchObject({ id: `setting:${key}`, deleted: false, body: { value: false } });
    for (const held of bothOrders([key, true, '09:00'], [key, false, '10:00'])) expect(held.read(key)).toBe(false);
  });

  it('[SET-017] the same setting of two sports is two settings', () => {
    for (const held of bothOrders(['sport.climb.effort', false, '09:00'], ['sport.bike.health', false, '10:00'])) {
      const read = ['sport.climb.effort', 'sport.bike.effort', 'sport.climb.health', 'sport.bike.health'].map(held.read);
      expect(read).toEqual([false, true, true, false]);
    }
  });
});
