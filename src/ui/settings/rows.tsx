import type { ReactNode } from 'react';

import { Column, Hairline, Row, Segmented, Text } from '../kit';
import { size } from '../tokens';

/**
 * One setting as a hairline-ruled row: its name on the left and a small control
 * or value on the right. Wide controls (segmented choices) go underneath.
 */
export function Setting({
  label,
  detail,
  control,
  children,
}: {
  label?: string;
  detail?: string;
  control?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Column>
      <Hairline />
      <Column minHeight={size.row} justifyContent="center" paddingVertical="s" gap="s">
        {label ? (
          <Row alignItems="center" gap="m">
            <Column flex={1} gap="xs">
              <Text>{label}</Text>
              {detail ? (
                <Text variant="small" tone="muted">
                  {detail}
                </Text>
              ) : null}
            </Column>
            {control}
          </Row>
        ) : null}
        {children}
      </Column>
    </Column>
  );
}

/** A stepper on the right of a row needs a width of its own. */
export function StepperSlot({ children }: { children: ReactNode }) {
  return <Column width={size.tap * 4}>{children}</Column>;
}

/** The kit's segmented control for any value, with a spoken name for the group. */
export function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label?: string;
  value: T | null;
  options: readonly { label: string; value: T }[];
  onChange: (v: T) => void;
}) {
  return (
    <Column aria-label={label}>
      <Segmented
        value={value === null ? null : String(value)}
        options={options.map((o) => ({ label: o.label, value: String(o.value) }))}
        onChange={(v) => {
          const picked = options.find((o) => String(o.value) === v);
          if (picked) onChange(picked.value);
        }}
      />
    </Column>
  );
}
