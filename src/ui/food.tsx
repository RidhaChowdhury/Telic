import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { FoodItem, Meal } from '@/domain/log';

import { Button, Card, Segmented } from './components';
import { space, type, usePalette } from './theme';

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
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ paddingVertical: space.s, opacity: pressed ? 0.6 : 1, gap: 2 })}
    >
      <Text style={[type.body, { color: p.ink }]} numberOfLines={1}>
        {item.name}
        {item.brand ? <Text style={{ color: p.muted }}> · {item.brand}</Text> : null}
      </Text>
      <Text style={[type.small, { color: p.muted }]} numberOfLines={1}>
        {item.servingLabel} · {macroLine(item)}
      </Text>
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
  const p = usePalette();
  const [qty, setQty] = useState<number>(1);
  const [meal, setMeal] = useState<Meal>(defaultMeal);
  return (
    <Card>
      <Text style={[type.bodyStrong, { color: p.ink }]}>{item.name}</Text>
      <Text style={[type.small, { color: p.muted }]}>
        {item.servingLabel} per serving. {macroLine(item, qty)}
      </Text>
      <Segmented value={qty} options={STEPS.map((s) => ({ label: `${s}×`, value: s }))} onChange={setQty} label="Servings" />
      <Segmented value={meal} options={MEALS} onChange={setMeal} label="Meal" />
      <Button title="Add" onPress={() => onAdd(qty, meal)} />
      <Button title="Cancel" kind="secondary" onPress={onCancel} />
    </Card>
  );
}
