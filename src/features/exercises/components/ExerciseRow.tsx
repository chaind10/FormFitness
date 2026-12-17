import { Dumbbell, HeartPulse, Star } from 'lucide-react-native';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { type Exercise, MUSCLE_LABELS } from '@/features/exercises/types';
import { EQUIPMENT_LABELS } from '@/features/profile/labels';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING } from '@/theme/tokens';

export const EXERCISE_ROW_HEIGHT = 72;

export function exerciseSummary(e: Exercise): string {
  const muscles = e.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(', ');
  const equipment = e.equipment.filter((q) => q !== 'bodyweight').map((q) => EQUIPMENT_LABELS[q]);
  return [muscles, equipment.length > 0 ? equipment.join(', ') : e.category === 'cardio' ? null : 'Body weight'].filter(Boolean).join(' · ');
}

export interface ExerciseRowProps {
  exercise: Exercise;
  onPress: (exercise: Exercise) => void;
  /** Browse mode: a favorite toggle. */
  favorite?: boolean;
  onToggleFavorite?: (exercise: Exercise) => void;
  /** Pick mode: 1-based position among the chosen exercises, or 0 when not chosen. */
  pickedOrder?: number;
  picking?: boolean;
  disabled?: boolean;
}

export const ExerciseRow = memo(function ExerciseRow({ exercise, onPress, favorite, onToggleFavorite, pickedOrder = 0, picking = false, disabled = false }: ExerciseRowProps) {
  const { colors } = useTheme();
  const Icon = exercise.category === 'cardio' ? HeartPulse : Dumbbell;
  const summary = exerciseSummary(exercise);
  const picked = pickedOrder > 0;
  return (
    <View style={styles.row}>
      <PressableScale
        accessibilityRole={picking ? 'checkbox' : 'button'}
        aria-checked={picking ? picked : undefined}
        aria-disabled={disabled}
        accessibilityLabel={`${exercise.name}. ${summary}${exercise.isCustom ? '. Custom exercise' : ''}`}
        accessibilityHint={picking ? undefined : 'Opens exercise details'}
        onPress={() => onPress(exercise)}
        disabled={disabled}
        pressedScale={1}
        pressedOverlay
        style={[styles.main, disabled ? styles.disabled : null]}
        testID={`exercise-${exercise.id}`}
      >
        <View style={[styles.icon, { backgroundColor: exercise.category === 'cardio' ? colors.hydrationMuted : colors.accentMuted }]}>
          <Icon size={SIZES.iconSm} color={exercise.category === 'cardio' ? colors.hydrationText : colors.accentText} />
        </View>
        <View style={styles.text}>
          <View style={styles.titleRow}>
            <Text variant="bodyStrong" numberOfLines={1} style={styles.flexShrink}>
              {exercise.name}
            </Text>
            {exercise.isCustom ? <Badge label="Custom" tone="progress" /> : null}
          </View>
          <Text variant="supporting" color="textSecondary" numberOfLines={1}>
            {summary}
          </Text>
        </View>
        {picking ? (
          <View
            style={[
              styles.check,
              picked ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: colors.borderStrong },
            ]}
          >
            {picked ? (
              <Text variant="meta" weight="semibold" color="onAccent" tabular>
                {pickedOrder}
              </Text>
            ) : null}
          </View>
        ) : null}
      </PressableScale>
      {onToggleFavorite ? (
        <IconButton
          icon={Star}
          accessibilityLabel={favorite ? `Remove ${exercise.name} from favorites` : `Add ${exercise.name} to favorites`}
          selected={favorite}
          color={favorite ? colors.motivationText : colors.textTertiary}
          onPress={() => onToggleFavorite(exercise)}
          testID={`favorite-${exercise.id}`}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: EXERCISE_ROW_HEIGHT },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: RADII.md, minHeight: SIZES.touch },
  disabled: { opacity: 0.45 },
  icon: { width: 40, height: 40, borderRadius: RADII.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  flexShrink: { flexShrink: 1 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginRight: SPACING.xs },
});
