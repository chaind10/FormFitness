import { Droplets, Dumbbell, Flame, Scale3d } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Stepper, SwitchRow } from '@/components/ui/controls';
import { toneStyle, type Tone } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import {
  macroCalories,
  rebalanceMacros,
  waterUnit,
  withCalories,
  withMacro,
  type TargetDraft,
  type TargetErrors,
} from '@/features/goals/logic/target-draft';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { parseDecimalInput } from '@/utils/numbers';
import { formatNumber, type UnitSystem } from '@/utils/units';

export interface TargetsEditorProps {
  draft: TargetDraft;
  onChange: (draft: TargetDraft) => void;
  errors: TargetErrors;
  unitSystem: UnitSystem;
  /** Protein the estimate aims for; used when macros are rebalanced. */
  estimatedProteinG: number | null;
}

const NUMERIC = /[^\d.,]/g;

export function TargetsEditor({ draft, onChange, errors, unitSystem, estimatedProteinG }: TargetsEditorProps) {
  const kcal = parseDecimalInput(draft.calories);
  const fromMacros = macroCalories(draft);
  const mismatch = kcal !== null && fromMacros !== null && Math.abs(fromMacros - kcal) > Math.max(100, kcal * 0.1);

  return (
    <View style={styles.root}>
      <TargetCard icon={Flame} tone="accent" title="Calories" description="Your daily energy target.">
        <TextField
          label="Daily calories"
          value={draft.calories}
          onChangeText={(t) => onChange(withCalories(draft, t.replace(NUMERIC, '').slice(0, 5), estimatedProteinG))}
          keyboardType="number-pad"
          suffix="kcal"
          error={errors.calories ?? null}
          editable={draft.trackCalories}
          testID="target-calories"
        />
        <SwitchRow
          label="Track calories"
          description="Turn off to focus on protein and habits instead."
          value={draft.trackCalories}
          onValueChange={(v) => onChange({ ...draft, trackCalories: v })}
          testID="track-calories"
        />
      </TargetCard>

      <TargetCard icon={Scale3d} tone="progress" title="Protein, carbs and fat" description="Protein matters most. Carbs and fat can flex day to day.">
        <View style={styles.row}>
          <TextField
            label="Protein"
            value={draft.protein}
            onChangeText={(t) => onChange(withMacro(draft, 'protein', t.replace(NUMERIC, '').slice(0, 4)))}
            keyboardType="number-pad"
            suffix="g"
            error={errors.protein ?? null}
            editable={draft.trackMacros}
            containerStyle={styles.cell}
            testID="target-protein"
          />
          <TextField
            label="Carbs"
            value={draft.carbs}
            onChangeText={(t) => onChange(withMacro(draft, 'carbs', t.replace(NUMERIC, '').slice(0, 4)))}
            keyboardType="number-pad"
            suffix="g"
            error={errors.carbs ?? null}
            editable={draft.trackMacros}
            containerStyle={styles.cell}
            testID="target-carbs"
          />
          <TextField
            label="Fat"
            value={draft.fat}
            onChangeText={(t) => onChange(withMacro(draft, 'fat', t.replace(NUMERIC, '').slice(0, 4)))}
            keyboardType="number-pad"
            suffix="g"
            error={errors.fat ?? null}
            editable={draft.trackMacros}
            containerStyle={styles.cell}
            testID="target-fat"
          />
        </View>
        {fromMacros !== null ? (
          <View style={styles.macroTotal}>
            <Text variant="supporting" color={mismatch ? 'text' : 'textSecondary'} style={styles.flex}>
              {`These add up to ${formatNumber(fromMacros)} kcal${kcal !== null ? ` (target ${formatNumber(kcal)} kcal)` : ''}.`}
            </Text>
            {mismatch ? (
              <Button
                label="Balance"
                size="compact"
                variant="outline"
                onPress={() => onChange(rebalanceMacros(draft, estimatedProteinG))}
                accessibilityHint="Keeps your protein and splits the remaining calories between carbs and fat"
                testID="balance-macros"
              />
            ) : null}
          </View>
        ) : null}
        <SwitchRow
          label="Track macros"
          value={draft.trackMacros}
          onValueChange={(v) => onChange({ ...draft, trackMacros: v })}
          testID="track-macros"
        />
      </TargetCard>

      <TargetCard icon={Droplets} tone="hydration" title="Water" description="Needs rise with heat, sweat and exercise.">
        <TextField
          label="Daily water"
          value={draft.water}
          onChangeText={(t) => onChange({ ...draft, water: t.replace(NUMERIC, '').slice(0, 5) })}
          keyboardType="decimal-pad"
          suffix={waterUnit(unitSystem)}
          error={errors.water ?? null}
          editable={draft.trackWater}
          testID="target-water"
        />
        <SwitchRow label="Track water" value={draft.trackWater} onValueChange={(v) => onChange({ ...draft, trackWater: v })} testID="track-water" />
      </TargetCard>

      <TargetCard icon={Dumbbell} tone="motivation" title="Workouts" description="A weekly goal you can realistically keep.">
        <Stepper
          label="Workouts per week"
          value={draft.workoutsPerWeek ?? 3}
          onChange={(v) => onChange({ ...draft, workoutsPerWeek: v })}
          min={1}
          max={7}
          format={(v) => (v === 1 ? '1 workout' : `${v} workouts`)}
          testID="target-workouts"
        />
        {errors.workoutsPerWeek ? (
          <Text variant="supporting" color="danger" accessibilityRole="alert">
            {errors.workoutsPerWeek}
          </Text>
        ) : null}
      </TargetCard>
    </View>
  );
}

function TargetCard({
  icon: Icon,
  tone,
  title,
  description,
  children,
}: {
  icon: typeof Flame;
  tone: Tone;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const t = toneStyle(tone, colors);
  return (
    <Card style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={[styles.icon, { backgroundColor: t.background }]}>
          <Icon size={20} color={t.icon} strokeWidth={2.2} />
        </View>
        <View style={styles.flex}>
          <Text variant="cardTitle">{title}</Text>
          <Text variant="supporting" color="textSecondary">
            {description}
          </Text>
        </View>
      </View>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.md },
  card: { gap: SPACING.md },
  cardHeader: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'center' },
  icon: { width: 40, height: 40, borderRadius: RADII.md, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: SPACING.xs },
  cell: { flex: 1, minWidth: 0 },
  macroTotal: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
});
