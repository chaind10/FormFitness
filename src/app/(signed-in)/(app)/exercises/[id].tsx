import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { Pencil, SearchX, Star, Trash2, Trophy } from 'lucide-react-native';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { LineChart, type LinePoint } from '@/components/charts/LineChart';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useDialog } from '@/components/ui/Dialog';
import { Badge, Divider, EmptyState, ErrorState, ListRow, LoadingState, Section, StatTile } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { ExerciseDemoCard } from '@/features/exercises/components/ExerciseDemoCard';
import { exerciseSummary } from '@/features/exercises/components/ExerciseRow';
import { useExerciseDetail, useExercises, useFavoriteExerciseIds, useRemoveCustomExercise, useSetExerciseFavorite } from '@/features/exercises/hooks';
import { findAlternatives } from '@/features/exercises/logic/library';
import { type Exercise, MOVEMENT_PATTERN_LABELS, MUSCLE_LABELS } from '@/features/exercises/types';
import { EQUIPMENT_LABELS, EXPERIENCE_LABELS } from '@/features/profile/labels';
import { useProfile } from '@/features/profile/hooks';
import type { Profile } from '@/features/profile/types';
import { sessionDayKey } from '@/features/progress/logic/progress';
import { describeSet, formatRecordValue, RECORD_KINDS_FOR } from '@/features/workouts/format';
import { useExerciseSessions } from '@/features/workouts/hooks';
import { computeBests, estimateOneRepMax, isWorkingSet, RECORD_LABELS } from '@/features/workouts/logic/performance';
import { exerciseHistory } from '@/features/workouts/logic/records';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';
import { formatDayShort, relativeDayLabel, toDayKey } from '@/utils/dates';
import { formatWeight } from '@/utils/units';

const HISTORY_SHOWN = 8;

export default function ExerciseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exerciseId = typeof id === 'string' ? id.slice(0, 80) : undefined;
  const exercise = useExerciseDetail(exerciseId);
  const profile = useProfile();

  if (exercise.isError) return <ErrorState onRetry={() => void exercise.refetch()} />;
  if (exercise.isPending || !profile.data) return <LoadingState />;
  if (!exercise.data) {
    return (
      <Screen>
        <ScreenHeader title="Exercise" back />
        <EmptyState icon={SearchX} title="Exercise not found" message="It may have been deleted." actionLabel="Browse exercises" onAction={() => router.replace('/exercises')} />
      </Screen>
    );
  }
  return <ExerciseDetail exercise={exercise.data.exercise} deleted={exercise.data.deleted} profile={profile.data} />;
}

function ExerciseDetail({ exercise, deleted, profile }: { exercise: Exercise; deleted: boolean; profile: Profile }) {
  const favorites = useFavoriteExerciseIds();
  const setFavorite = useSetExerciseFavorite();
  const removeCustom = useRemoveCustomExercise();
  const sessions = useExerciseSessions(exercise.id);
  const focused = useIsFocused();
  const all = useExercises();
  const dialog = useDialog();
  const toast = useToast();
  const { colors } = useTheme();
  const system = profile.unitSystem;
  const favorite = favorites.data?.has(exercise.id) ?? false;

  const history = useMemo(() => exerciseHistory(sessions.data ?? [], exercise.id), [sessions.data, exercise.id]);
  const bests = useMemo(() => computeBests(history.flatMap((h) => h.entries)), [history]);
  const recordKinds = RECORD_KINDS_FOR[exercise.trackingType].filter((k) => bests[k] !== null);
  const alternatives = useMemo(
    () => (all.data ? findAlternatives(exercise, all.data, { availableEquipment: profile.equipment, limit: 5 }) : []),
    [all.data, exercise, profile.equipment],
  );

  // Strength trend: best estimated 1RM per workout, oldest first.
  const trend = useMemo<LinePoint[]>(() => {
    if (exercise.trackingType !== 'weight_reps') return [];
    const points: LinePoint[] = [];
    for (const { session, entries } of [...history].reverse()) {
      let best: number | null = null;
      for (const entry of entries) {
        for (const set of entry.sets) {
          if (!isWorkingSet(set)) continue;
          const e1rm = estimateOneRepMax(set.weightKg, set.reps);
          if (e1rm !== null && (best === null || e1rm > best)) best = e1rm;
        }
      }
      if (best !== null) {
        const day = sessionDayKey(session);
        points.push({ x: new Date(session.startedAt).getTime(), y: best, trend: best, label: formatDayShort(day) });
      }
    }
    return points;
  }, [exercise.trackingType, history]);

  const toggleFavorite = () =>
    setFavorite.mutate(
      { exerciseId: exercise.id, favorite: !favorite },
      { onError: () => toast.show('Could not update favorites.', { tone: 'error' }) },
    );

  const deleteExercise = async () => {
    const ok = await dialog.confirm({
      title: `Delete "${exercise.name}"?`,
      message: 'It stays in workouts you already logged, but you can no longer add it to new ones.',
      confirmLabel: 'Delete exercise',
      destructive: true,
    });
    if (!ok) return;
    try {
      await removeCustom.mutateAsync(exercise.id);
      toast.show('Exercise deleted.');
      if (router.canGoBack()) router.back();
      else router.replace('/exercises');
    } catch {
      toast.show('Could not delete the exercise.', { tone: 'error' });
    }
  };

  const today = toDayKey();
  const muscles = (list: readonly (keyof typeof MUSCLE_LABELS)[]) => list.map((m) => MUSCLE_LABELS[m]).join(', ');

  return (
    <Screen testID="exercise-detail">
      <ScreenHeader
        title={exercise.name}
        subtitle={exerciseSummary(exercise)}
        back
        right={
          deleted ? null : (
            <IconButton
              icon={Star}
              accessibilityLabel={favorite ? 'Remove from favorites' : 'Add to favorites'}
              selected={favorite}
              color={favorite ? colors.motivationText : undefined}
              onPress={toggleFavorite}
              testID="toggle-favorite"
            />
          )
        }
      />

      {deleted ? <InlineAlert tone="info" message="You deleted this custom exercise. It stays in your past workouts." /> : null}

      <ExerciseDemoCard exercise={exercise} active={focused} />

      <View style={styles.badges}>
        <Badge label={EXPERIENCE_LABELS[exercise.difficulty].title} />
        <Badge label={MOVEMENT_PATTERN_LABELS[exercise.movementPattern]} />
        {exercise.equipment.map((q) => (
          <Badge key={q} label={EQUIPMENT_LABELS[q]} />
        ))}
        {exercise.isCustom ? <Badge label="Custom" tone="progress" /> : null}
      </View>

      {exercise.description ? <Text variant="body">{exercise.description}</Text> : null}

      <Card style={styles.gapSm}>
        <Text variant="supportingStrong" color="textSecondary">
          Main muscles
        </Text>
        <Text variant="body">{muscles(exercise.primaryMuscles)}</Text>
        {exercise.secondaryMuscles.length > 0 ? (
          <>
            <Text variant="supportingStrong" color="textSecondary" style={styles.topGap}>
              Also works
            </Text>
            <Text variant="body">{muscles(exercise.secondaryMuscles)}</Text>
          </>
        ) : null}
      </Card>

      {exercise.instructions.length > 0 ? (
        <Section title="How to do it">
          <Card style={styles.gapMd}>
            {exercise.startPosition ? <Labeled label="Start" text={exercise.startPosition} /> : null}
            {exercise.instructions.map((step, i) => (
              <View key={i} style={styles.step}>
                <Text variant="bodyStrong" color="accentText" tabular style={styles.stepNumber}>
                  {i + 1}
                </Text>
                <Text variant="body" style={styles.flex}>
                  {step}
                </Text>
              </View>
            ))}
            {exercise.endPosition ? <Labeled label="End" text={exercise.endPosition} /> : null}
          </Card>
        </Section>
      ) : null}

      {exercise.commonMistakes.length > 0 ? <BulletCard title="Common mistakes" items={exercise.commonMistakes} /> : null}
      {exercise.safetyNotes.length > 0 ? (
        <BulletCard title="Safety" items={[...exercise.safetyNotes, 'Stop if you feel sharp pain, and check with a health professional about injuries.']} />
      ) : null}

      <Section title="Your records">
        {recordKinds.length === 0 ? (
          <Text variant="supporting" color="textSecondary">
            Log this exercise in a workout to see your bests here.
          </Text>
        ) : (
          <View style={styles.tiles}>
            {recordKinds.map((kind) => (
              <StatTile key={kind} label={RECORD_LABELS[kind]} value={formatRecordValue(kind, bests[kind]!, system)} icon={Trophy} tone="motivation" style={styles.tile} />
            ))}
          </View>
        )}
        {trend.length >= 2 ? (
          <Card style={styles.gapSm}>
            <Text variant="supportingStrong" color="textSecondary">
              Estimated 1-rep max
            </Text>
            <LineChart
              points={trend}
              formatY={(v) => formatWeight(v, system, 1)}
              tone="progress"
              height={150}
              accessibilityLabel={`Estimated one-rep max over ${trend.length} workouts, latest ${formatWeight(trend[trend.length - 1]!.y, system, 1)}`}
            />
            <Text variant="meta" color="textTertiary">
              An estimate from your working sets of 12 reps or fewer, not a tested max.
            </Text>
          </Card>
        ) : null}
      </Section>

      {history.length > 0 ? (
        <Section title="History">
          <Card padded={false}>
            {history.slice(0, HISTORY_SHOWN).map(({ session, entries }, i) => {
              const sets = entries.flatMap((e) => e.sets.filter((s) => s.completedAt !== null));
              return (
                <View key={session.id}>
                  {i > 0 ? <Divider inset={SPACING.md} /> : null}
                  <ListRow
                    title={`${relativeDayLabel(sessionDayKey(session), today)} · ${session.name}`}
                    subtitle={sets.length > 0 ? sets.map((s) => describeSet(s, exercise.trackingType, system)).join('\n') : 'No completed sets'}
                    onPress={() => router.push(`/workout/${session.id}`)}
                  />
                </View>
              );
            })}
          </Card>
        </Section>
      ) : null}

      {alternatives.length > 0 ? (
        <Section title="Alternatives">
          <Card padded={false}>
            {alternatives.map((alt, i) => (
              <View key={alt.id}>
                {i > 0 ? <Divider inset={SPACING.md} /> : null}
                <ListRow title={alt.name} subtitle={exerciseSummary(alt)} onPress={() => router.push(`/exercises/${encodeURIComponent(alt.id)}`)} chevron />
              </View>
            ))}
          </Card>
        </Section>
      ) : null}

      {exercise.isCustom && !deleted ? (
        <View style={styles.actions}>
          <Button label="Edit exercise" icon={Pencil} variant="secondary" onPress={() => router.push({ pathname: '/exercises/custom', params: { id: exercise.id } })} />
          <Button label="Delete exercise" icon={Trash2} variant="ghost" onPress={() => void deleteExercise()} />
        </View>
      ) : (
        <Text variant="meta" color="textTertiary">
          Written by {exercise.source}. General guidance only, not medical advice.
        </Text>
      )}
    </Screen>
  );
}

function Labeled({ label, text }: { label: string; text: string }) {
  return (
    <View style={styles.gapXs}>
      <Text variant="meta" color="textTertiary">
        {label.toUpperCase()}
      </Text>
      <Text variant="body">{text}</Text>
    </View>
  );
}

function BulletCard({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <Section title={title}>
      <Card style={styles.gapSm}>
        {items.map((item, i) => (
          <View key={i} style={styles.step}>
            <Text variant="body" color="textSecondary" accessibilityElementsHidden importantForAccessibility="no">
              •
            </Text>
            <Text variant="body" style={styles.flex}>
              {item}
            </Text>
          </View>
        ))}
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginTop: -SPACING.sm },
  gapXs: { gap: 2 },
  gapSm: { gap: SPACING.xs },
  gapMd: { gap: SPACING.md },
  topGap: { marginTop: SPACING.sm },
  step: { flexDirection: 'row', gap: SPACING.sm },
  stepNumber: { minWidth: 18 },
  flex: { flex: 1 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  tile: { flexBasis: '47%', flexGrow: 1, minWidth: 140 },
  actions: { gap: SPACING.xs },
});
