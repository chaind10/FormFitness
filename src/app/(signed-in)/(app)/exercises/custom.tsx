import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/Chip';
import { ErrorState, LoadingState } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { useExerciseDetail, useSaveCustomExercise } from '@/features/exercises/hooks';
import { CustomExerciseSchema, type CustomExerciseInput } from '@/features/exercises/schemas';
import {
  type Exercise,
  type ExerciseCategory,
  MOVEMENT_PATTERN_LABELS,
  MOVEMENT_PATTERNS,
  type MovementPattern,
  type Muscle,
  MUSCLE_LABELS,
  MUSCLES,
  TRACKING_TYPE_LABELS,
  TRACKING_TYPES,
  type TrackingType,
} from '@/features/exercises/types';
import { EQUIPMENT_LABELS, EXPERIENCE_LABELS, options } from '@/features/profile/labels';
import type { Equipment, ExperienceLevel } from '@/features/profile/types';
import { SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';

interface Draft {
  name: string;
  category: ExerciseCategory;
  trackingType: TrackingType;
  movementPattern: MovementPattern;
  primaryMuscles: Muscle[];
  secondaryMuscles: Muscle[];
  equipment: Equipment[];
  difficulty: ExperienceLevel;
  description: string;
  instructions: string;
}

type Field = 'name' | 'primaryMuscles' | 'secondaryMuscles' | 'instructions' | 'description' | 'form';

const STRENGTH_TRACKING = TRACKING_TYPES.filter((t) => t !== 'distance_duration');
const CARDIO_TRACKING: TrackingType[] = ['distance_duration', 'duration'];
const STRENGTH_PATTERNS = MOVEMENT_PATTERNS.filter((p) => p !== 'cardio');
const muscleOptions = MUSCLES.map((m) => ({ value: m, label: MUSCLE_LABELS[m] }));

function draftFrom(e: Exercise | null): Draft {
  return {
    name: e?.name ?? '',
    category: e?.category ?? 'strength',
    trackingType: e?.trackingType ?? 'weight_reps',
    movementPattern: e?.movementPattern ?? 'isolation',
    primaryMuscles: e ? [...e.primaryMuscles] : [],
    secondaryMuscles: e ? [...e.secondaryMuscles] : [],
    equipment: e ? [...e.equipment] : [],
    difficulty: e?.difficulty ?? 'beginner',
    description: e?.description ?? '',
    instructions: e ? e.instructions.join('\n') : '',
  };
}

function toInput(d: Draft): CustomExerciseInput {
  return {
    name: d.name.replace(/\s+/g, ' ').trim(),
    description: d.description.trim(),
    instructions: d.instructions
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
    primaryMuscles: d.primaryMuscles,
    secondaryMuscles: d.secondaryMuscles.filter((m) => !d.primaryMuscles.includes(m)),
    equipment: d.equipment,
    difficulty: d.difficulty,
    movementPattern: d.category === 'cardio' ? 'cardio' : d.movementPattern,
    category: d.category,
    trackingType: d.trackingType,
  };
}

export default function CustomExerciseScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editingId = typeof id === 'string' && id.length > 0 ? id.slice(0, 80) : undefined;
  const existing = useExerciseDetail(editingId);
  if (editingId) {
    if (existing.isError) return <ErrorState onRetry={() => void existing.refetch()} />;
    if (existing.isPending) return <LoadingState />;
    const e = existing.data;
    if (!e || !e.exercise.isCustom || e.deleted) {
      return (
        <Screen>
          <ScreenHeader title="Edit exercise" back />
          <InlineAlert tone="info" message="Only your own custom exercises can be edited." />
        </Screen>
      );
    }
    return <CustomExerciseForm existing={e.exercise} />;
  }
  return <CustomExerciseForm existing={null} />;
}

function CustomExerciseForm({ existing }: { existing: Exercise | null }) {
  const save = useSaveCustomExercise();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(existing));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  const setCategory = (category: ExerciseCategory) =>
    setDraft((d) => ({
      ...d,
      category,
      trackingType: category === 'cardio' ? (CARDIO_TRACKING.includes(d.trackingType) ? d.trackingType : 'distance_duration') : d.trackingType === 'distance_duration' ? 'weight_reps' : d.trackingType,
      movementPattern: category === 'cardio' ? 'cardio' : d.movementPattern === 'cardio' ? 'isolation' : d.movementPattern,
    }));

  const submit = async () => {
    const result = CustomExerciseSchema.safeParse(toInput(draft));
    if (!result.success) {
      const next: Partial<Record<Field, string>> = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0];
        const field: Field = key === 'name' || key === 'primaryMuscles' || key === 'secondaryMuscles' || key === 'instructions' || key === 'description' ? key : 'form';
        next[field] ??= issue.message;
      }
      setErrors(next);
      toast.show('Check the highlighted fields.', { tone: 'error' });
      return;
    }
    setErrors({});
    try {
      const saved = await save.mutateAsync({ input: result.data, id: existing?.id });
      toast.show(existing ? 'Exercise updated.' : 'Exercise created.', { tone: 'success' });
      if (existing) router.back();
      else router.replace(`/exercises/${encodeURIComponent(saved.id)}`);
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save the exercise.'), { tone: 'error' });
    }
  };

  const trackingChoices = (draft.category === 'cardio' ? CARDIO_TRACKING : STRENGTH_TRACKING).map((t) => ({
    value: t,
    label: TRACKING_TYPE_LABELS[t].title,
  }));

  return (
    <Screen
      testID="custom-exercise"
      footer={<Button label={existing ? 'Save changes' : 'Create exercise'} fullWidth loading={save.isPending} onPress={() => void submit()} testID="save-exercise" />}
    >
      <ScreenHeader title={existing ? 'Edit exercise' : 'New exercise'} subtitle="Add a movement that isn't in the library." back />
      {errors.form ? <InlineAlert message={errors.form} /> : null}

      <TextField
        label="Name"
        value={draft.name}
        onChangeText={(name) => patch({ name })}
        error={errors.name}
        maxLength={120}
        autoCapitalize="words"
        placeholder="e.g. Landmine press"
        testID="exercise-name"
      />

      <Group title="Type">
        <SegmentedControl
          accessibilityLabel="Exercise type"
          value={draft.category}
          onChange={setCategory}
          options={[
            { value: 'strength', label: 'Strength' },
            { value: 'cardio', label: 'Cardio' },
          ]}
          testID="exercise-category"
        />
      </Group>

      <Group title="How you log it" hint={TRACKING_TYPE_LABELS[draft.trackingType].example}>
        <ChipGroup accessibilityLabel="How you log it" options={trackingChoices} value={draft.trackingType} onChange={(trackingType) => patch({ trackingType })} testID="exercise-tracking" />
      </Group>

      <Group title="Main muscles" error={errors.primaryMuscles}>
        <ChipGroup
          multiple
          max={8}
          accessibilityLabel="Main muscles"
          options={muscleOptions}
          value={draft.primaryMuscles}
          onChange={(primaryMuscles) => patch({ primaryMuscles, secondaryMuscles: draft.secondaryMuscles.filter((m) => !primaryMuscles.includes(m)) })}
          testID="exercise-primary"
        />
      </Group>

      <Group title="Also works" hint="Optional" error={errors.secondaryMuscles}>
        <ChipGroup
          multiple
          max={12}
          accessibilityLabel="Secondary muscles"
          options={muscleOptions.filter((m) => !draft.primaryMuscles.includes(m.value))}
          value={draft.secondaryMuscles}
          onChange={(secondaryMuscles) => patch({ secondaryMuscles })}
          testID="exercise-secondary"
        />
      </Group>

      <Group title="Equipment" hint="Leave empty for body weight">
        <ChipGroup multiple max={6} accessibilityLabel="Equipment" options={options(EQUIPMENT_LABELS)} value={draft.equipment} onChange={(equipment) => patch({ equipment })} testID="exercise-equipment" />
      </Group>

      {draft.category === 'strength' ? (
        <Group title="Movement">
          <ChipGroup
            accessibilityLabel="Movement"
            options={STRENGTH_PATTERNS.map((p) => ({ value: p, label: MOVEMENT_PATTERN_LABELS[p] }))}
            value={draft.movementPattern}
            onChange={(movementPattern) => patch({ movementPattern })}
            testID="exercise-pattern"
          />
        </Group>
      ) : null}

      <Group title="Difficulty">
        <SegmentedControl
          accessibilityLabel="Difficulty"
          value={draft.difficulty}
          onChange={(difficulty) => patch({ difficulty })}
          options={(Object.keys(EXPERIENCE_LABELS) as ExperienceLevel[]).map((value) => ({ value, label: value === 'beginner' ? 'Beginner' : value === 'intermediate' ? 'Intermediate' : 'Advanced' }))}
          testID="exercise-difficulty"
        />
      </Group>

      <TextField
        label="Description"
        optional
        multiline
        value={draft.description}
        onChangeText={(description) => patch({ description })}
        error={errors.description}
        maxLength={2000}
        testID="exercise-description"
      />
      <TextField
        label="Steps"
        optional
        multiline
        helper="One step per line."
        value={draft.instructions}
        onChangeText={(instructions) => patch({ instructions })}
        error={errors.instructions}
        maxLength={20 * 500}
        testID="exercise-steps"
      />
    </Screen>
  );
}

function Group({ title, hint, error, children }: { title: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <View style={styles.groupHeader}>
        <Text variant="supportingStrong" color="textSecondary">
          {title}
        </Text>
        {hint ? (
          <Text variant="meta" color="textTertiary">
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
      {error ? (
        <Text variant="supporting" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACING.xs },
  groupHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: SPACING.sm },
});
