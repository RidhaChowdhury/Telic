import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { startOfDay } from '@/domain/dates';
import { Column, Hairline, Row, Text } from '@/ui/kit';
import { size, space, type } from '@/ui/tokens';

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
  /** The screen's most important chart gets the larger headline. */
  readonly lead?: boolean;
}

/** Column for the reference labels, wide enough for "Maintain 40" in the caption size. No token fits. */
const GUTTER = 72;

const weekday = (key: string) =>
  startOfDay(key).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/**
 * Single-series bar chart in one ink colour, led by one day's value. Tap a bar
 * to read it in the headline (the native stand-in for a hover tooltip). Missing
 * days are left as bare track, never drawn as zero.
 */
export function BarChart({
  data,
  min,
  max,
  format,
  references = [],
  height = size.control * 2,
  accessibilityLabel,
  summary,
  empty,
  lead,
}: Props) {
  const lastWithValue = [...data].reverse().find((d) => d.value !== null);
  const [selected, setSelected] = useState<string | null>(null);
  const shown = data.find((d) => d.day === selected) ?? lastWithValue;
  const y = (v: number) => ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * height;

  if (!lastWithValue) {
    return (
      <View accessible accessibilityLabel={accessibilityLabel}>
        <Text variant="small" tone="muted">
          {empty}
        </Text>
      </View>
    );
  }

  return (
    <Column gap="s">
      <Column>
        <Row justifyContent="space-between" alignItems="baseline" gap="s">
          <Text variant={lead ? 'largeTitle' : 'tileValue'} numberOfLines={1} adjustsFontSizeToFit flexShrink={1}>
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
          <Row flex={1} height={height} alignItems="flex-end" gap={size.rule}>
            {data.map((d) => (
              <Pressable
                key={d.day}
                onPress={() => setSelected(d.day)}
                hitSlop={{ top: space.l, bottom: space.s }}
                style={{ flex: 1, height: '100%' }}
                accessibilityLabel={`${weekday(d.day)}: ${d.value == null ? 'no data' : format(d.value)}`}
              >
                <Column flex={1} justifyContent="flex-end" backgroundColor="track" borderRadius="segment">
                  {d.value !== null && (
                    <Column
                      height={Math.max(size.rule, y(d.value))}
                      backgroundColor="bar"
                      opacity={d.day === shown?.day ? 1 : 0.45}
                      borderRadius="segment"
                    />
                  )}
                </Column>
              </Pressable>
            ))}
            {/* After the bars so the lines draw across them; the tone edges keep a line clear of a bar of similar shade. */}
            {references.map((r) => (
              <Column
                key={r.label}
                pointerEvents="none"
                position="absolute"
                left={0}
                right={0}
                bottom={y(r.value) - 1}
                borderTopWidth={1}
                borderBottomWidth={1}
                borderColor="tone"
              >
                <Hairline backgroundColor="muted" />
              </Column>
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
                bottom={y(r.value) - type.caption.lineHeight / 2}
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
