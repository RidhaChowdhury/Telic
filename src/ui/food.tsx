import { useState } from 'react';
import { Pressable } from 'react-native';

import type { FoodItem, Meal } from '@/domain/log';

import { Segmented } from './components';
import { Button, Card, Column, Text } from './kit';
import { size } from './theme';

const MEALS: readonly { label: string; value: Meal }[] = [
  { label: 'Breakfast', value: 'breakfast' },
  { label: 'Lunch', value: 'lunch' },
  { label: 'Dinner', value: 'dinner' },
  { label: 'Snack', value: 'snack' },
];

const STEPS = [0.5, 1, 1.5, 2, 3] as const;

export function macroLine(item: FoodItem, qty = 1): string {
  const n = item.perServing;
  const part = (x: number | null, unit: string) => (x === null ? null : `${Math.round(x * qty)} ${unit}`);
  return [`${Math.round(n.kcal * qty)} kcal`, part(n.proteinG, 'g protein'), part(n.carbsG, 'g carbs'), part(n.fatG, 'g fat')]
    .filter(Boolean)
    .join(' · ');
}

export function FoodRow({ item, onPress }: { item: FoodItem; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <Column minHeight={size.row} justifyContent="center" paddingVertical="s">
        <Text numberOfLines={1}>
          {item.name}
          {item.brand ? <Text tone="muted"> · {item.brand}</Text> : null}
        </Text>
        <Text variant="small" tone="muted" numberOfLines={1}>
          {item.servingLabel} · {macroLine(item)}
        </Text>
      </Column>
    </Pressable>
  );
}

/** Pick servings and meal, then add. Shown inline under the chosen food. */
export function PortionPicker({
  item,
  defaultMeal,
  onAdd,
  onCancel,
}: {
  item: FoodItem;
  defaultMeal: Meal;
  onAdd: (quantity: number, meal: Meal) => void;
  onCancel: () => void;
}) {
  const [qty, setQty] = useState<number>(1);
  const [meal, setMeal] = useState<Meal>(defaultMeal);
  return (
    <Card>
      <Text variant="title">{item.name}</Text>
      <Text variant="small" tone="muted">
        {item.servingLabel} per serving. {macroLine(item, qty)}
      </Text>
      <Segmented value={qty} options={STEPS.map((s) => ({ label: `${s}×`, value: s }))} onChange={setQty} label="Servings" />
      <Segmented value={meal} options={MEALS} onChange={setMeal} label="Meal" />
      <Button title="Add" onPress={() => onAdd(qty, meal)} />
      <Button title="Cancel" kind="quiet" onPress={onCancel} />
    </Card>
  );
}
