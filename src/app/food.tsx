import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable } from 'react-native';

import { quickItem, searchFoods } from '@/data/foods';
import { dayKey } from '@/domain/dates';
import { entryNutrients, mealFor, sumFood, type FoodItem, type FoodSource } from '@/domain/log';
import { useLog } from '@/state/LogContext';
import { foodOn, recentFoods } from '@/state/logStore';
import { Screen } from '@/ui/components';
import { NumberField, TextField } from '@/ui/fields';
import { FoodRow, PortionPicker } from '@/ui/food';
import { Button, Card, Column, Hairline, Label, Row, Text } from '@/ui/kit';
import { size, usePalette } from '@/ui/theme';

/**
 * Food logger. Recents first because most meals repeat; search runs on
 * submit, not per keystroke (Open Food Facts limits full-text search to a few
 * requests a minute); barcode opens the camera; quick add takes just calories.
 */
export default function Food() {
  const p = usePalette();
  const { state, logFood, removeFood } = useLog();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoodItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ item: FoodItem; source: FoodSource } | null>(null);
  const [quick, setQuick] = useState<{ name: string; kcal: number | null; protein: number | null } | null>(null);
  const abort = useRef<AbortController | null>(null);

  const today = dayKey(new Date());
  const entries = foodOn(state, today);
  const totals = sumFood(entries);
  const recents = recentFoods(state);

  const search = async () => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setBusy(true);
    setError(null);
    try {
      setResults(await searchFoods(query, ctl.signal));
    } catch (e) {
      if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (abort.current === ctl) setBusy(false);
    }
  };

  const add = (qty: number, meal: ReturnType<typeof mealFor>) => {
    if (!picked) return;
    logFood(picked.item, qty, picked.source, meal);
    setPicked(null);
  };

  const list = (items: readonly FoodItem[], source: FoodSource) => (
    <Column>
      {items.map((it, i) => (
        <Column key={`${it.key}-${i}`}>
          <Hairline />
          <FoodRow item={it} onPress={() => setPicked({ item: it, source })} />
        </Column>
      ))}
    </Column>
  );

  return (
    <Screen>
      <Card>
        <Column
          gap="s"
          accessible
          aria-label={`Today: ${Math.round(totals.kcal).toLocaleString('en-US')} kcal · ${Math.round(totals.proteinG)} g protein`}
        >
          <Label>Today</Label>
          <Row alignItems="baseline" gap="s">
            <Text variant="tileValue" numberOfLines={1} adjustsFontSizeToFit flexShrink={1}>
              {Math.round(totals.kcal).toLocaleString('en-US')}
            </Text>
            <Text variant="value" tone="muted">
              kcal
            </Text>
          </Row>
          <Hairline />
          <Row alignItems="baseline" justifyContent="space-between" gap="m">
            <Text>Protein</Text>
            <Text variant="value">{Math.round(totals.proteinG)} g</Text>
          </Row>
        </Column>
        {(
          [
            ['Carbs', totals.carbsG],
            ['Fat', totals.fatG],
          ] as const
        ).map(([name, grams]) => (
          <Column key={name} gap="s" accessible aria-label={`${name} ${Math.round(grams)} g`}>
            <Hairline />
            <Row alignItems="baseline" justifyContent="space-between" gap="m">
              <Text>{name}</Text>
              <Text variant="value">{Math.round(grams)} g</Text>
            </Row>
          </Column>
        ))}
      </Card>

      {picked && (
        <PortionPicker item={picked.item} defaultMeal={mealFor(new Date())} onAdd={add} onCancel={() => setPicked(null)} />
      )}

      <Column gap="s">
        <TextField value={query} onChangeText={setQuery} placeholder="Search foods" onSubmit={search} />
        <Row gap="s">
          <Column flex={1}>
            <Button title="Search" compact onPress={search} />
          </Column>
          {Platform.OS !== 'web' && (
            <Column flex={1}>
              <Button title="Scan barcode" kind="secondary" onPress={() => router.push('/scan')} />
            </Column>
          )}
        </Row>
      </Column>

      {busy && <ActivityIndicator color={p.muted} />}
      {error && (
        <Text variant="small" tone="muted">
          Search did not work: {error}
        </Text>
      )}
      {results && !busy && (
        <Column gap="s">
          <Label>Results</Label>
          {results.length > 0 ? (
            list(results, 'search')
          ) : (
            <Text variant="small" tone="muted">
              Nothing found. Try fewer words, or use quick add.
            </Text>
          )}
        </Column>
      )}

      {!results && recents.length > 0 && (
        <Column gap="s">
          <Label>Recent</Label>
          {list(recents, 'recent')}
        </Column>
      )}

      <Column gap="s">
        <Label>Quick add</Label>
        {quick ? (
          <Card>
            <TextField value={quick.name} onChangeText={(name) => setQuick({ ...quick, name })} placeholder="What was it?" />
            <Row gap="m" flexWrap="wrap">
              <NumberField value={quick.kcal} onCommit={(kcal) => setQuick({ ...quick, kcal })} suffix="kcal" accessibilityLabel="Calories" />
              <NumberField value={quick.protein} onCommit={(protein) => setQuick({ ...quick, protein })} suffix="g protein" accessibilityLabel="Protein" />
            </Row>
            <Button
              title="Add"
              onPress={() => {
                if (!quick.kcal) return;
                logFood(quickItem(quick.name, quick.kcal, quick.protein), 1, 'quick');
                setQuick(null);
              }}
            />
          </Card>
        ) : (
          <Button title="Add calories by hand" kind="secondary" onPress={() => setQuick({ name: '', kcal: null, protein: null })} />
        )}
      </Column>

      {entries.length > 0 && (
        <Column gap="s">
          <Label>Logged today</Label>
          <Column>
            {entries.map((e) => (
              <Column key={e.id}>
                <Hairline />
                <Row alignItems="center" gap="s" minHeight={size.row} paddingVertical="s">
                  <Column flex={1}>
                    <Text numberOfLines={1}>
                      {e.item.name}
                      {e.quantity !== 1 ? ` × ${e.quantity}` : ''}
                    </Text>
                    <Text variant="small" tone="muted">
                      {e.meal} · {Math.round(entryNutrients(e).kcal)} kcal
                    </Text>
                  </Column>
                  <Pressable
                    onPress={() => removeFood(e.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${e.item.name}`}
                    style={({ pressed }) => ({
                      minHeight: size.tap,
                      minWidth: size.tap,
                      alignItems: 'flex-end',
                      justifyContent: 'center',
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Text variant="small" tone="muted" textDecorationLine="underline">
                      Remove
                    </Text>
                  </Pressable>
                </Row>
              </Column>
            ))}
          </Column>
        </Column>
      )}
    </Screen>
  );
}
