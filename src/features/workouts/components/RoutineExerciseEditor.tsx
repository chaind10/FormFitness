import { Ellipsis, Link2, Plus, StickyNote, Timer, Unlink } from 'lucide-react-native';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { NumberField } from '@/components/ui/NumberField';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import type { TrackingType } from '@/features/exercises/types';
import { DistanceInput, DurationInput, WeightInput } from '@/features/workouts/components/MeasureInputs';
import { SET_LIMITS } from '@/features/workouts/schemas';
import { SET_TYPE_INFO, type RoutineExercise, type SetTarget } from '@/features/workouts/types';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING } from '@/theme/tokens';
import { formatDuration, weightUnitLabel, type UnitSystem } from '@/utils/units';

export interface RoutineExerciseEditorProps {
  item: RoutineExercise;
  index: number;
  /** Superset letter with position, e.g. "A1", or null. */
  supersetLabel: string | null;
  linkedWithNext: boolean;
  hasNext: boolean;
  system: UnitSystem;
  defaultRestSeconds: number;
  onChangeTargets: (index: number, targets: SetTarget[]) => void;
  onAddSet: (index: number) => void;
  onOpenMenu: (index: number) => void;
  onOpenSetType: (index: number, setIndex: number) => void;
  onOpenRest: (index: number) => void;
  onOpenNotes: (index: number, notes: string | null) => void;
  onToggleLink: (index: number) => void;
}

function columnsFor(tracking: TrackingType, system: UnitSystem): string[] {
  const unit = weightUnitLabel(system);
  switch (tracking) {
    case 'weight_reps':
      return [unit, 'Reps'];
    case 'weighted_bodyweight':
      return [`+${unit}`, 'Reps'];
    case 'assisted_bodyweight':
      return [`−${unit}`, 'Reps'];
    case 'bodyweight_reps':
      return ['Reps'];
    case 'duration':
      return ['Time'];
    case 'weight_duration':
      return [unit, 'Time'];
    case 'distance_duration':
      return [system === 'metric' ? 'km' : 'mi', 'Time'];
  }
}

export function targetLabels(targets: readonly Pick<SetTarget, 'setType'>[]): string[] {
  let n = 0;
  return targets.map((t) => (t.setType === 'warmup' ? 'W' : `${(n += 1)}${SET_TYPE_INFO[t.setType].short}`));
}

export const RoutineExerciseEditor = memo(function RoutineExerciseEditor({
  item,
  index,
  supersetLabel,
  linkedWithNext,
  hasNext,
  system,
  defaultRestSeconds,
  onChangeTargets,
  onAddSet,
  onOpenMenu,
  onOpenSetType,
  onOpenRest,
  onOpenNotes,
  onToggleLink,
}: RoutineExerciseEditorProps) {
  const { colors } = useTheme();
  const tracking = item.snapshot.trackingType;
  const labels = targetLabels(item.targets);
  const columns = columnsFor(tracking, system);
  const name = item.snapshot.name;
  const rest = item.restSeconds ?? defaultRestSeconds;

  const patch = (setIndex: number, p: Partial<SetTarget>) => {
    const next = item.targets.map((t, i) => (i === setIndex ? { ...t, ...p } : t));
    onChangeTargets(index, next);
  };

  const repsInputs = (t: SetTarget, i: number) => (
    <View style={styles.reps}>
      <NumberField
        value={t.repsMin}
        onChange={(v) => patch(i, { repsMin: v, repsMax: t.repsMax !== null && v !== null && v > t.repsMax ? v : t.repsMax })}
        max={SET_LIMITS.maxReps}
        accessibilityLabel={`${name}, set ${labels[i]}, lowest reps`}
        placeholder="8"
        style={styles.flex}
        testID={`target-${index}-${i}-repsMin`}
      />
      <Text variant="supporting" color="textTertiary" importantForAccessibility="no" accessibilityElementsHidden>
        –
      </Text>
      <NumberField
        value={t.repsMax}
        onChange={(v) => patch(i, { repsMax: v })}
        max={SET_LIMITS.maxReps}
        invalid={t.repsMin !== null && t.repsMax !== null && t.repsMax < t.repsMin}
        accessibilityLabel={`${name}, set ${labels[i]}, highest reps (optional)`}
        placeholder="12"
        style={styles.flex}
        testID={`target-${index}-${i}-repsMax`}
      />
    </View>
  );

  const inputs = (t: SetTarget, i: number) => {
    const weight = (
      <WeightInput
        kg={t.weightKg}
        onChange={(kg) => patch(i, { weightKg: kg })}
        system={system}
        accessibilityLabel={`${name}, set ${labels[i]}, ${tracking === 'assisted_bodyweight' ? 'assistance' : tracking === 'weighted_bodyweight' ? 'added weight' : 'weight'}`}
        testID={`target-${index}-${i}-weight`}
      />
    );
    const duration = (
      <DurationInput
        seconds={t.durationSeconds}
        onChange={(s) => patch(i, { durationSeconds: s })}
        accessibilityLabel={`${name}, set ${labels[i]}, time`}
        testID={`target-${index}-${i}-time`}
      />
    );
    switch (tracking) {
      case 'weight_reps':
      case 'weighted_bodyweight':
      case 'assisted_bodyweight':
        return (
          <>
            {weight}
            {repsInputs(t, i)}
          </>
        );
      case 'bodyweight_reps':
        return repsInputs(t, i);
      case 'duration':
        return duration;
      case 'weight_duration':
        return (
          <>
            {weight}
            {duration}
          </>
        );
      case 'distance_duration':
        return (
          <>
            <DistanceInput
              meters={t.distanceM}
              onChange={(m) => patch(i, { distanceM: m })}
              system={system}
              accessibilityLabel={`${name}, set ${labels[i]}, distance`}
              testID={`target-${index}-${i}-distance`}
            />
            {duration}
          </>
        );
    }
  };

  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: supersetLabel ? colors.progress : colors.border }]}
      testID={`routine-exercise-${index}`}
    >
      <View style={styles.header}>
        {supersetLabel ? <Badge label={supersetLabel} tone="progress" /> : null}
        <View style={styles.flex}>
          <Text variant="cardTitle" numberOfLines={2}>
            {name}
          </Text>
        </View>
        <IconButton icon={Ellipsis} accessibilityLabel={`Options for ${name}`} onPress={() => onOpenMenu(index)} testID={`exercise-menu-${index}`} />
      </View>

      <View style={styles.meta}>
        <MetaButton icon={Timer} label={rest === 0 ? 'No rest' : `Rest ${formatDuration(rest)}`} onPress={() => onOpenRest(index)} accessibilityLabel={`Rest time for ${name}: ${rest === 0 ? 'none' : formatDuration(rest)}. Change`} />
        <MetaButton icon={StickyNote} label={item.notes ? 'Edit note' : 'Add note'} onPress={() => onOpenNotes(index, item.notes)} accessibilityLabel={item.notes ? `Edit note for ${name}` : `Add a note for ${name}`} />
      </View>
      {item.notes ? (
        <Text variant="supporting" color="textSecondary" numberOfLines={3}>
          {item.notes}
        </Text>
      ) : null}

      {item.targets.length > 0 ? (
        <View style={styles.table}>
          <View style={styles.row}>
            <Text variant="meta" color="textTertiary" style={styles.setCol}>
              SET
            </Text>
            {columns.map((c) => (
              <Text key={c} variant="meta" color="textTertiary" align="center" style={c === 'Time' ? styles.timeCol : styles.flex}>
                {c.toUpperCase()}
              </Text>
            ))}
          </View>
          {item.targets.map((t, i) => (
            <View key={i} style={styles.row}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`Set ${labels[i]}, ${SET_TYPE_INFO[t.setType].label}. Change type or remove`}
                onPress={() => onOpenSetType(index, i)}
                style={[styles.setCol, styles.setPill, { backgroundColor: t.setType === 'warmup' ? colors.motivationMuted : colors.elevated }]}
                testID={`target-${index}-${i}-type`}
              >
                <Text variant="supportingStrong" color={t.setType === 'warmup' ? 'motivationText' : 'text'} tabular>
                  {labels[i]}
                </Text>
              </PressableScale>
              {inputs(t, i)}
            </View>
          ))}
        </View>
      ) : (
        <Text variant="supporting" color="textSecondary">
          No sets planned. Add one below.
        </Text>
      )}

      <View style={styles.footer}>
        <PressableScale accessibilityRole="button" accessibilityLabel={`Add a set to ${name}`} onPress={() => onAddSet(index)} style={styles.footerButton} testID={`add-target-${index}`}>
          <Plus size={SIZES.iconSm} color={colors.accentText} />
          <Text variant="supportingStrong" color="accentText">
            Add set
          </Text>
        </PressableScale>
        {hasNext ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={linkedWithNext ? `Unlink ${name} from the next exercise` : `Superset ${name} with the next exercise`}
            onPress={() => onToggleLink(index)}
            style={styles.footerButton}
            testID={`link-${index}`}
          >
            {linkedWithNext ? <Unlink size={SIZES.iconSm} color={colors.progressText} /> : <Link2 size={SIZES.iconSm} color={colors.progressText} />}
            <Text variant="supportingStrong" color="progressText">
              {linkedWithNext ? 'Unlink next' : 'Superset with next'}
            </Text>
          </PressableScale>
        ) : null}
      </View>
    </View>
  );
});

function MetaButton({ icon: Icon, label, onPress, accessibilityLabel }: { icon: typeof Timer; label: string; onPress: () => void; accessibilityLabel: string }) {
  const { colors } = useTheme();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={[styles.metaButton, { backgroundColor: colors.elevated }]}>
      <Icon size={14} color={colors.textSecondary} />
      <Text variant="meta" color="textSecondary">
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: RADII.card, padding: SPACING.md, gap: SPACING.sm, borderWidth: StyleSheet.hairlineWidth * 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginRight: -SPACING.xs, marginTop: -SPACING.xxs },
  flex: { flex: 1 },
  meta: { flexDirection: 'row', gap: SPACING.xs, flexWrap: 'wrap' },
  metaButton: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs, paddingHorizontal: SPACING.sm, minHeight: 32, borderRadius: RADII.pill },
  table: { gap: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  setCol: { width: 44, textAlign: 'center' },
  setPill: { minHeight: SIZES.touch, borderRadius: RADII.sm, alignItems: 'center', justifyContent: 'center' },
  reps: { flex: 1.4, flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs },
  timeCol: { flex: 1.6 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.sm, marginBottom: -SPACING.xs },
  footerButton: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs, minHeight: SIZES.touch, paddingHorizontal: SPACING.xxs },
});
