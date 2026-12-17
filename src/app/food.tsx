import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';

import { quickItem, searchFoods } from '@/data/foods';
import { dayKey } from '@/domain/dates';
import { entryNutrients, mealFor, sumFood, type FoodItem, type FoodSource } from '@/domain/log';
import { useLog } from '@/state/LogContext';
import { foodOn, recentFoods } from '@/state/logStore';
import { Button, Card, Divider, Label, Screen } from '@/ui/components';
import { NumberField, TextField } from '@/ui/fields';
import { FoodRow, PortionPicker } from '@/ui/food';
import { space, type, usePalette } from '@/ui/theme';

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
    <Card>
      {items.map((it, i) => (
        <View key={`${it.key}-${i}`}>
          {i > 0 && <Divider />}
          <FoodRow item={it} onPress={() => setPicked({ item: it, source })} />
        </View>
      ))}
    </Card>
  );

  return (
    <Screen>
      <Text style={[type.bodyStrong, { color: p.ink }]}>
        Today: {Math.round(totals.kcal).toLocaleString('en-US')} kcal · {Math.round(totals.proteinG)} g protein
      </Text>

      {picked && (
        <PortionPicker item={picked.item} defaultMeal={mealFor(new Date())} onAdd={add} onCancel={() => setPicked(null)} />
      )}

      <View style={{ gap: space.s }}>
        <TextField value={query} onChangeText={setQuery} placeholder="Search foods" onSubmit={search} />
        <View style={{ flexDirection: 'row', gap: space.s }}>
          <View style={{ flex: 1 }}>
            <Button title="Search" onPress={search} />
          </View>
          {Platform.OS !== 'web' && (
            <View style={{ flex: 1 }}>
              <Button title="Scan barcode" kind="secondary" onPress={() => router.push('/scan')} />
            </View>
          )}
        </View>
      </View>

      {busy && <ActivityIndicator color={p.muted} />}
      {error && <Text style={[type.small, { color: p.muted }]}>Search did not work: {error}</Text>}
      {results && !busy && (
        <View style={{ gap: space.s }}>
          <Label>Results</Label>
          {results.length > 0 ? (
            list(results, 'search')
          ) : (
            <Text style={[type.small, { color: p.muted }]}>Nothing found. Try fewer words, or use quick add.</Text>
          )}
        </View>
      )}

      {!results && recents.length > 0 && (
        <View style={{ gap: space.s }}>
          <Label>Recent</Label>
          {list(recents, 'recent')}
        </View>
      )}

      <View style={{ gap: space.s }}>
        <Label>Quick add</Label>
        {quick ? (
          <Card>
            <TextField value={quick.name} onChangeText={(name) => setQuick({ ...quick, name })} placeholder="What was it?" />
            <View style={{ flexDirection: 'row', gap: space.m }}>
              <NumberField value={quick.kcal} onCommit={(kcal) => setQuick({ ...quick, kcal })} suffix="kcal" accessibilityLabel="Calories" />
              <NumberField value={quick.protein} onCommit={(protein) => setQuick({ ...quick, protein })} suffix="g protein" accessibilityLabel="Protein" />
            </View>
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
      </View>

      {entries.length > 0 && (
        <View style={{ gap: space.s }}>
          <Label>Logged today</Label>
          <Card>
            {entries.map((e, i) => (
              <View key={e.id}>
                {i > 0 && <Divider />}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, paddingVertical: space.xs }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[type.body, { color: p.ink }]} numberOfLines={1}>
                      {e.item.name}
                      {e.quantity !== 1 ? ` × ${e.quantity}` : ''}
                    </Text>
                    <Text style={[type.small, { color: p.muted }]}>
                      {e.meal} · {Math.round(entryNutrients(e).kcal)} kcal
                    </Text>
                  </View>
                  <Pressable onPress={() => removeFood(e.id)} accessibilityRole="button" accessibilityLabel={`Remove ${e.item.name}`}>
                    <Text style={[type.small, { color: p.muted, textDecorationLine: 'underline' }]}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </Card>
        </View>
      )}
    </Screen>
  );
}
