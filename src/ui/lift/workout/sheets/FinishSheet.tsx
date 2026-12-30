import { liftKey, liftsLeft, setsDone, setsKept } from '@/domain/lifting';
import type { WorkoutSession } from '@/domain/log';
import { Button, ChevronRight, Sheet, SheetRow } from '@/ui/kit';

import { setsLeft } from '../lines';

/** Finish was tapped with sets left. With nothing logged there is nothing to save, so it offers to leave instead. */
export function FinishSheet({
  session,
  onClose,
  onPress,
  onFinish,
  onDiscard,
}: {
  session: WorkoutSession;
  onClose: () => void;
  onPress: (key: string) => void;
  onFinish: () => void;
  onDiscard: () => void;
}) {
  const { done, total } = setsDone(session);
  const kept = setsKept(session);
  const left = liftsLeft(session);
  return (
    <Sheet
      title={kept === 0 ? 'Nothing logged yet' : 'Finish early?'}
      detail={left.length ? `${setsLeft(total - done)}. Tap a lift to go back to it.` : undefined}
      onClose={onClose}
      testID="sheet-finish"
      footer={
        <>
          <Button title="Keep going" onPress={onClose} testID="workout-keep-going" />
          {kept === 0 ? (
            <Button title="Leave without saving" kind="secondary" onPress={onDiscard} testID="workout-discard-confirm" />
          ) : (
            <Button
              title={`Finish with ${kept} ${kept === 1 ? 'set' : 'sets'}`}
              kind="secondary"
              onPress={onFinish}
              testID="workout-finish-anyway"
            />
          )}
        </>
      }
    >
      {left.map(({ exercise, left: n }, i) => {
        const e = session.exercises[exercise]!;
        return (
          <SheetRow
            key={liftKey(e)}
            first={i === 0}
            label={e.name}
            note={`${n} left`}
            icon={ChevronRight}
            onPress={() => onPress(liftKey(e))}
            testID={`finish-lift-${exercise}`}
          />
        );
      })}
    </Sheet>
  );
}
