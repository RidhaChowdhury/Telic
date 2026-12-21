import type { HealthLink } from '@/domain/log';
import { Button } from '@/ui/kit';

const COPY: Record<HealthLink['status'], string> = {
  saved: 'Saved to Apple Health',
  linked: 'Your Watch recorded this workout. Telic linked to it.',
  declined: 'Not saved to Apple Health. You can allow it in the Health app.',
  failed: "Couldn't save to Apple Health.",
};

/** The line about Apple Health. Null when this session never went there (web, or an old session with no record). */
export function healthText(link: HealthLink | null | undefined, saving: boolean): string | null {
  if (saving) return 'Saving to Apple Health';
  return link ? COPY[link.status] : null;
}

/** Shown under the card, so it never ends up in the shared picture. */
export function RetryHealth({ onRetry, disabled }: { onRetry: () => void; disabled: boolean }) {
  return <Button title="Try again" kind="secondary" onPress={onRetry} disabled={disabled} testID="summary-health-retry" />;
}
