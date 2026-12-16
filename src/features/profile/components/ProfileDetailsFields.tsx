import { StyleSheet, View } from 'react-native';

import { ChipGroup } from '@/components/ui/Chip';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { ACTIVITY_DESCRIPTIONS } from '@/features/goals/logic/energy';
import { OptionCard } from '@/features/onboarding/components/OptionCard';
import { BirthDateField, HeightField, WeightField } from '@/features/profile/components/BodyFields';
import { convertDraftUnits, LIMITATIONS_MAX, type DetailsDraft, type DetailsErrors } from '@/features/profile/logic/details-draft';
import { ALLERGEN_LABELS, DIET_LABELS, EQUIPMENT_LABELS, EXPERIENCE_LABELS, options, SEX_LABELS } from '@/features/profile/labels';
import { ACTIVITY_LEVELS, EXPERIENCE_LEVELS, type Sex } from '@/features/profile/types';
import { SPACING } from '@/theme/tokens';
import type { UnitSystem } from '@/utils/units';

export type DetailsSection = 'body' | 'activity' | 'equipment' | 'food' | 'health';
export const ALL_DETAILS_SECTIONS: readonly DetailsSection[] = ['body', 'activity', 'equipment', 'food', 'health'];

const UNIT_OPTIONS = [
  { value: 'metric' as const, label: 'Metric', accessibilityLabel: 'Metric: kilograms and centimetres' },
  { value: 'imperial' as const, label: 'Imperial', accessibilityLabel: 'Imperial: pounds, feet and inches' },
];

const SEX_OPTIONS = options(SEX_LABELS);
const DAY_OPTIONS = ['1', '2', '3', '4', '5', '6', '7'].map((value) => ({ value, label: value }));

export interface ProfileDetailsFieldsProps {
  draft: DetailsDraft;
  onChange: (draft: DetailsDraft) => void;
  errors: DetailsErrors;
  sections?: readonly DetailsSection[];
  /** Label for the weight field, e.g. "Today's weight" in settings. */
  weightLabel?: string;
  weightHelper?: string;
}

/** Every field is optional and says why it is asked. */
export function ProfileDetailsFields({ draft, onChange, errors, sections = ALL_DETAILS_SECTIONS, weightLabel, weightHelper }: ProfileDetailsFieldsProps) {
  const set = <K extends keyof DetailsDraft>(key: K, value: DetailsDraft[K]) => onChange({ ...draft, [key]: value });
  const show = (s: DetailsSection) => sections.includes(s);

  return (
    <View style={styles.root}>
      {show('body') ? (
        <Group title="About you" description="Used to estimate your energy needs. Skip anything you'd rather not share.">
          <View style={styles.field}>
            <FieldLabel label="Units" />
            <SegmentedControl<UnitSystem>
              options={UNIT_OPTIONS}
              value={draft.unitSystem}
              onChange={(next) => onChange(convertDraftUnits(draft, next))}
              accessibilityLabel="Units"
              testID="units"
            />
          </View>
          <BirthDateField value={draft.birth} onChange={(v) => set('birth', v)} error={errors.birth ?? null} />
          <View style={styles.field}>
            <FieldLabel label="Sex" optional />
            <ChipGroup<Sex>
              options={SEX_OPTIONS}
              value={draft.sex}
              onChange={(v) => set('sex', draft.sex === v ? null : v)}
              accessibilityLabel="Sex"
              testID="sex"
            />
            <Text variant="supporting" color="textTertiary">
              Only used in the energy formula, which differs slightly by sex.
            </Text>
          </View>
          <HeightField system={draft.unitSystem} value={draft.height} onChange={(v) => set('height', v)} error={errors.height ?? null} />
          <WeightField
            system={draft.unitSystem}
            value={draft.weight}
            onChange={(v) => set('weight', v)}
            error={errors.weight ?? null}
            label={weightLabel}
            helper={weightHelper ?? 'Saved to your progress as today’s weigh-in. You can hide weight numbers in Settings.'}
          />
        </Group>
      ) : null}

      {show('activity') ? (
        <Group title="Activity and training" description="Helps us suggest a realistic number of workouts and your energy needs.">
          <View style={styles.field} accessibilityRole="radiogroup" accessibilityLabel="Daily activity">
            <FieldLabel label="How active is your day?" optional />
            {ACTIVITY_LEVELS.map((level) => (
              <OptionCard
                key={level}
                title={ACTIVITY_DESCRIPTIONS[level].label}
                description={ACTIVITY_DESCRIPTIONS[level].description}
                selected={draft.activityLevel === level}
                onPress={() => set('activityLevel', draft.activityLevel === level ? null : level)}
                testID={`activity-${level}`}
              />
            ))}
          </View>
          <View style={styles.field} accessibilityRole="radiogroup" accessibilityLabel="Training experience">
            <FieldLabel label="Training experience" optional />
            {EXPERIENCE_LEVELS.map((level) => (
              <OptionCard
                key={level}
                title={EXPERIENCE_LABELS[level].title}
                description={EXPERIENCE_LABELS[level].description}
                selected={draft.experienceLevel === level}
                onPress={() => set('experienceLevel', draft.experienceLevel === level ? null : level)}
                testID={`experience-${level}`}
              />
            ))}
          </View>
          <View style={styles.field}>
            <FieldLabel label="Days a week you'd like to train" optional />
            <ChipGroup<string>
              options={DAY_OPTIONS}
              value={draft.trainingDaysPerWeek === null ? null : String(draft.trainingDaysPerWeek)}
              onChange={(v) => {
                const n = Number(v);
                set('trainingDaysPerWeek', draft.trainingDaysPerWeek === n ? null : n);
              }}
              accessibilityLabel="Training days per week"
              testID="training-days"
            />
            <Text variant="supporting" color="textTertiary">
              We’ll plan around this and always leave room for rest.
            </Text>
          </View>
        </Group>
      ) : null}

      {show('equipment') ? (
        <Group title="Equipment you can use" description="We'll suggest exercises that fit what you have.">
          <ChipGroup
            multiple
            options={options(EQUIPMENT_LABELS)}
            value={draft.equipment}
            onChange={(v) => set('equipment', v)}
            accessibilityLabel="Available equipment"
            testID="equipment"
          />
        </Group>
      ) : null}

      {show('food') ? (
        <Group title="Food preferences" description="Used to tailor suggestions. FORM never hides foods from you.">
          <View style={styles.field}>
            <FieldLabel label="Eating style" optional />
            <ChipGroup
              multiple
              options={options(DIET_LABELS)}
              value={draft.dietaryPreferences}
              onChange={(v) => set('dietaryPreferences', v)}
              accessibilityLabel="Eating style"
              testID="diet"
            />
          </View>
          <View style={styles.field}>
            <FieldLabel label="Allergies and intolerances" optional />
            <ChipGroup
              multiple
              options={options(ALLERGEN_LABELS)}
              value={draft.allergies}
              onChange={(v) => set('allergies', v)}
              accessibilityLabel="Allergies and intolerances"
              testID="allergies"
            />
            <Text variant="supporting" color="textTertiary">
              We’ll point out foods that list these allergens when that information is available. Always check the label.
            </Text>
          </View>
        </Group>
      ) : null}

      {show('health') ? (
        <Group title="Injuries or limitations" description="Anything we should keep in mind, such as a sore knee or a recent surgery.">
          <TextField
            label="Notes"
            optional
            value={draft.limitations}
            onChangeText={(v) => set('limitations', v.slice(0, LIMITATIONS_MAX + 50))}
            multiline
            maxLength={LIMITATIONS_MAX + 50}
            placeholder="For example: avoid overhead pressing for now"
            error={errors.limitations ?? null}
            helper="FORM doesn't give medical advice. If something hurts, check with a health professional before training."
            testID="limitations"
          />
        </Group>
      ) : null}
    </View>
  );
}

function Group({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <View style={styles.groupHeader}>
        <Text variant="section">{title}</Text>
        <Text variant="supporting" color="textSecondary">
          {description}
        </Text>
      </View>
      {children}
    </View>
  );
}

function FieldLabel({ label, optional = false }: { label: string; optional?: boolean }) {
  return (
    <View style={styles.labelRow}>
      <Text variant="supportingStrong" color="textSecondary">
        {label}
      </Text>
      {optional ? (
        <Text variant="meta" color="textTertiary">
          Optional
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.xxl },
  group: { gap: SPACING.md },
  groupHeader: { gap: SPACING.xxs },
  field: { gap: SPACING.xs },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
});
