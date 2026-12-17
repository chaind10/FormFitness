import { Check, Copy, Ellipsis, Plus, Sparkles, StickyNote, Timer, Undo2 } from 'lucide-react-native';
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { NumberField } from '@/components/ui/NumberField';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import type { TrackingType } from '@/features/exercises/types';
import { goalSummary, nextSetKind, previousSummary, SET_KIND_CYCLE, SET_KIND_LABELS, setKind } from '@/features/workouts/active/focus';
import { suggestionFor, type SetSuggestion } from '@/features/workouts/active/suggestions';
import { DistanceInput, DurationInput, WeightInput, weightDisplay } from '@/features/workouts/components/MeasureInputs';
import { targetLabels } from '@/features/workouts/components/RoutineExerciseEditor';
import { useExerciseSessions } from '@/features/workouts/hooks';
import { suggestProgression, type ProgressionSuggestion } from '@/features/workouts/logic/performance';
import { previousPerformance } from '@/features/workouts/logic/records';
import { SET_LIMITS } from '@/features/workouts/schemas';
import type { SessionExercise, WorkoutSet } from '@/features/workouts/types';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING } from '@/theme/tokens';
import { formatDistance, formatDuration, formatNumber, weightFromKg, weightIncrementKg, weightUnitLabel, type UnitSystem } from '@/utils/units';

export interface ActiveExerciseCallbacks {
  onOpenMenu: (exerciseId: string) => void;
  onOpenSet: (exerciseId: string, setId: string) => void;
  onToggleSet: (exerciseId: string, set: WorkoutSet, suggestion: SetSuggestion) => void;
  onChangeSet: (exerciseId: string, setId: string, patch: Partial<WorkoutSet>) => void;
  onAddSet: (exerciseId: string) => void;
  onCopyPrevious: (exerciseId: string, previous: readonly WorkoutSet[]) => void;
  onUseProgression: (exerciseId: string, suggestion: ProgressionSuggestion) => void;
  onUnskip: (exerciseId: string) => void;
  onOpenRest: (exerciseId: string) => void;
  /** Focus layout: steps the set through Normal, Drop, Failure and Warmup. */
  onCycleType?: (exerciseId: string, set: WorkoutSet, next: ReturnType<typeof nextSetKind>) => void;
}

export interface ActiveExerciseCardProps extends ActiveExerciseCallbacks {
  exercise: SessionExercise;
  focused: boolean;
  supersetLabel: string | null;
  system: UnitSystem;
  defaultRestSeconds: number;
  /**
   * "list": a card per exercise with its name, rest and last time's sets (the list view).
   * "focus": just the "Log your sets" table of the focused view, with a TYPE column.
   */
  layout?: 'list' | 'focus';
}

function previousText(set: WorkoutSet, tracking: TrackingType, system: UnitSystem): string {
  const load = set.weightKg !== null ? formatNumber(weightFromKg(set.weightKg, system), 1) : null;
  switch (tracking) {
    case 'weight_reps':
      return `${load ?? 0} × ${set.reps ?? 0}`;
    case 'weighted_bodyweight':
      return `${load ? `+${load} × ` : ''}${set.reps ?? 0}`;
    case 'assisted_bodyweight':
      return `${load ? `−${load} × ` : ''}${set.reps ?? 0}`;
    case 'bodyweight_reps':
      return `${set.reps ?? 0}`;
    case 'duration':
      return formatDuration(set.durationSeconds ?? 0);
    case 'weight_duration':
      return `${load ?? 0} · ${formatDuration(set.durationSeconds ?? 0)}`;
    case 'distance_duration':
      return [set.distanceM ? formatDistance(set.distanceM, system) : null, set.durationSeconds ? formatDuration(set.durationSeconds) : null].filter(Boolean).join(' · ') || '—';
  }
}

function effortText(set: WorkoutSet): string | null {
  const bits: string[] = [];
  if (set.rpe !== null) bits.push(`RPE ${set.rpe}`);
  if (set.rir !== null) bits.push(`${set.rir} RIR`);
  if (set.toFailure) bits.push('to failure');
  if (set.assistedReps) bits.push(`${set.assistedReps} assisted`);
  if (set.tempo) bits.push(`tempo ${set.tempo}`);
  if (set.notes) bits.push('note');
  return bits.length > 0 ? bits.join(' · ') : null;
}

export const ActiveExerciseCard = memo(function ActiveExerciseCard(props: ActiveExerciseCardProps) {
  const { exercise, focused, supersetLabel, system, defaultRestSeconds, layout = 'list' } = props;
  const { colors } = useTheme();
  const history = useExerciseSessions(exercise.exerciseId, 3);
  const previous = useMemo(() => previousPerformance(history.data ?? [], exercise.exerciseId), [history.data, exercise.exerciseId]);
  const tracking = exercise.snapshot.trackingType;
  const labels = targetLabels(exercise.sets);
  const previousDone = useMemo(() => previous?.sets.filter((s) => s.completedAt !== null) ?? [], [previous]);
  const pendingEmpty = exercise.sets.filter((s) => s.completedAt === null && s.weightKg === null && s.reps === null && s.durationSeconds === null && s.distanceM === null).length;
  const doneCount = exercise.sets.filter((s) => s.completedAt !== null).length;
  const rest = exercise.restSeconds ?? defaultRestSeconds;

  const suggested = useMemo(() => {
    if (previousDone.length === 0) return null;
    const firstTarget = exercise.targets.find((t) => t.setType !== 'warmup');
    return suggestProgression({
      previousSets: previousDone,
      trackingType: tracking,
      repsMin: firstTarget?.repsMin ?? null,
      repsMax: firstTarget?.repsMax ?? null,
      incrementKg: weightIncrementKg(system),
    });
  }, [previousDone, exercise.targets, tracking, system]);
  // Offered as a fill-in only while there are empty sets to fill.
  const progression = pendingEmpty > 0 ? suggested : null;

  if (exercise.skipped) {
    return (
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`active-exercise-${exercise.id}`}>
        <View style={styles.header}>
          {supersetLabel ? <Badge label={supersetLabel} tone="progress" /> : null}
          <Text variant="cardTitle" color="textSecondary" numberOfLines={1} style={styles.flex}>
            {exercise.snapshot.name}
          </Text>
          <Badge label="Skipped" />
          <IconButton icon={Undo2} accessibilityLabel={`Unskip ${exercise.snapshot.name}`} onPress={() => props.onUnskip(exercise.id)} testID={`unskip-${exercise.id}`} />
        </View>
      </View>
    );
  }

  const rows = exercise.sets.map((set, i) => (
    <SetRow
      key={set.id}
      exerciseId={exercise.id}
      exerciseName={exercise.snapshot.name}
      set={set}
      label={labels[i] ?? String(i + 1)}
      tracking={tracking}
      system={system}
      suggestion={suggestionFor(exercise, i, previous)}
      previousSet={previousForIndex(exercise.sets, i, previousDone)}
      layout={layout}
      onOpenSet={props.onOpenSet}
      onToggleSet={props.onToggleSet}
      onChangeSet={props.onChangeSet}
      onCycleType={props.onCycleType}
    />
  ));

  if (layout === 'focus') {
    const previousText = previousSummary(previousDone, tracking, system);
    const goalText = goalSummary(exercise, suggested, system);
    const canCopy = previousDone.length > 0 && pendingEmpty > 0;
    return (
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.surface }]} testID={`active-exercise-${exercise.id}`}>
        <Text variant="section">Log your sets</Text>
        {previousText || goalText ? (
          <View style={styles.summary}>
            {previousText ? (
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`Previous: ${previousText}`}
                accessibilityHint={canCopy ? 'Fills the empty sets with last time’s values' : undefined}
                aria-disabled={!canCopy}
                disabled={!canCopy}
                onPress={() => props.onCopyPrevious(exercise.id, previousDone)}
                pressedScale={1}
                pressedOverlay={canCopy}
                style={styles.summaryItem}
                testID={`copy-previous-${exercise.id}`}
              >
                <Text variant="supporting" color="textSecondary" tabular>
                  Previous: {previousText}
                </Text>
              </PressableScale>
            ) : null}
            {goalText ? (
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`Goal: ${goalText}`}
                accessibilityHint={progression ? 'Fills the empty sets with this goal' : undefined}
                aria-disabled={!progression}
                disabled={!progression}
                onPress={() => {
                  if (progression) props.onUseProgression(exercise.id, progression);
                }}
                pressedScale={1}
                pressedOverlay={progression !== null}
                style={[styles.summaryItem, styles.goal]}
                testID={`progression-${exercise.id}`}
              >
                <Text variant="supportingStrong" color="accentText" tabular align="right">
                  Goal: {goalText}
                </Text>
              </PressableScale>
            ) : null}
          </View>
        ) : null}
        {exercise.notes ? (
          <View style={styles.inline}>
            <StickyNote size={14} color={colors.textTertiary} />
            <Text variant="supporting" color="textSecondary" style={styles.flex}>
              {exercise.notes}
            </Text>
          </View>
        ) : null}
        <View style={styles.table}>
          <View style={styles.row}>
            <Text variant="meta" color="textTertiary" style={styles.setCol} align="center">
              SET
            </Text>
            {columnTitles(tracking, system).map((c) => (
              <Text key={c} variant="meta" color="textTertiary" align="center" style={c === 'TIME' ? styles.timeCol : styles.valueCol}>
                {c}
              </Text>
            ))}
            <Text variant="meta" color="textTertiary" align="center" style={styles.typeCol}>
              TYPE
            </Text>
            <Text variant="meta" color="textTertiary" align="center" style={styles.checkCol}>
              DONE
            </Text>
          </View>
          {rows}
        </View>
        <View style={styles.focusFooter}>
          <PressableScale accessibilityRole="button" accessibilityLabel={`Add a set to ${exercise.snapshot.name}`} onPress={() => props.onAddSet(exercise.id)} style={styles.addSetLeft} testID={`add-set-${exercise.id}`}>
            <Plus size={SIZES.iconSm} color={colors.accentText} />
            <Text variant="supportingStrong" color="accentText">
              Add set
            </Text>
          </PressableScale>
          <Text variant="meta" color="textTertiary" numberOfLines={1} style={styles.legend} accessibilityElementsHidden importantForAccessibility="no">
            {SET_KIND_CYCLE.map((k) => SET_KIND_LABELS[k]).join(' / ')}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: focused ? colors.accent : supersetLabel ? colors.progress : colors.border }]}
      testID={`active-exercise-${exercise.id}`}
    >
      <View style={styles.header}>
        {supersetLabel ? <Badge label={supersetLabel} tone="progress" /> : null}
        <View style={styles.flex}>
          <Text variant="cardTitle" numberOfLines={2}>
            {exercise.snapshot.name}
          </Text>
          <Text variant="meta" color="textTertiary" tabular>
            {doneCount}/{exercise.sets.length} sets
          </Text>
        </View>
        <IconButton icon={Ellipsis} accessibilityLabel={`Options for ${exercise.snapshot.name}`} onPress={() => props.onOpenMenu(exercise.id)} testID={`exercise-options-${exercise.id}`} />
      </View>

      {exercise.notes ? (
        <View style={styles.inline}>
          <StickyNote size={14} color={colors.textTertiary} />
          <Text variant="supporting" color="textSecondary" style={styles.flex}>
            {exercise.notes}
          </Text>
        </View>
      ) : null}

      <View style={styles.chips}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Rest time ${rest === 0 ? 'off' : formatDuration(rest)}. Change`}
          onPress={() => props.onOpenRest(exercise.id)}
          style={[styles.chip, { backgroundColor: colors.elevated }]}
        >
          <Timer size={14} color={colors.textSecondary} />
          <Text variant="meta" color="textSecondary">
            {rest === 0 ? 'No rest' : `Rest ${formatDuration(rest)}`}
          </Text>
        </PressableScale>
        {previousDone.length > 0 && pendingEmpty > 0 ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Copy values from last time into the empty sets"
            onPress={() => props.onCopyPrevious(exercise.id, previousDone)}
            style={[styles.chip, { backgroundColor: colors.elevated }]}
            testID={`copy-previous-${exercise.id}`}
          >
            <Copy size={14} color={colors.textSecondary} />
            <Text variant="meta" color="textSecondary">
              Copy last time
            </Text>
          </PressableScale>
        ) : null}
      </View>

      {progression && progression.reason !== 'repeat' ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Suggestion: ${progressionText(progression, tracking, system)}. Fill the empty sets with it`}
          onPress={() => props.onUseProgression(exercise.id, progression)}
          style={[styles.suggestion, { backgroundColor: colors.progressMuted }]}
          testID={`progression-${exercise.id}`}
        >
          <Sparkles size={14} color={colors.progressText} />
          <Text variant="supporting" color="progressText" style={styles.flex}>
            Try {progressionText(progression, tracking, system)} today
          </Text>
          <Text variant="supportingStrong" color="progressText">
            Use
          </Text>
        </PressableScale>
      ) : null}

      <View style={styles.table}>
        <View style={styles.row}>
          <Text variant="meta" color="textTertiary" style={styles.setCol} align="center">
            SET
          </Text>
          <Text variant="meta" color="textTertiary" style={styles.prevCol} numberOfLines={1}>
            LAST
          </Text>
          {columnTitles(tracking, system).map((c) => (
            <Text key={c} variant="meta" color="textTertiary" align="center" style={c === 'TIME' ? styles.timeCol : styles.valueCol}>
              {c}
            </Text>
          ))}
          <View style={styles.checkCol} />
        </View>
        {rows}
      </View>

      <PressableScale accessibilityRole="button" accessibilityLabel={`Add a set to ${exercise.snapshot.name}`} onPress={() => props.onAddSet(exercise.id)} style={styles.addSet} testID={`add-set-${exercise.id}`}>
        <Plus size={SIZES.iconSm} color={colors.accentText} />
        <Text variant="supportingStrong" color="accentText">
          Add set
        </Text>
      </PressableScale>
    </View>
  );
});

function progressionText(p: ProgressionSuggestion, tracking: TrackingType, system: UnitSystem): string {
  const reps = `${p.reps} ${p.reps === 1 ? 'rep' : 'reps'}`;
  if (p.weightKg === null || tracking === 'bodyweight_reps') return reps;
  const load = `${formatNumber(weightFromKg(p.weightKg, system), 1)} ${weightUnitLabel(system)}`;
  return tracking === 'weighted_bodyweight' ? `+${load} × ${reps}` : `${load} × ${reps}`;
}

function previousForIndex(sets: readonly WorkoutSet[], index: number, previousDone: readonly WorkoutSet[]): WorkoutSet | null {
  const set = sets[index];
  if (!set || previousDone.length === 0) return null;
  const warm = set.setType === 'warmup';
  const order = sets.slice(0, index).filter((s) => (s.setType === 'warmup') === warm).length;
  return previousDone.filter((s) => (s.setType === 'warmup') === warm)[order] ?? null;
}

function columnTitles(tracking: TrackingType, system: UnitSystem): string[] {
  const unit = weightUnitLabel(system).toUpperCase();
  switch (tracking) {
    case 'weight_reps':
      return [unit, 'REPS'];
    case 'weighted_bodyweight':
      return [`+${unit}`, 'REPS'];
    case 'assisted_bodyweight':
      return [`−${unit}`, 'REPS'];
    case 'bodyweight_reps':
      return ['REPS'];
    case 'duration':
      return ['TIME'];
    case 'weight_duration':
      return [unit, 'TIME'];
    case 'distance_duration':
      return [system === 'metric' ? 'KM' : 'MI', 'TIME'];
  }
}

interface SetRowProps {
  exerciseId: string;
  exerciseName: string;
  set: WorkoutSet;
  label: string;
  tracking: TrackingType;
  system: UnitSystem;
  suggestion: SetSuggestion;
  previousSet: WorkoutSet | null;
  layout: 'list' | 'focus';
  onOpenSet: ActiveExerciseCallbacks['onOpenSet'];
  onToggleSet: ActiveExerciseCallbacks['onToggleSet'];
  onChangeSet: ActiveExerciseCallbacks['onChangeSet'];
  onCycleType: ActiveExerciseCallbacks['onCycleType'];
}

const SetRow = memo(function SetRow({ exerciseId, exerciseName, set, label, tracking, system, suggestion, previousSet, layout, onOpenSet, onToggleSet, onChangeSet, onCycleType }: SetRowProps) {
  const { colors } = useTheme();
  const done = set.completedAt !== null;
  const change = (patch: Partial<WorkoutSet>) => onChangeSet(exerciseId, set.id, patch);
  const name = `${exerciseName}, set ${label}`;
  const effort = effortText(set);
  const warm = set.setType === 'warmup';
  const kind = setKind(set);

  const reps = (
    <NumberField
      value={set.reps}
      onChange={(v) => change({ reps: v })}
      max={SET_LIMITS.maxReps}
      accessibilityLabel={`${name}, reps`}
      placeholder={suggestion.reps !== null ? String(suggestion.reps) : (suggestion.repsHint ?? '0')}
      muted={done}
      style={styles.valueCol}
      testID={`set-${set.id}-reps`}
    />
  );
  const weight = (
    <View style={styles.valueCol}>
      <WeightInput
        kg={set.weightKg}
        onChange={(kg) => change({ weightKg: kg })}
        system={system}
        accessibilityLabel={`${name}, ${tracking === 'assisted_bodyweight' ? 'assistance' : tracking === 'weighted_bodyweight' ? 'added weight' : 'weight'}`}
        placeholderKg={suggestion.weightKg}
        muted={done}
        testID={`set-${set.id}-weight`}
      />
    </View>
  );
  const duration = (
    <View style={[styles.timeCol, styles.rowInner]}>
      <DurationInput
        seconds={set.durationSeconds}
        onChange={(s) => change({ durationSeconds: s })}
        accessibilityLabel={`${name}, time`}
        placeholderSeconds={suggestion.durationSeconds}
        muted={done}
        testID={`set-${set.id}-time`}
      />
    </View>
  );

  let inputs;
  switch (tracking) {
    case 'weight_reps':
    case 'weighted_bodyweight':
    case 'assisted_bodyweight':
      inputs = (
        <>
          {weight}
          {reps}
        </>
      );
      break;
    case 'bodyweight_reps':
      inputs = reps;
      break;
    case 'duration':
      inputs = duration;
      break;
    case 'weight_duration':
      inputs = (
        <>
          {weight}
          {duration}
        </>
      );
      break;
    case 'distance_duration':
      inputs = (
        <>
          <View style={styles.valueCol}>
            <DistanceInput
              meters={set.distanceM}
              onChange={(m) => change({ distanceM: m })}
              system={system}
              accessibilityLabel={`${name}, distance`}
              placeholderMeters={suggestion.distanceM}
              muted={done}
              testID={`set-${set.id}-distance`}
            />
          </View>
          {duration}
        </>
      );
      break;
  }

  const fillPrevious = () => {
    if (!previousSet || done) return;
    change({ weightKg: previousSet.weightKg, reps: previousSet.reps, durationSeconds: previousSet.durationSeconds, distanceM: previousSet.distanceM });
  };

  return (
    <View style={[styles.setBlock, done ? { backgroundColor: colors.accentMuted } : null]}>
      <View style={styles.row}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Set ${label}${warm ? ', warm-up' : ''}. Set options`}
          onPress={() => onOpenSet(exerciseId, set.id)}
          style={[styles.setCol, styles.setPill, { backgroundColor: warm ? colors.motivationMuted : colors.elevated }]}
          testID={`set-${set.id}-options`}
        >
          <Text variant="supportingStrong" color={warm ? 'motivationText' : 'text'} tabular>
            {label}
          </Text>
        </PressableScale>
        {layout === 'list' ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={previousSet ? `Last time: ${previousText(previousSet, tracking, system)}. Use these values` : 'No previous set'}
            disabled={!previousSet || done}
            onPress={fillPrevious}
            style={styles.prevCol}
          >
            <Text variant="meta" color="textTertiary" numberOfLines={1} tabular>
              {previousSet ? previousText(previousSet, tracking, system) : '—'}
            </Text>
          </PressableScale>
        ) : null}
        {inputs}
        {layout === 'focus' ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`${name}, type: ${SET_KIND_LABELS[kind]}. Change type`}
            accessibilityHint="Steps through normal, drop, failure and warm-up"
            onPress={() => onCycleType?.(exerciseId, set, nextSetKind(set))}
            style={[styles.typeCol, styles.typePill, { backgroundColor: colors.elevated }]}
            testID={`set-${set.id}-type`}
          >
            <Text variant="meta" weight="bold" color={warm ? 'motivationText' : 'text'} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {SET_KIND_LABELS[kind]}
            </Text>
          </PressableScale>
        ) : null}
        <PressableScale
          accessibilityRole="checkbox"
          aria-checked={done}
          accessibilityLabel={done ? `${name} done. Mark as not done` : `Mark ${name} done`}
          onPress={() => onToggleSet(exerciseId, set, suggestion)}
          style={[styles.checkCol, styles.check, { backgroundColor: done ? colors.accent : colors.elevated }]}
          testID={`set-${set.id}-done`}
        >
          <Check size={20} strokeWidth={2.6} color={done ? colors.onAccent : colors.textTertiary} />
        </PressableScale>
      </View>
      {effort || set.dropSegments.length > 0 ? (
        <View style={styles.effort}>
          {set.dropSegments.map((seg, k) => (
            <Text key={k} variant="meta" color="textSecondary" tabular>
              ↳ {seg.weightKg !== null ? `${weightDisplay(seg.weightKg, system)} ${weightUnitLabel(system)}` : '—'} × {seg.reps ?? 0}
            </Text>
          ))}
          {effort ? (
            <Text variant="meta" color="textSecondary">
              {effort}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: RADII.card, padding: SPACING.md, gap: SPACING.sm, borderWidth: 1.5 },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginRight: -SPACING.xs, marginTop: -SPACING.xxs },
  flex: { flex: 1 },
  inline: { flexDirection: 'row', gap: SPACING.xs, alignItems: 'flex-start' },
  chips: { flexDirection: 'row', gap: SPACING.xs, flexWrap: 'wrap' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs, paddingHorizontal: SPACING.sm, minHeight: 32, borderRadius: RADII.pill },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingHorizontal: SPACING.sm, minHeight: SIZES.touch, borderRadius: RADII.md },
  table: { gap: SPACING.xxs, marginHorizontal: -SPACING.xs },
  setBlock: { borderRadius: RADII.md, paddingHorizontal: SPACING.xs, paddingVertical: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowInner: { flexDirection: 'row' },
  setCol: { width: 36 },
  setPill: { minHeight: SIZES.touch, borderRadius: RADII.sm, alignItems: 'center', justifyContent: 'center' },
  prevCol: { flex: 1.1, minHeight: SIZES.touch, justifyContent: 'center' },
  valueCol: { flex: 1 },
  timeCol: { flex: 1.7 },
  checkCol: { width: SIZES.touch },
  typeCol: { width: 68 },
  typePill: { minHeight: SIZES.touch, borderRadius: RADII.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: SPACING.sm, rowGap: 2 },
  summaryItem: { minHeight: 32, justifyContent: 'center' },
  goal: { flexShrink: 1, marginLeft: 'auto' },
  focusFooter: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginBottom: -SPACING.xs },
  addSetLeft: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs, minHeight: SIZES.touch, paddingRight: SPACING.xs },
  legend: { flex: 1, textAlign: 'right' },
  check: { height: SIZES.touch, borderRadius: RADII.sm, alignItems: 'center', justifyContent: 'center' },
  effort: { paddingLeft: 42, paddingBottom: SPACING.xxs, gap: 2 },
  addSet: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xxs, minHeight: SIZES.touch, marginBottom: -SPACING.xs },
});
