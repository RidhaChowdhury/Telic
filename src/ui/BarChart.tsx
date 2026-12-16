import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { startOfDay } from '@/domain/dates';

import { space, type, usePalette } from './theme';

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
}

const GUTTER = 64;

const weekday = (key: string) =>
  startOfDay(key).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/**
 * Single-series bar chart in one ink colour. Tap a bar to read its value in
 * the header (the native stand-in for a hover tooltip). Missing days are
 * left as gaps, never drawn as zero.
 */
export function BarChart({ data, min, max, format, references = [], height = 120, accessibilityLabel }: Props) {
  const p = usePalette();
  const lastWithValue = [...data].reverse().find((d) => d.value !== null);
  const [selected, setSelected] = useState<string | null>(null);
  const shown = data.find((d) => d.day === selected) ?? lastWithValue;
  const y = (v: number) => ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * height;

  return (
    <View style={{ gap: space.s }} accessible accessibilityLabel={accessibilityLabel}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={[type.value, { color: p.ink }]}>{shown?.value != null ? format(shown.value) : '--'}</Text>
        <Text style={[type.small, { color: p.muted }]}>{shown ? weekday(shown.day) : ''}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: space.s }}>
        <View style={{ flex: 1, height, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
          {references.map((r) => (
            <View
              key={r.label}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: y(r.value),
                height: StyleSheet.hairlineWidth,
                backgroundColor: p.muted,
                opacity: 0.6,
                zIndex: 1,
              }}
            />
          ))}
          {data.map((d) => {
            const isShown = d.day === shown?.day;
            return (
              <Pressable
                key={d.day}
                onPress={() => setSelected(d.day)}
                hitSlop={{ top: 20, bottom: 8 }}
                style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}
                accessibilityLabel={`${weekday(d.day)}: ${d.value == null ? 'no data' : format(d.value)}`}
              >
                {d.value !== null && (
                  <View
                    style={{
                      height: Math.max(2, y(d.value)),
                      backgroundColor: p.bar,
                      opacity: isShown ? 1 : 0.35,
                      borderTopLeftRadius: 3,
                      borderTopRightRadius: 3,
                    }}
                  />
                )}
              </Pressable>
            );
          })}
        </View>
        {/* Reference labels live in their own gutter so they never sit on a bar. */}
        <View style={{ width: GUTTER, height }} pointerEvents="none">
          {references.map((r) => (
            <Text
              key={r.label}
              numberOfLines={1}
              style={[type.small, { color: p.muted, fontSize: 11, position: 'absolute', left: 0, bottom: y(r.value) - 7 }]}
            >
              {r.label}
            </Text>
          ))}
        </View>
      </View>
      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: p.hairline, marginRight: GUTTER + space.s }} />
    </View>
  );
}
