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

/** Whether Telic wrote anything for this entry. Rejects when Health cannot be read now, because then nobody knows. */
export async function isInHealth(id: string, may: readonly Amount[]): Promise<boolean> {
  const found = await Promise.all(asked(may).map((a) => find(a, id)));
  return found.some((samples) => samples.length > 0);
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
  if (there.length === 1 ? isRight(there[0]!) : there.length === 0 && value === undefined) return true;

  // Turned off by the person: nothing is added. What is there from before waits until Telic may take it out.
  if (authorizationStatusFor(type) !== AuthorizationStatus.sharingAuthorized) return there.length === 0;
  if (there.length > 0) {
    const removed = await deleteObjects(type, wroteAs(id));
    // An older copy that stays and a new one beside it would count twice.
    if (removed < there.length) return true;
  }
  if (value === undefined) return true;
  const metadata = { [OWN_ID]: id, HKWasUserEntered: true, ...(entry?.name ? { HKFoodType: entry.name } : {}) };
  return (await saveQuantitySample(type, unit, value, at, at, metadata)) !== undefined;
}
