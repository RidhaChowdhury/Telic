import { dayKey } from '@/domain/dates';
import { formatDrink, formatWater, ofTarget, type WaterUnit } from '@/domain/water';

import { useLog } from './LogContext';
import { waterOn } from './logStore';

/** Today's water, the same for every screen that shows it. */
export function useWater(): {
  ready: boolean;
  unit: WaterUnit;
  totalMl: number;
  targetMl: number;
  /** "16 oz" */
  total: string;
  /** "16 oz of 85 oz" */
  progress: string;
  /** 0 to 1. */
  share: number;
  /** The drink added last today, for Undo. */
  last: { id: string; amount: string } | null;
  add: (ml: number) => void;
  undo: () => void;
} {
  const { ready, state, addWater, removeWater } = useLog();
  const today = dayKey(new Date());
  // Pounds means fluid ounces for water too.
  const unit: WaterUnit = state.profile.weightUnit === 'lb' ? 'oz' : 'ml';
  const totalMl = waterOn(state, today);
  const targetMl = state.profile.waterTargetMl;
  const newest = state.water.filter((w) => w.day === today).at(-1);
  return {
    ready,
    unit,
    totalMl,
    targetMl,
    total: formatWater(totalMl, unit),
    progress: ofTarget(totalMl, targetMl, unit),
    share: targetMl > 0 ? Math.min(1, totalMl / targetMl) : 0,
    last: newest ? { id: newest.id, amount: formatDrink(newest.ml, unit) } : null,
    add: addWater,
    undo: () => {
      if (newest) removeWater(newest.id);
    },
  };
}
