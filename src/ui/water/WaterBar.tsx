import { Column, Row } from '@/ui/kit';
import { size } from '@/ui/tokens';

const pct = (part: number, whole: number) => `${whole > 0 ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0}%` as const;

/** Today's water against the target: what is logged, then what this drink would add. The line above says it in words. */
export function WaterBar({ loggedMl, addingMl, targetMl }: { loggedMl: number; addingMl: number; targetMl: number }) {
  const logged = Math.min(loggedMl, targetMl);
  return (
    <Row height={size.segment} borderRadius="segment" backgroundColor="track" overflow="hidden">
      <Column width={pct(logged, targetMl)} height={size.segment} backgroundColor="muted" />
      <Column width={pct(Math.min(addingMl, targetMl - logged), targetMl)} height={size.segment} backgroundColor="ink" />
    </Row>
  );
}
