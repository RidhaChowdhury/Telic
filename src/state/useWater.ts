import { useRef } from 'react';

import { dayKey } from '@/domain/dates';
import { formatDrink, formatWater, ofTarget, type WaterUnit } from '@/domain/water';

import { useLog, useLogActions } from './LogContext';
import { lastDrinkOn, waterOn } from './water';

/** The next drink takes the place of the one that went, under the same finger. A double tap means one undo. */
const DOUBLE_TAP_MS = 500;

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
  const ready = useLog((s) => s.ready);
  const water = useLog((s) => s.log.water);
  const weightUnit = useLog((s) => s.log.profile.weightUnit);
  const targetMl = useLog((s) => s.log.profile.waterTargetMl);
  const { addWater, removeWater } = useLogActions();
  const today = dayKey(new Date());
  // Pounds means fluid ounces for water too.
  const unit: WaterUnit = weightUnit === 'lb' ? 'oz' : 'ml';
  const totalMl = waterOn({ water }, today);
  const newest = lastDrinkOn({ water }, today);
  const undone = useRef(0);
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
      if (!newest || Date.now() - undone.current < DOUBLE_TAP_MS) return;
      undone.current = Date.now();
      removeWater(newest.id);
    },
  };
}
