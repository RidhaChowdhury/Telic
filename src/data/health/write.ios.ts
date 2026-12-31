import {
  AuthorizationStatus,
  authorizationStatusFor,
  ComparisonPredicateOperator,
  deleteObjects,
  isHealthDataAvailable,
  queryQuantitySamples,
  saveQuantitySample,
} from '@kingstinct/react-native-healthkit';

import { sameAmount, type Amount, type EntryInHealth } from '@/domain/health/writes';

import { WRITTEN } from './types.ios';
import { warnHealth } from './warn';

/** Apple's key for an app's own id of a sample (HKMetadataKeyExternalUUID). By it Telic finds what it wrote, on any phone. */
const OWN_ID = 'HKExternalUUID';
/** Health keeps times in seconds with a fraction, so the last digits can differ. */
const SAME_TIME_MS = 1000;

const wroteAs = (id: string) => ({
  metadata: { withMetadataKey: OWN_ID, operatorType: ComparisonPredicateOperator.equalTo, value: id },
});
const find = (amount: Amount, id: string) =>
  queryQuantitySamples(WRITTEN[amount].type, { limit: 0, unit: WRITTEN[amount].unit, filter: wroteAs(id) });

/** The kinds the person was asked about. HealthKit refuses even to look for one that never was on the sheet. */
const asked = (amounts: readonly Amount[]) =>
  isHealthDataAvailable()
    ? amounts.filter((a) => authorizationStatusFor(WRITTEN[a].type) !== AuthorizationStatus.notDetermined)
    : [];

const maySave = (a: Amount) => authorizationStatusFor(WRITTEN[a].type) === AuthorizationStatus.sharingAuthorized;

/**
 * Whether Telic wrote anything for this entry. Null: nobody knows, because saving is off. With reading off too, Health says
 * "nothing" about what is there. Rejects when Health cannot be read now.
 */
export async function isInHealth(id: string, may: readonly Amount[]): Promise<boolean | null> {
  const kinds = asked(may);
  // Only what may be saved is looked at: nothing else could be changed anyway, and a long list of it may be waiting.
  const open = kinds.filter(maySave);
  const found = await Promise.all(open.map((a) => find(a, id)));
  if (found.some((samples) => samples.length > 0)) return true;
  return open.length === kinds.length ? false : null;
}

/**
 * Makes Health hold this entry once, as it is now, or not at all when there is none. It looks before it writes, so doing it
 * twice changes nothing. False: not everything could be done, so it has to be tried again. A sample in Health cannot be
 * changed, so a changed entry takes the old one out first.
 */
export async function putInHealth(id: string, may: readonly Amount[], entry: EntryInHealth | null): Promise<boolean> {
  let done = true;
  for (const amount of asked(may)) {
    try {
      done = (await putOne(id, amount, entry)) && done;
    } catch {
      warnHealth('saving what was logged');
      done = false;
    }
  }
  return done;
}

async function putOne(id: string, amount: Amount, entry: EntryInHealth | null): Promise<boolean> {
  const { type, unit } = WRITTEN[amount];
  const value = entry?.amounts[amount];
  const at = new Date(entry?.at ?? 0);
  const there = await find(amount, id);
  const isRight = (s: (typeof there)[number]) =>
    value !== undefined && sameAmount(s.quantity, value) && Math.abs(s.startDate.getTime() - at.getTime()) < SAME_TIME_MS;
  if (there.length === 1 && isRight(there[0]!)) return true;

  // Turned off by the person: nothing is added. What has to go waits until Telic may take it out. That includes an entry
  // that is gone and not seen there, because with reading off too Health does not show what it has.
  if (!maySave(amount)) return there.length === 0 && entry !== null;
  if (there.length > 0) {
    const removed = await deleteObjects(type, wroteAs(id));
    // An older copy that stays and a new one beside it would count twice.
    if (removed < there.length) return true;
  }
  if (value === undefined) return true;
  const metadata = { [OWN_ID]: id, HKWasUserEntered: true, ...(entry?.name ? { HKFoodType: entry.name } : {}) };
  return (await saveQuantitySample(type, unit, value, at, at, metadata)) !== undefined;
}
