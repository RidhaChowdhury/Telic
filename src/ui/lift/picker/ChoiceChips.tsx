import { Chip, Row } from '@/ui/kit';

/** Pick one of a few. Wraps onto more lines instead of scrolling, so nothing to choose is out of sight. */
export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
  testIDPrefix,
}: {
  options: readonly { id: T; label: string }[];
  value: T | null;
  onChange: (id: T) => void;
  testIDPrefix: string;
}) {
  return (
    <Row flexWrap="wrap" gap="s">
      {options.map((o) => (
        <Chip key={o.id} testID={`${testIDPrefix}-${o.id}`} label={o.label} on={o.id === value} onPress={() => onChange(o.id)} />
      ))}
    </Row>
  );
}
