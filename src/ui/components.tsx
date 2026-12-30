import { useContext, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View, type TextStyle } from 'react-native';
import { HeaderShownContext } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CoachLine, Directive } from '@/domain/coach';
import { formatDuration } from '@/domain/dates';
import type { ComponentResult, RecoveryResult } from '@/domain/types';
import { BandBlock, BandPill, Column, Card as KitCard, Reading, RecoveryScale, Row, Text as KitText } from '@/ui/kit';

import { BAND_LABEL, radius, size, space, type, usePalette } from './theme';

export function Screen({
  children,
  onRefresh,
  refreshing,
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  // Under a navigation header iOS already insets the scroll view, so adding the
  // status bar again left an empty band above the content.
  const underHeader = useContext(HeaderShownContext);
  return (
    <ScrollView
      style={{ backgroundColor: p.page }}
      // Dragging closes the keyboard, or a button at the end of a form stays behind it.
      keyboardDismissMode="on-drag"
      contentContainerStyle={{
        paddingTop: (underHeader ? 0 : insets.top) + space.m,
        paddingBottom: space.xl,
        paddingHorizontal: space.m,
        gap: space.l,
      }}
      refreshControl={
        onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={p.muted} /> : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

export function Label({ children, style }: { children: ReactNode; style?: TextStyle }) {
  const p = usePalette();
  return <Text style={[type.h2, { color: p.ink }, style]}>{children}</Text>;
}

export function Card({ children, testID }: { children: ReactNode; testID?: string }) {
  const p = usePalette();
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: p.tone,
        borderRadius: radius.card,
        padding: space.m,
        gap: space.s,
      }}
    >
      {children}
    </View>
  );
}

const CONFIDENCE_NOTE: Record<RecoveryResult['confidence'], string | null> = {
  full: null,
  partial: 'Partial score: one or more inputs missing.',
  calibrating: 'Calibrating: under 7 days of HRV and resting HR history. Sleep only for now.',
  none: null,
};

/** The readings under the scale: today's value and its change against your usual. */
function readingsOf({ hrv, restingHr, sleep }: RecoveryResult['components']) {
  const change = (c: ComponentResult) => {
    if (c.state !== 'ok' || c.value === null || c.baseline === null) return undefined;
    const d = Math.round(c.value - c.baseline);
    return `${d === 0 ? '±' : d < 0 ? '−' : '+'}${Math.abs(d)}`;
  };
  const out: { label: string; value: string; change?: string }[] = [];
  if (hrv.value !== null) out.push({ label: 'HRV', value: `${Math.round(hrv.value)} ms`, change: change(hrv) });
  if (restingHr.value !== null)
    out.push({ label: 'Resting HR', value: `${Math.round(restingHr.value)} bpm`, change: change(restingHr) });
  if (sleep.value !== null)
    out.push({
      label: 'Sleep',
      value: formatDuration(sleep.value),
      change: sleep.baseline !== null ? `of ${formatDuration(sleep.baseline)}` : undefined,
    });
  return out;
}

/**
 * The day's call as one block: the score in large type, the 0-100 scale and,
 * when asked, the readings behind it. In the band's fill when there is a score,
 * a plain tone block when there is not.
 */
export function ScoreBlock({
  result,
  usual = null,
  sentence,
  detail,
  readings,
}: {
  result: RecoveryResult | null;
  /** The person's usual score, when there is enough history to say. */
  usual?: number | null;
  /** The day's call in a few words, beside the score. */
  sentence?: string;
  /** Says what is missing. Replaces the confidence note. */
  detail?: string;
  readings?: boolean;
}) {
  const score = result?.score ?? null;
  const band = result?.band ?? null;
  const note = detail ?? (result ? CONFIDENCE_NOTE[result.confidence] : null);
  const shown = readings && result ? readingsOf(result.components) : [];
  const body = (
    <>
      <Row justifyContent="space-between" alignItems="center" gap="s" minHeight={size.pill}>
        <KitText variant="label" flexShrink={1}>
          {usual === null ? 'Recovery' : `Recovery · usual ${usual}`}
        </KitText>
        {band && <BandPill band={band} label={BAND_LABEL[band]} />}
      </Row>
      <Row alignItems="center" gap="m">
        {/* Only the number is grouped, so the sentence beside it is still read. */}
        <View
          accessible
          accessibilityLabel={
            score === null || band === null ? 'No recovery score' : `Recovery ${score} of 100, ${BAND_LABEL[band]}`
          }
        >
          <KitText variant="hero">{score ?? '--'}</KitText>
        </View>
        {sentence ? (
          <KitText variant="call" flex={1}>
            {sentence}
          </KitText>
        ) : null}
      </Row>
      <RecoveryScale score={score} usual={usual} />
      {note ? (
        <KitText variant="small" tone="muted">
          {note}
        </KitText>
      ) : null}
      {shown.length > 0 && (
        <Column gap="s">
          <Column height={1} backgroundColor="ink" />
          <Row gap="s">
            {shown.map((r) => (
              <Reading key={r.label} {...r} />
            ))}
          </Row>
        </Column>
      )}
    </>
  );
  return band ? <BandBlock band={band}>{body}</BandBlock> : <KitCard>{body}</KitCard>;
}

function Line({ line, index }: { line: CoachLine; index: number }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', gap: space.s }}>
      <Text style={[type.body, { color: p.muted, width: 18 }]}>{index + 1}.</Text>
      <Text style={[type.body, { color: p.ink, flex: 1 }]}>{line.text}</Text>
    </View>
  );
}

export function DirectiveCard({ directive }: { directive: Directive }) {
  const p = usePalette();
  return (
    <Card>
      <Label>{"Today's call"}</Label>
      <Text style={[type.title, { color: p.ink }]}>{directive.call}</Text>
      <Text style={[type.body, { color: p.ink }]}>{directive.training}</Text>
      {directive.lines.length > 0 && <View style={{ height: 1, backgroundColor: p.hairline, marginVertical: space.xs }} />}
      {directive.lines.map((l, i) => (
        <Line key={l.id} line={l} index={i} />
      ))}
    </Card>
  );
}

export function MetricRow({
  label,
  value,
  detail,
  last,
  textValue,
}: {
  label: string;
  value: string;
  detail?: string;
  last?: boolean;
  /** Words rather than a number: smaller, so it doesn't shout. */
  textValue?: boolean;
}) {
  const p = usePalette();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        minHeight: size.row,
        paddingVertical: space.gap,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: p.hairline,
        gap: space.m,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { color: p.ink }]}>{label}</Text>
        {detail ? <Text style={[type.small, { color: p.muted }]}>{detail}</Text> : null}
      </View>
      <Text style={[textValue ? type.bodyStrong : type.value, { color: p.ink }]}>{value}</Text>
    </View>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary';
}) {
  const p = usePalette();
  const primary = kind === 'primary';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        minHeight: primary ? size.button : size.tap,
        paddingVertical: space.s,
        paddingHorizontal: space.m,
        borderRadius: primary ? radius.l : radius.m,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: primary ? p.ink : 'transparent',
        borderWidth: primary ? 0 : 1,
        borderColor: p.ink,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text style={[type.bodyStrong, { color: primary ? p.onInk : p.ink }]}>{title}</Text>
    </Pressable>
  );
}

/** Small rounded label for the Daily Call's reasons. Tone is shown in words too, never colour alone. */
export function Chip({ label, tone = 'neutral' }: { label: string; tone?: 'good' | 'neutral' | 'watch' }) {
  const p = usePalette();
  const color = tone === 'good' ? p.band.push : tone === 'watch' ? p.band.recover : p.muted;
  return (
    <View
      style={{
        minHeight: size.pill,
        paddingHorizontal: space.gap,
        borderRadius: radius.pill,
        backgroundColor: p.lift,
        borderWidth: 1,
        borderColor: p.hairline,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.bar,
      }}
    >
      {tone !== 'neutral' && <View style={{ width: 6, height: 6, borderRadius: radius.segment, backgroundColor: color }} />}
      <Text style={[type.small, { color: p.ink }]}>{label}</Text>
    </View>
  );
}

export function Divider() {
  const p = usePalette();
  return <View style={{ height: 1, backgroundColor: p.hairline, marginVertical: space.xs }} />;
}

/** One-of-N picker. Options are short words. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T | null;
  options: readonly { label: string; value: T }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' }} accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => ({
              minHeight: size.tap,
              justifyContent: 'center',
              paddingHorizontal: space.m - space.xs,
              borderRadius: radius.m,
              borderWidth: 1,
              borderColor: on ? p.ink : p.hairline,
              backgroundColor: on ? p.ink : p.lift,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text style={[type.h2, { color: on ? p.onInk : p.ink }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Thin progress bar with an optional target tick. Value and max in the same unit. */
export function Meter({ value, max }: { value: number; max: number }) {
  const p = usePalette();
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <View style={{ height: size.segment, borderRadius: radius.segment, backgroundColor: p.track, overflow: 'hidden' }}>
      <View style={{ width: `${pct * 100}%`, height: size.segment, backgroundColor: p.bar }} />
    </View>
  );
}
