import { formatSet, normalName, type Exercise } from '@/domain/lifting';
import type { WeightUnit } from '@/domain/log';
import { mainMuscles, searchExercises, type Kit, type MuscleGroup, type RecentLift } from '@/state/exercises';

/** The chips that are on. A lift has to fit one of the muscles and one of the kits. */
export interface Filters {
  readonly muscles: readonly MuscleGroup[];
  readonly kits: readonly Kit[];
}

export const NO_FILTERS: Filters = { muscles: [], kits: [] };
export const filtering = (f: Filters) => f.muscles.length + f.kits.length > 0;

export type PickerItem =
  | { readonly kind: 'header'; readonly key: string; readonly title: string }
  | { readonly kind: 'row'; readonly key: string; readonly exercise: Exercise; readonly detail: string };

const RECENT_MAX = 8;

/** What the picker lists, top to bottom: the lifts done lately that fit, then every other one that fits. */
export function pickerItems(o: {
  readonly query: string;
  readonly all: readonly Exercise[];
  readonly recents: readonly RecentLift[];
  readonly filters: Filters;
  readonly unit: WeightUnit;
}): PickerItem[] {
  const results = searchExercises(o.query, o.all, { ...o.filters, recentIds: o.recents.map((r) => r.exerciseId) });
  const found = new Map(results.map((e) => [e.id, e]));
  const recent = o.recents.filter((r) => found.has(r.exerciseId)).slice(0, RECENT_MAX);
  const shown = new Set(recent.map((r) => r.exerciseId));
  const rest = results.filter((e) => !shown.has(e.id));
  const narrowed = o.query.trim() !== '' || filtering(o.filters);
  const rows = (list: readonly Exercise[], detail: (e: Exercise) => string): PickerItem[] =>
    list.map((e) => ({ kind: 'row', key: e.id, exercise: e, detail: detail(e) }));
  const last = new Map(recent.map((r) => [r.exerciseId, r.best ? `last ${formatSet(r.best, o.unit)}` : '']));
  return [
    ...(recent.length ? [{ kind: 'header' as const, key: 'h-recent', title: 'Recent' }] : []),
    ...rows(
      recent.map((r) => found.get(r.exerciseId)!),
      (e) => [mainMuscles(e), last.get(e.id)].filter(Boolean).join(' · '),
    ),
    ...(rest.length ? [{ kind: 'header' as const, key: 'h-rest', title: narrowed ? 'Results' : 'All lifts' }] : []),
    ...rows(rest, (e) => mainMuscles(e)),
  ];
}

/** Whether to offer making a lift of this name. A name that is there already would be refused, so it is not offered. */
export function canCreate(query: string, all: readonly Exercise[]): boolean {
  const name = normalName(query);
  return !all.some((e) => normalName(e.name) === name);
}
