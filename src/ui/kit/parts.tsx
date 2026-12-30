import type { ComponentProps, ReactNode } from 'react';
import { View, XStack, YStack } from 'tamagui';

import { BANDS, bandFor } from '@/domain/score';
import type { Band } from '@/domain/types';

import { size } from '../tokens';
import { BAND_LABEL } from '../theme';
import { Card, Hairline, Text } from './index';
import { OnBandBlock } from './onBandBlock';

/** The block for the day's call, in the band's pale fill. Name the band inside it (BandPill). */
export function BandBlock({
  band,
  children,
  ...rest
}: { band: Band; children: ReactNode } & Omit<ComponentProps<typeof Card>, 'children'>) {
  return (
    <OnBandBlock.Provider value={true}>
      <Card {...rest} backgroundColor={`${band}Fill`}>
        {children}
      </Card>
    </OnBandBlock.Provider>
  );
}

const pct = (n: number) => `${Math.min(100, Math.max(0, n))}%` as const;
/** Centres something `width` wide on its point, on a line `size.dot` tall. */
const at = (n: number, width: number) =>
  ({ position: 'absolute', left: pct(n), marginLeft: -width / 2, top: (size.dot - width) / 2, width, height: width }) as const;

/**
 * 0 to 100 as an ink line: ticks where Maintain and Push start, a ring at your
 * usual score, a dot at today's. For a BandBlock of the same band.
 */
export function RecoveryScale({ score, usual }: { score: number | null; usual: number | null }) {
  const band = score === null ? null : bandFor(score);
  const spoken = [
    score === null || band === null ? 'No recovery score' : `Recovery ${score} of 100, ${BAND_LABEL[band]}`,
    usual === null ? null : `usual ${usual}`,
  ];
  const zones: { band: Band; from: number; to: number }[] = [
    { band: 'recover', from: 0, to: BANDS.maintain },
    { band: 'maintain', from: BANDS.maintain, to: BANDS.push },
    { band: 'push', from: BANDS.push, to: 100 },
  ];
  return (
    <YStack gap="xs" role="img" aria-label={spoken.filter(Boolean).join(', ')}>
      <View position="relative" height={size.dot}>
        <View position="absolute" left={0} right={0} top={(size.dot - size.rule) / 2} height={size.rule} backgroundColor="ink" />
        {[BANDS.maintain, BANDS.push].map((cut) => (
          <View
            key={cut}
            position="absolute"
            left={pct(cut)}
            top={(size.dot - size.tick) / 2}
            width={size.rule}
            height={size.tick}
            backgroundColor="ink"
          />
        ))}
        {usual === null ? null : (
          <View
            {...at(usual, size.ring)}
            borderRadius={size.ring / 2}
            borderWidth={size.rule}
            borderColor="ink"
            backgroundColor={band ? `${band}Fill` : 'tone'}
          />
        )}
        {score === null || band === null ? null : (
          <View
            {...at(score, size.dot)}
            borderRadius={size.dot / 2}
            borderWidth={size.rule}
            borderColor="ink"
            backgroundColor={band}
          />
        )}
      </View>
      <XStack>
        {zones.map((z) => (
          <View key={z.band} width={pct(z.to - z.from)} paddingLeft={z.from === 0 ? 0 : 'xs'}>
            <Text variant="caption">{BAND_LABEL[z.band]}</Text>
          </View>
        ))}
      </XStack>
    </YStack>
  );
}

/** One number in a block: label, big value, a muted line, and an optional footer above a hairline. */
export function StatTile({
  label,
  value,
  sub,
  footer,
  testID,
}: {
  label: string;
  value: string;
  sub?: string;
  /** A string gets the hairline and small text; anything else is placed as it is. */
  footer?: ReactNode;
  testID?: string;
}) {
  return (
    <Card flex={1} gap={0} testID={testID}>
      <Text variant="label">{label}</Text>
      <Text variant="tileValue" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {sub ? (
        <Text variant="caption" tone="muted">
          {sub}
        </Text>
      ) : null}
      {footer ? (
        <YStack marginTop="auto" paddingTop="m" gap="s">
          {typeof footer === 'string' ? (
            <>
              <Hairline />
              <Text variant="small">{footer}</Text>
            </>
          ) : (
            footer
          )}
        </YStack>
      ) : null}
    </Card>
  );
}

/**
 * Progress in steps: finished ones ink, the one you are on in the band's colour,
 * the rest track. Name the band somewhere on the same screen.
 */
export function ProgressSegments({
  total,
  done,
  band,
  current = done,
}: {
  total: number;
  done: number;
  band: Band;
  /** Index of the step you are on. Defaults to the one after the finished ones. */
  current?: number;
}) {
  return (
    <XStack gap="mark" role="img" aria-label={`${done} of ${total} done`}>
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          flex={1}
          height={size.segment}
          borderRadius="segment"
          backgroundColor={i === current ? band : i < done ? 'ink' : 'track'}
        />
      ))}
    </XStack>
  );
}

/** A small reading under the scale: label, value, and how it compares. */
export function Reading({ label, value, change }: { label: string; value: string; change?: string }) {
  return (
    <YStack flex={1}>
      <Text variant="caption">{label}</Text>
      <Text variant="strong">{value}</Text>
      {change ? <Text variant="caption">{change}</Text> : null}
    </YStack>
  );
}
