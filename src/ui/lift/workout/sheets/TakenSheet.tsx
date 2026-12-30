import { insteadOf, linkedWith, type Exercise } from '@/domain/lifting';
import type { WorkoutSession } from '@/domain/log';
import { ChevronRight, Column, SearchIcon, Sheet, SheetRow, SwapIcon, Text } from '@/ui/kit';

/** The machine is taken: do another lift first, swap it, or skip it today. */
export function TakenSheet({
  session,
  index,
  short,
  similar,
  onClose,
  onLater,
  onSwap,
  onSearch,
  onSkip,
}: {
  session: WorkoutSession;
  index: number;
  /** "Bench" */
  short: string;
  /** Lifts like it, with what you did last time. */
  similar: readonly { readonly lift: Exercise; readonly last: string | null }[];
  onClose: () => void;
  onLater: () => void;
  onSwap: (exerciseId: string) => void;
  onSearch: () => void;
  onSkip: () => void;
}) {
  const instead = insteadOf(session, index);
  const together = linkedWith(session.exercises, index).length > 1;
  return (
    <Sheet title={`${short} taken?`} onClose={onClose} testID="sheet-taken">
      {instead === null ? null : (
        <SheetRow
          first
          label={`Do ${session.exercises[instead]!.name} now`}
          detail={`${together ? 'The superset' : short} comes back right after. Your sets are kept.`}
          icon={ChevronRight}
          onPress={onLater}
          testID="taken-later"
        />
      )}
      <Column paddingVertical="s" borderTopWidth={instead === null ? 0 : 1} borderTopColor="hairline">
        <Text variant="label">{instead === null ? 'Swap it for something like it' : 'Or swap it for something like it'}</Text>
      </Column>
      {similar.map(({ lift, last }, i) => (
        <SheetRow
          key={lift.id}
          label={lift.name}
          detail={last ? `Last time ${last}` : 'First time'}
          icon={SwapIcon}
          onPress={() => onSwap(lift.id)}
          testID={`taken-swap-${i}`}
        />
      ))}
      <SheetRow label="Search every lift" icon={SearchIcon} onPress={onSearch} testID="menu-swap" />
      <SheetRow
        label="Skip it today"
        detail="It stays in your plan for next time."
        icon={ChevronRight}
        onPress={onSkip}
        testID="taken-skip"
      />
    </Sheet>
  );
}
