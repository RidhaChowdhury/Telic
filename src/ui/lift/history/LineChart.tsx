import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';

import type { WeightUnit } from '@/domain/log';
import { fontFamily, size, space, type, weight } from '@/ui/tokens';
import { usePalette } from '@/ui/theme';

import { axisNumber, chartSummary, layoutLine, type Metric, type Point } from './chartMath';

const HEIGHT = size.tap * 4;
const LEFT = space.xl + space.s;
const FEW = 12;

/**
 * One ink line over time. Gridlines at the bottom, middle and top of the
 * scale, dates underneath, and the last point marked with its value. With
 * many sessions the line stands alone; with a few, every session has a dot.
 */
export function LineChart({ series, metric, unit }: { series: readonly Point[]; metric: Metric; unit: WeightUnit }) {
  const p = usePalette();
  const [width, setWidth] = useState(0);
  const box = { width, height: HEIGHT, left: LEFT, right: space.m, top: space.l, bottom: space.l + space.s };
  const l = layoutLine(series, box);
  const last = l.points[l.points.length - 1];
  const font = type.caption.fontSize;
  return (
    <View
      testID="history-chart"
      accessible
      accessibilityRole="image"
      accessibilityLabel={chartSummary(series, metric, unit)}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height: HEIGHT }}
    >
      {width > 0 && last ? (
        <Svg width={width} height={HEIGHT}>
          {l.grid.map((g) => (
            <Line key={g.y} x1={LEFT} x2={width - space.m} y1={g.y} y2={g.y} stroke={p.hairline} strokeWidth={1} />
          ))}
          {l.grid.map((g) => (
            <SvgText
              key={`t${g.y}`}
              x={LEFT - space.s}
              y={g.y + font / 3}
              fontFamily={fontFamily}
              fontSize={font}
              fill={p.muted}
              textAnchor="end"
            >
              {axisNumber(g.value)}
            </SvgText>
          ))}
          {l.xTicks.map((t) => (
            <SvgText
              key={t.label + t.x}
              x={t.x}
              y={HEIGHT - space.xs}
              fontFamily={fontFamily}
              fontSize={font}
              fill={p.muted}
              textAnchor={t.x > width - space.xl ? 'end' : 'middle'}
            >
              {t.label}
            </SvgText>
          ))}
          {l.points.length > 1 ? (
            <Polyline
              points={l.points.map((q) => `${q.x},${q.y}`).join(' ')}
              fill="none"
              stroke={p.ink}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}
          {l.points.length <= FEW
            ? l.points.slice(0, -1).map((q) => <Circle key={q.day + q.x} cx={q.x} cy={q.y} r={3} fill={p.ink} />)
            : null}
          <Circle cx={last.x} cy={last.y} r={5} fill={p.ink} stroke={p.page} strokeWidth={2} />
          <SvgText
            x={last.x}
            y={last.y - space.s - 2}
            fontFamily={fontFamily}
            fontSize={type.small.fontSize}
            fontWeight={weight.strong}
            fill={p.ink}
            textAnchor={last.x > width * 0.7 ? 'end' : 'middle'}
          >
            {axisNumber(last.v)}
          </SvgText>
        </Svg>
      ) : null}
    </View>
  );
}
