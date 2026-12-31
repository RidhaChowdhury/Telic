import { useLogActions } from '@/state/LogContext';

import { Button, Column, Text } from '../kit';
import { ASK_TEXT as T, type AskedKind } from './askText';

/** A question for one kind alone. No is fine: everything else goes on as before. */
export function KindAsk({ kind, onClose }: { kind: AskedKind; onClose: () => void }) {
  const { answerKind } = useLogActions();
  const answer = (yes: boolean) => {
    answerKind(kind, yes);
    onClose();
  };
  return (
    <Column gap="m" testID={`consent-${kind}`}>
      <Text>{T.kinds[kind].what}</Text>
      <Text variant="small" tone="muted">
        {T.never}
      </Text>
      <Column gap="s">
        <Button title={T.agree} onPress={() => answer(true)} testID="consent-agree" />
        <Button title={T.notNow} kind="secondary" onPress={() => answer(false)} testID="consent-not-now" />
      </Column>
    </Column>
  );
}
