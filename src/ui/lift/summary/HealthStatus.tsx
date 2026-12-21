import type { HealthLink } from '@/domain/log';
import { Button, Column, Text } from '@/ui/kit';

const COPY: Record<HealthLink['status'], string> = {
  saved: 'Saved to Apple Health',
  linked: 'Your Watch recorded this workout. Telic linked to it.',
  declined: 'Not saved to Apple Health. You can allow it in the Health app.',
  failed: "Couldn't save to Apple Health.",
};

/** One line about Apple Health. Nothing when this session never went there (web, or an old session with no record). */
export function HealthStatus({
  link,
  saving,
  canRetry,
  onRetry,
}: {
  link: HealthLink | null | undefined;
  saving: boolean;
  canRetry: boolean;
  onRetry: () => void;
}) {
  if (saving) return <Text tone="muted">Saving to Apple Health</Text>;
  if (!link) return null;
  return (
    <Column gap="s" testID="summary-health">
      <Text tone="muted">{COPY[link.status]}</Text>
      {link.status === 'failed' && canRetry ? (
        <Button title="Try again" kind="secondary" onPress={onRetry} testID="summary-health-retry" />
      ) : null}
    </Column>
  );
}
