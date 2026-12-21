import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { startOfDay } from '@/domain/dates';
import { Column, Row, Text } from '@/ui/kit';

export interface BarDatum {
  readonly day: string;
  readonly value: number | null;
}

interface Props {
  readonly data: readonly BarDatum[];
  /** Fixed scale so the eye can compare across days; never auto-zoom a score. */
  readonly min: number;
  readonly max: number;
  readonly format: (v: number) => string;
  /** Horizontal reference lines, e.g. score cut-offs or a baseline. Always labelled. */
  readonly references?: readonly { value: number; label: string }[];
  readonly height?: number;
  readonly accessibilityLabel: string;
  /** A muted line under the headline: what changed over the period. */
  readonly summary?: string;
  /** Said instead of drawing the chart while there is nothing to draw. */
  readonly empty: string;
}

/** Wide enough for "Maintain 40" in the caption size. */
const GUTTER = 72;
/** Half a caption line, to centre a label on its reference line. */
const HALF_LINE = 8;

const weekday = (key: string) =>
  startOfDay(key).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/**
 * Single-series bar chart in one ink colour, led by one day's value. Tap a bar
 * to read it in the headline (the native stand-in for a hover tooltip). Missing
 * days are left as bare track, never drawn as zero.
 */
export function BarChart({ data, min, max, format, references = [], height = 96, accessibilityLabel, summary, empty }: Props) {
  const lastWithValue = [...data].reverse().find((d) => d.value !== null);
  const [selected, setSelected] = useState<string | null>(null);
  const shown = data.find((d) => d.day === selected) ?? lastWithValue;
  const y = (v: number) => ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * height;

  if (!lastWithValue) {
    return (
      <Text variant="small" tone="muted">
        {empty}
      </Text>
    );
  }

  return (
    <Column gap="s">
      <Column>
        <Row justifyContent="space-between" alignItems="baseline" gap="s">
          <Text variant="tileValue" numberOfLines={1} adjustsFontSizeToFit flexShrink={1}>
            {shown?.value != null ? format(shown.value) : '--'}
          </Text>
          <Text variant="small" tone="muted">
            {shown ? weekday(shown.day) : ''}
          </Text>
        </Row>
        {summary ? (
          <Text variant="small" tone="muted">
            {summary}
          </Text>
        ) : null}
      </Column>
      <View accessible accessibilityLabel={accessibilityLabel}>
        <Row gap="s">
          <Row flex={1} height={height} alignItems="flex-end" gap={2}>
            {data.map((d) => (
              <Pressable
                key={d.day}
                onPress={() => setSelected(d.day)}
                hitSlop={{ top: 20, bottom: 8 }}
                style={{ flex: 1, height: '100%' }}
                accessibilityLabel={`${weekday(d.day)}: ${d.value == null ? 'no data' : format(d.value)}`}
              >
                <Column flex={1} justifyContent="flex-end" backgroundColor="track" borderRadius="segment">
                  {d.value !== null && (
                    <Column
                      height={Math.max(2, y(d.value))}
                      backgroundColor="bar"
                      opacity={d.day === shown?.day ? 1 : 0.45}
                      borderRadius="segment"
                    />
                  )}
                </Column>
              </Pressable>
            ))}
            {/* After the bars so the lines draw across them. */}
            {references.map((r) => (
              <Column
                key={r.label}
                pointerEvents="none"
                position="absolute"
                left={0}
                right={0}
                bottom={y(r.value)}
                height={1}
                backgroundColor="muted"
              />
            ))}
          </Row>
          {/* Reference labels live in their own gutter so they never sit on a bar. */}
          <Column width={GUTTER} height={height} pointerEvents="none">
            {references.map((r) => (
              <Text
                key={r.label}
                variant="caption"
                tone="muted"
                numberOfLines={1}
                position="absolute"
                left={0}
                bottom={y(r.value) - HALF_LINE}
              >
                {r.label}
              </Text>
            ))}
          </Column>
        </Row>
      </View>
    </Column>
  );
}
