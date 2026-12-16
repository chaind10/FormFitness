import { router, useLocalSearchParams } from 'expo-router';
import { Plus, Search, SearchX, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { ExerciseRow, EXERCISE_ROW_HEIGHT } from '@/features/exercises/components/ExerciseRow';
import { useExercises, useFavoriteExerciseIds, useSetExerciseFavorite } from '@/features/exercises/hooks';
import { filterExercises } from '@/features/exercises/logic/library';
import { cancelPick, completePick, pickRequestFor } from '@/features/exercises/picker';
import {
  type Exercise,
  EXERCISE_CATEGORIES,
  MOVEMENT_PATTERN_LABELS,
  MOVEMENT_PATTERNS,
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUPS,
  type MovementPattern,
  type MuscleGroup,
} from '@/features/exercises/types';
import { useProfile } from '@/features/profile/hooks';
import { useSessions } from '@/features/workouts/hooks';
import { haptics } from '@/services/haptics';
import { SPACING } from '@/theme/tokens';

type Quick = 'all' | 'favorites' | 'recent' | 'cardio' | MuscleGroup;

const QUICK_LABELS: Array<{ value: Quick; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'favorites', label: 'Favorites' },
  { value: 'recent', label: 'Recent' },
  ...MUSCLE_GROUPS.map((g) => ({ value: g as Quick, label: MUSCLE_GROUP_LABELS[g] })),
  { value: 'cardio', label: 'Cardio' },
];

function oneOf<T extends string>(values: readonly T[], value: unknown): T | null {
  return typeof value === 'string' && (values as readonly string[]).includes(value) ? (value as T) : null;
}

type Row = { kind: 'header'; key: string; title: string } | { kind: 'exercise'; key: string; exercise: Exercise };

export default function ExerciseLibraryScreen() {
  const params = useLocalSearchParams<{ pick?: string; group?: string; category?: string; pattern?: string }>();
  // Decided once: a picker that has just delivered its choice must not flash into browse mode.
  const [request] = useState(() => pickRequestFor(params.pick));
  const exercises = useExercises();
  const favorites = useFavoriteExerciseIds();
  const setFavorite = useSetExerciseFavorite();
  const profile = useProfile();
  const recentSessions = useSessions({ limit: 30 });
  const toast = useToast();
  const insets = useSafeAreaInsets();

  const initialGroup = oneOf(MUSCLE_GROUPS, params.group);
  const initialCategory = oneOf(EXERCISE_CATEGORIES, params.category);
  const [quick, setQuick] = useState<Quick>(initialGroup ?? (initialCategory === 'cardio' ? 'cardio' : 'all'));
  const [pattern, setPattern] = useState<MovementPattern | null>(oneOf(MOVEMENT_PATTERNS, params.pattern));
  const [query, setQuery] = useState('');
  const [mine, setMine] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    const id = params.pick;
    return () => cancelPick(id);
  }, [params.pick]);

  const owned = useMemo(() => new Set(profile.data?.equipment ?? []), [profile.data?.equipment]);
  const favoriteIds = favorites.data;
  const recentIds = useMemo(() => {
    const ids: string[] = [];
    for (const s of recentSessions.data ?? []) for (const e of s.exercises) if (!ids.includes(e.exerciseId)) ids.push(e.exerciseId);
    return ids;
  }, [recentSessions.data]);

  const all = exercises.data;
  const rows = useMemo<Row[]>(() => {
    if (!all) return [];
    const excluded = new Set(request?.excludeIds ?? []);
    let list = filterExercises(all, {
      query,
      muscleGroup: quick !== 'all' && quick !== 'favorites' && quick !== 'recent' && quick !== 'cardio' ? quick : null,
      category: quick === 'cardio' ? 'cardio' : null,
      pattern,
      favoriteIds: quick === 'favorites' ? (favoriteIds ?? new Set()) : null,
    }).filter((e) => !excluded.has(e.id));
    if (quick === 'recent') {
      const rank = new Map(recentIds.map((id, i) => [id, i]));
      list = list.filter((e) => rank.has(e.id));
      if (!query.trim()) list.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    }
    if (mine && owned.size > 0) list = list.filter((e) => e.equipment.every((q) => q === 'bodyweight' || owned.has(q)));

    const suggested = request && !query.trim() && quick === 'all' && !pattern ? request.suggestedIds.filter((id) => !excluded.has(id)) : [];
    if (suggested.length === 0) return list.map((e) => ({ kind: 'exercise', key: e.id, exercise: e }));
    const byId = new Map(all.map((e) => [e.id, e]));
    const top = suggested.map((id) => byId.get(id)).filter((e): e is Exercise => Boolean(e));
    const topIds = new Set(top.map((e) => e.id));
    return [
      { kind: 'header', key: 'h-suggested', title: 'Suggested' },
      ...top.map((e): Row => ({ kind: 'exercise', key: `s-${e.id}`, exercise: e })),
      { kind: 'header', key: 'h-all', title: 'All exercises' },
      ...list.filter((e) => !topIds.has(e.id)).map((e): Row => ({ kind: 'exercise', key: e.id, exercise: e })),
    ];
  }, [all, query, quick, pattern, favoriteIds, recentIds, mine, owned, request]);

  const toggleFavorite = useCallback(
    (e: Exercise) => {
      const isFavorite = favoriteIds?.has(e.id) ?? false;
      haptics.selection();
      setFavorite.mutate(
        { exerciseId: e.id, favorite: !isFavorite },
        { onError: () => toast.show('Could not update favorites.', { tone: 'error' }) },
      );
    },
    [favoriteIds, setFavorite, toast],
  );

  const onPress = useCallback(
    (e: Exercise) => {
      if (!request) {
        router.push(`/exercises/${encodeURIComponent(e.id)}`);
        return;
      }
      if (request.mode === 'single') {
        if (completePick(request.id, [e])) router.back();
        else toast.show('This selection is no longer needed.', { tone: 'info' });
        return;
      }
      haptics.selection();
      setSelected((prev) => {
        if (prev.includes(e.id)) return prev.filter((id) => id !== e.id);
        if (prev.length >= request.max) {
          toast.show(`You can add up to ${request.max} at once.`, { tone: 'info' });
          return prev;
        }
        return [...prev, e.id];
      });
    },
    [request, toast],
  );

  const confirm = () => {
    if (!request || !all) return;
    const byId = new Map(all.map((e) => [e.id, e]));
    const chosen = selected.map((id) => byId.get(id)).filter((e): e is Exercise => Boolean(e));
    if (completePick(request.id, chosen)) router.back();
    else toast.show('This selection is no longer needed.', { tone: 'info' });
  };

  const clearFilters = () => {
    setQuery('');
    setQuick('all');
    setPattern(null);
    setMine(false);
  };

  const renderItem = ({ item }: { item: Row }) =>
    item.kind === 'header' ? (
      <Text variant="supportingStrong" color="textSecondary" style={styles.header} accessibilityRole="header">
        {item.title}
      </Text>
    ) : (
      <ExerciseRow
        exercise={item.exercise}
        onPress={onPress}
        picking={request?.mode === 'multiple'}
        pickedOrder={selected.indexOf(item.exercise.id) + 1}
        favorite={favoriteIds?.has(item.exercise.id) ?? false}
        onToggleFavorite={request ? undefined : toggleFavorite}
      />
    );

  const exerciseCount = rows.filter((r) => r.kind === 'exercise').length;

  return (
    <Screen
      scroll={false}
      testID="exercise-library"
      footer={
        request?.mode === 'multiple' && selected.length > 0 ? (
          <View style={styles.footerRow}>
            <Button label="Clear" variant="ghost" onPress={() => setSelected([])} />
            <Button
              label={`${request.confirmVerb} ${selected.length} ${selected.length === 1 ? 'exercise' : 'exercises'}`}
              onPress={confirm}
              style={styles.flex}
              testID="confirm-pick"
            />
          </View>
        ) : undefined
      }
    >
      <ScreenHeader
        title={request ? request.title : 'Exercises'}
        back
        right={
          request ? null : (
            <IconButton icon={Plus} accessibilityLabel="Create a custom exercise" variant="tonal" onPress={() => router.push('/exercises/custom')} testID="create-exercise" />
          )
        }
      />
      <TextField
        label="Search exercises"
        hideLabel
        placeholder="Search by name, muscle or equipment"
        leftIcon={Search}
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        maxLength={80}
        testID="exercise-search"
      />
      <View style={styles.filters}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
          {QUICK_LABELS.map((q) => (
            <Chip key={q.value} label={q.label} role="radio" selected={quick === q.value} onPress={() => setQuick(q.value)} testID={`filter-${q.value}`} />
          ))}
        </ScrollView>
        <View style={styles.pills}>
          {owned.size > 0 ? <Chip label="My equipment" selected={mine} onPress={() => setMine((v) => !v)} testID="filter-mine" /> : null}
          {pattern ? (
            <Chip label={MOVEMENT_PATTERN_LABELS[pattern]} selected icon={X} accessibilityHint="Removes this filter" onPress={() => setPattern(null)} testID="filter-pattern" />
          ) : null}
        </View>
      </View>

      {exercises.isError ? (
        <ErrorState message="The exercise library could not be loaded." onRetry={() => void exercises.refetch()} />
      ) : !all ? (
        <LoadingState />
      ) : exerciseCount === 0 ? (
        <EmptyState
          icon={SearchX}
          title={quick === 'favorites' && !query ? 'No favorites yet' : quick === 'recent' && !query ? 'Nothing logged yet' : 'No exercises found'}
          message={
            quick === 'favorites' && !query
              ? 'Tap the star next to an exercise to keep it here.'
              : quick === 'recent' && !query
                ? 'Exercises from your recent workouts show up here.'
                : 'Try another search or clear the filters.'
          }
          actionLabel="Clear filters"
          onAction={clearFilters}
          compact
          testID="library-empty"
        />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.key}
          renderItem={renderItem}
          style={styles.list}
          contentContainerStyle={{ paddingBottom: request && selected.length > 0 ? SPACING.md : insets.bottom + SPACING.xl }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={14}
          windowSize={9}
          ListFooterComponent={
            !request ? (
              <Text variant="meta" color="textTertiary" align="center" style={styles.count}>
                {exerciseCount} {exerciseCount === 1 ? 'exercise' : 'exercises'}
              </Text>
            ) : undefined
          }
          extraData={selected}
          testID="exercise-list"
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { gap: SPACING.xs, marginTop: -SPACING.sm },
  chips: { gap: SPACING.xs, paddingRight: SPACING.md },
  pills: { flexDirection: 'row', gap: SPACING.xs, flexWrap: 'wrap' },
  list: { flex: 1, marginTop: -SPACING.sm },
  header: { paddingTop: SPACING.md, paddingBottom: SPACING.xxs, minHeight: EXERCISE_ROW_HEIGHT / 2 },
  footerRow: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'center' },
  flex: { flex: 1 },
  count: { paddingTop: SPACING.md },
});
