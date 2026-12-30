import type { ReactNode } from 'react';

import { formatGoal, formatRest, formatWeight, MAX_WARMUPS, wasLifted, workSets, type LiftingSettings } from '@/domain/lifting';
import {
  addSet,
  canJoinNext,
  changeRest,
  changeWarmups,
  joinNext,
  linkWithNext,
  moveLift,
  removeLastSet,
  setLastSet,
  units,
  unlink,
} from '@/domain/lifting/edit';
import { REST_MAX_SEC, REST_STEP_SEC, SETS } from '@/domain/lifting/routineEdit';
import type { WeightUnit, WorkoutSession } from '@/domain/log';
import {
  ChevronDown,
  ChevronUp,
  Column,
  DeleteIcon,
  Row,
  Segmented,
  Sheet,
  SheetRow,
  Stepper,
  SupersetIcon,
  Text,
  UnlinkIcon,
} from '@/ui/kit';
import { size } from '@/ui/theme';

function Setting({ label, first, children }: { label: string; first?: boolean; children: ReactNode }) {
  return (
    <Row
      alignItems="center"
      justifyContent="space-between"
      flexWrap="wrap"
      gap="s"
      minHeight={size.sheetRow}
      borderTopWidth={first ? 0 : 1}
      borderTopColor="hairline"
    >
      <Text variant="strong">{label}</Text>
      <Column width={size.tap * 4}>{children}</Column>
    </Row>
  );
}

type Last = 'normal' | 'drop' | 'failure';

/** Everything about this lift that is not a set: how many, warm-ups, rest, the last set, its superset, its place. */
export function MoreSheet({
  session,
  index,
  unit,
  settings,
  onClose,
  onChange,
  onRemove,
}: {
  session: WorkoutSession;
  index: number;
  unit: WeightUnit;
  settings: LiftingSettings;
  onClose: () => void;
  onChange: (edit: (s: WorkoutSession) => WorkoutSession) => void;
  onRemove: () => void;
}) {
  const e = session.exercises[index]!;
  const work = workSets(e.sets);
  const warm = e.sets.filter((s) => s.kind === 'warmup');
  const last = work.at(-1);
  const top = work.reduce<number | null>((max, s) => (s.weightKg !== null && s.weightKg > (max ?? 0) ? s.weightKg : max), null);
  const ramp = warm
    .map((s) => formatGoal(s, unit))
    .filter(Boolean)
    .join(', ');
  const all = units(session.exercises);
  const at = all.findIndex((u) => u.includes(index));
  const unitOf = all[at]!;
  const linked = unitOf.length > 1;
  const end = unitOf.at(-1)!;
  const next = session.exercises[linked ? end + 1 : index + 1];
  const nextFree = next?.plan && next.plan.superset === null;
  const rest = e.plan ? (e.plan.restSec ?? settings.restSec[e.plan.liftType]) : null;
  const others = unitOf.filter((i) => i !== index).map((i) => session.exercises[i]!.name);

  return (
    <Sheet title={e.name} onClose={onClose} testID="sheet-more">
      <Setting label="Sets" first>
        <Stepper
          label="Sets"
          value={work.length}
          // A finished set is never thrown away here: open it again first.
          min={last?.done || last?.dropping ? work.length : SETS.min}
          max={SETS.max}
          format={String}
          onChange={(n) => n !== null && onChange((s) => (n > work.length ? addSet(s, index) : removeLastSet(s, index)))}
          testID="menu-sets"
        />
      </Setting>
      <Setting label="Warm-up sets">
        <Stepper
          label="Warm-ups"
          value={warm.length}
          min={0}
          max={MAX_WARMUPS}
          format={String}
          onChange={(n) => n !== null && onChange((s) => changeWarmups(s, index, n, settings, unit))}
          testID="menu-warmups"
        />
      </Setting>
      {ramp ? (
        <Text variant="meta" paddingBottom="s">
          {ramp}
          {top ? `. Worked out from ${formatWeight(top, unit)}.` : ''}
        </Text>
      ) : null}
      {rest === null ? null : (
        <Setting label="Rest">
          <Stepper
            label="Rest"
            value={rest}
            step={REST_STEP_SEC}
            min={REST_STEP_SEC}
            max={REST_MAX_SEC}
            format={formatRest}
            onChange={(sec) => sec !== null && onChange((s) => changeRest(s, index, sec))}
            testID="menu-rest"
          />
        </Setting>
      )}
      {last && !last.done ? (
        <Column gap="s" paddingVertical="s" borderTopWidth={1} borderTopColor="hairline">
          <Text variant="strong">Last set</Text>
          <Segmented<Last>
            testID="menu-last-set"
            options={[
              { value: 'normal', label: 'Normal' },
              { value: 'drop', label: 'Drop set' },
              { value: 'failure', label: 'To failure' },
            ]}
            value={last.style ?? 'normal'}
            onChange={(v) => onChange((s) => setLastSet(s, index, v === 'normal' ? null : v, settings, unit))}
          />
        </Column>
      ) : null}
      {linked ? (
        <SheetRow
          label="Split the superset"
          detail={`With ${others.join(' and ')}. Each rests on its own again.`}
          icon={UnlinkIcon}
          onPress={() => onChange((s) => unlink(s, index))}
          testID="menu-unlink"
        />
      ) : nextFree && next ? (
        <SheetRow
          label={`Superset with ${next.name}`}
          detail="Alternate the two, rest after both"
          icon={SupersetIcon}
          onPress={() => onChange((s) => linkWithNext(s, index))}
          testID="menu-superset"
        />
      ) : null}
      {linked && next && canJoinNext(session, end) ? (
        <SheetRow
          label={`Add ${next.name} to the superset`}
          icon={SupersetIcon}
          onPress={() => onChange((s) => joinNext(s, end))}
          testID="menu-superset-add"
        />
      ) : null}
      {at > 0 ? (
        <SheetRow
          label="Move earlier"
          detail={placeText(at, all.length)}
          icon={ChevronUp}
          onPress={() => onChange((s) => moveLift(s, index, -1))}
          testID="menu-move-up"
        />
      ) : null}
      {at < all.length - 1 ? (
        <SheetRow
          label="Move later"
          detail={placeText(at, all.length)}
          icon={ChevronDown}
          onPress={() => onChange((s) => moveLift(s, index, 1))}
          testID="menu-move-down"
        />
      ) : null}
      <SheetRow
        label="Remove from this workout"
        detail={work.some(wasLifted) ? 'Your logged sets go too. You can undo.' : 'Only today. You can undo.'}
        icon={DeleteIcon}
        onPress={onRemove}
        testID="menu-remove"
      />
    </Sheet>
  );
}

const placeText = (at: number, count: number) => `Now ${at + 1} of ${count}`;
