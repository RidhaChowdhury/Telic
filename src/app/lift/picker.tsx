import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { formatSet, type Exercise } from '@/domain/lifting';
import { LIBRARY, mainMuscles, recentLifts, searchExercises } from '@/state/exercises';
import { useLifting } from '@/state/useLifting';
import { useLog } from '@/state/LogContext';
import { AddIcon, Button, Field, Icon, Label, Text } from '@/ui/kit';
import { MuscleChips, type Chip } from '@/ui/lift/picker/MuscleChips';
import { PickerRow } from '@/ui/lift/picker/PickerRow';
import { usePalette } from '@/ui/theme';
import { size, space } from '@/ui/tokens';

const RECENT_MAX = 8;

type Item = { kind: 'header'; key: string; title: string } | { kind: 'row'; key: string; exercise: Exercise; detail: string };

function HeaderButton({
  label,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={{
        minHeight: size.tap,
        minWidth: size.tap,
        paddingHorizontal: space.s,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Text variant="strong">{label}</Text>
    </Pressable>
  );
}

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
  const [chip, setChip] = useState<Chip>('all');
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [seenCreated, setSeenCreated] = useState<string | undefined>();
  const deferred = useDeferredValue(query);

  // A lift just made on the create screen comes back selected, and findable by its name.
  if (created && created !== seenCreated) {
    setSeenCreated(created);
    setQuery(customExercises.find((e) => e.id === created)?.name ?? '');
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
  const results = useMemo(
    () => searchExercises(deferred, all, { group: chip, recentIds: recents.map((r) => r.exerciseId) }),
    [deferred, all, chip, recents],
  );

  const items = useMemo<Item[]>(() => {
    const found = new Map(results.map((e) => [e.id, e]));
    const recentRows: Item[] = recents
      .filter((r) => found.has(r.exerciseId))
      .slice(0, RECENT_MAX)
      .map((r) => {
        const e = found.get(r.exerciseId)!;
        const last = r.best ? `last ${formatSet(r.best, unit)}` : '';
        return { kind: 'row', key: `r-${e.id}`, exercise: e, detail: [mainMuscles(e), last].filter(Boolean).join(' · ') };
      });
    const shown = new Set(recentRows.map((r) => (r.kind === 'row' ? r.exercise.id : '')));
    const rest: Item[] = results
      .filter((e) => !shown.has(e.id))
      .map((e) => ({ kind: 'row', key: e.id, exercise: e, detail: mainMuscles(e) }));
    return [
      ...(recentRows.length ? [{ kind: 'header' as const, key: 'h-recent', title: 'Recent' }, ...recentRows] : []),
      ...(rest.length
        ? [{ kind: 'header' as const, key: 'h-rest', title: deferred.trim() ? 'Results' : 'All lifts' }, ...rest]
        : []),
    ];
  }, [results, recents, unit, deferred]);

  const order = useMemo(() => new Map(picked.map((id, i) => [id, i + 1])), [picked]);
  const create = () =>
    router.push({ pathname: '/lift/create', params: { name: query.trim(), for: target, id: routineId, replace } });

  return (
    <View style={{ flex: 1, backgroundColor: p.page }}>
      <Stack.Screen
        options={{
          title: swapping ? 'Swap exercise' : 'Add exercise',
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
      <View style={{ paddingHorizontal: space.m, paddingTop: space.m, gap: space.s }}>
        <Field
          search
          label="Search lifts"
          placeholder="Search lifts"
          value={query}
          onChangeText={setQuery}
          testID="picker-search"
        />
        <MuscleChips value={chip} onChange={setChip} />
      </View>
      <FlatList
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
            <View style={{ paddingTop: space.l, paddingBottom: space.xs, borderBottomWidth: 1, borderBottomColor: p.hairline }}>
              <Label>{item.title}</Label>
            </View>
          ) : (
            <PickerRow
              exercise={item.exercise}
              detail={item.detail}
              order={order.get(item.exercise.id) ?? null}
              onPress={onPress}
            />
          )
        }
        ListEmptyComponent={
          <View style={{ paddingTop: space.l }}>
            <Text tone="muted">{deferred.trim() ? `No lifts match "${deferred.trim()}".` : 'No lifts here.'}</Text>
          </View>
        }
        ListFooterComponent={
          <Pressable
            testID="picker-create"
            onPress={create}
            accessibilityRole="button"
            accessibilityLabel="Can't find it? Create exercise"
            style={{ minHeight: size.tap, marginTop: space.m, flexDirection: 'row', alignItems: 'center', gap: space.s }}
          >
            <Icon icon={AddIcon} small />
            <Text variant="strong">Can&apos;t find it? Create exercise</Text>
          </Pressable>
        }
      />
    </View>
  );
}
