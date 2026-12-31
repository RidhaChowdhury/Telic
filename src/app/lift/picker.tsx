import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';

import type { Exercise } from '@/domain/lifting';
import { LIBRARY, recentLifts } from '@/state/exercises';
import { useLifting } from '@/state/useLifting';
import { useLog } from '@/state/LogContext';
import { AddIcon, Button, Column, Field, Label, Text } from '@/ui/kit';
import { FilterChips } from '@/ui/lift/picker/FilterChips';
import { HeaderButton } from '@/ui/lift/picker/HeaderButton';
import { canCreate, filtering, NO_FILTERS, pickerItems, type Filters, type PickerItem } from '@/ui/lift/picker/pickerList';
import { PickerRow } from '@/ui/lift/picker/PickerRow';
import { usePalette } from '@/ui/theme';
import { space } from '@/ui/tokens';

/** Pick lifts for the workout or a routine. Several in the order tapped, or one to swap. */
export default function ExercisePicker() {
  const params = useLocalSearchParams<{ for?: string; id?: string; replace?: string; created?: string }>();
  const { for: target, id: routineId, replace, created } = params;
  const swapping = replace !== undefined && replace !== '';
  const p = usePalette();
  const sessions = useLog((s) => s.log.sessions);
  const customExercises = useLog((s) => s.log.customExercises);
  const { unit, addToWorkout, addToRoutine } = useLifting();

  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [seenCreated, setSeenCreated] = useState<string | undefined>();
  // Typing and tapping a chip show at once, and the list follows when there is time.
  const listed = useDeferredValue(useMemo(() => ({ query, filters }), [query, filters]));

  // What is asked for changed, so the best match is at the top again, not wherever the old list was scrolled to.
  const list = useRef<FlatList<PickerItem>>(null);
  const toTop = useCallback(() => list.current?.scrollToOffset({ offset: 0, animated: false }), []);
  const search = useCallback(
    (text: string) => {
      setQuery(text);
      toTop();
    },
    [toTop],
  );
  const filter = useCallback(
    (f: Filters) => {
      setFilters(f);
      toTop();
    },
    [toTop],
  );

  // A lift just made on the create screen comes back picked, and in sight: found by its name, with no filter over it.
  if (created && created !== seenCreated) {
    setSeenCreated(created);
    setQuery(customExercises.find((e) => e.id === created)?.name ?? '');
    setFilters(NO_FILTERS);
    if (!swapping) setPicked((list) => (list.includes(created) ? list : [...list, created]));
  }

  // Saving changes the workout, which makes a new `commit` before this screen is gone: only the first one counts.
  const committed = useRef(false);
  const commit = useCallback(
    (ids: readonly string[]) => {
      if (ids.length === 0 || committed.current) return;
      committed.current = true;
      if (target === 'routine' && routineId) addToRoutine(routineId, ids, swapping ? replace : undefined);
      else addToWorkout(ids, swapping ? Number(replace) : undefined);
      router.back();
    },
    [target, routineId, replace, swapping, addToRoutine, addToWorkout],
  );

  // Swapping has no selection: a lift made for the swap replaces the old one at once.
  useEffect(() => {
    if (swapping && created) commit([created]);
  }, [swapping, created, commit]);

  const onPress = useCallback(
    (id: string) => {
      if (swapping) commit([id]);
      else setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
    },
    [swapping, commit],
  );

  const all = useMemo<readonly Exercise[]>(() => [...LIBRARY, ...customExercises], [customExercises]);
  const recents = useMemo(() => recentLifts(sessions), [sessions]);
  const items = useMemo(() => pickerItems({ ...listed, all, recents, unit }), [listed, all, recents, unit]);

  const order = useMemo(() => new Map(picked.map((id, i) => [id, i + 1])), [picked]);
  const typed = query.trim();
  const filtered = filtering(listed.filters);
  const nothing = listed.query.trim()
    ? `No lifts match "${listed.query.trim()}"${filtered ? ' with these filters' : ''}.`
    : 'No lifts match these filters.';

  return (
    <View style={{ flex: 1, backgroundColor: p.page }}>
      <Stack.Screen
        options={{
          title: swapping ? 'Swap lift' : 'Add lifts',
          headerLeft: () => <HeaderButton testID="picker-cancel" label="Cancel" onPress={() => router.back()} />,
          headerRight: swapping
            ? undefined
            : () => (
                <Button
                  compact
                  testID="picker-add"
                  title={picked.length ? `Add ${picked.length}` : 'Add'}
                  disabled={picked.length === 0}
                  onPress={() => commit(picked)}
                />
              ),
        }}
      />
      <Column paddingHorizontal="m" paddingTop="m" paddingBottom="s" gap="s">
        <Field
          search
          label="Search lifts"
          placeholder="Search lifts"
          value={query}
          onChangeText={search}
          testID="picker-search"
        />
        <FilterChips value={filters} onChange={filter} />
      </Column>
      <FlatList
        ref={list}
        data={items}
        extraData={order}
        keyExtractor={(i) => i.key}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews
        contentContainerStyle={{ paddingHorizontal: space.m, paddingBottom: space.xl }}
        renderItem={({ item }) =>
          item.kind === 'header' ? (
            <View style={{ paddingTop: space.m, paddingBottom: space.xs, borderBottomWidth: 1, borderBottomColor: p.hairline }}>
              <Label>{item.title}</Label>
            </View>
          ) : (
            <PickerRow
              exercise={item.exercise}
              detail={item.detail}
              order={order.get(item.exercise.id) ?? null}
              swapping={swapping}
              onPress={onPress}
            />
          )
        }
        ListEmptyComponent={
          <Column paddingTop="m" gap="m">
            <Text tone="muted">{nothing}</Text>
            {filtered ? (
              <Button title="Clear filters" kind="secondary" onPress={() => filter(NO_FILTERS)} testID="picker-clear-filters" />
            ) : null}
          </Column>
        }
        ListFooterComponent={
          canCreate(typed, all) ? (
            <Column paddingTop="m">
              <Button
                kind="secondary"
                icon={AddIcon}
                title={typed ? `Create "${typed}"` : 'Create a lift'}
                testID="picker-create"
                onPress={() =>
                  router.push({ pathname: '/lift/create', params: { name: typed, for: target, id: routineId, replace } })
                }
              />
            </Column>
          ) : undefined
        }
      />
    </View>
  );
}
