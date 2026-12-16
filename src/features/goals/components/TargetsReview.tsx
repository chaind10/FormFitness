import { Info } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Text } from '@/components/ui/Text';
import { TargetsEditor } from '@/features/goals/components/TargetsEditor';
import { estimateForProfile, goalHasPace } from '@/features/goals/logic/estimate-from-profile';
import { draftFromTargets, parseTargetDraft, type TargetDraft, type TargetErrors } from '@/features/goals/logic/target-draft';
import { reviewManualTargets, type NutritionTargets, type TargetEstimate } from '@/features/goals/logic/targets';
import type { TargetsInput } from '@/features/goals/schemas';
import { OptionCard } from '@/features/onboarding/components/OptionCard';
import { GOAL_LABELS, PACE_LABELS } from '@/features/profile/labels';
import { GOAL_PACES, type GoalPace, type Profile } from '@/features/profile/types';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';
import { toDayKey } from '@/utils/dates';

const NO_TARGETS: NutritionTargets = {
  caloriesKcal: null,
  proteinG: null,
  carbsG: null,
  fatG: null,
  waterMl: 2000,
  workoutsPerWeek: 3,
  trackCalories: false,
  trackMacros: false,
  trackWater: true,
};

const MISSING_LABELS = { age: 'date of birth', height: 'height', weight: 'weight', activity: 'activity level' } as const;

export interface TargetsReviewState {
  estimate: TargetEstimate | null;
  pace: GoalPace;
  setPace: (pace: GoalPace) => void;
  draft: TargetDraft;
  setDraft: (draft: TargetDraft) => void;
  errors: TargetErrors;
  problems: string[];
  resetToEstimate: () => void;
  /** Validates everything; returns the record to save or null (errors are then shown). */
  validate: () => TargetsInput | null;
}

export function useTargetsReview(profile: Profile, weightKg: number | null, initial: (NutritionTargets & { goalPace?: GoalPace }) | null): TargetsReviewState {
  const today = toDayKey();
  const [pace, setPaceState] = useState<GoalPace>(initial?.goalPace ?? profile.goalPace);
  const estimate = useMemo(() => estimateForProfile(profile, weightKg, pace, today), [profile, weightKg, pace, today]);
  const [draft, setDraftState] = useState<TargetDraft>(() => draftFromTargets(initial ?? estimate?.targets ?? NO_TARGETS, profile.unitSystem));
  const [errors, setErrors] = useState<TargetErrors>({});
  const [problems, setProblems] = useState<string[]>([]);

  const setDraft = (next: TargetDraft) => {
    setDraftState(next);
    if (problems.length > 0) setProblems([]);
    if (Object.keys(errors).length > 0) setErrors({});
  };

  const setPace = (next: GoalPace) => {
    setPaceState(next);
    const e = estimateForProfile(profile, weightKg, next, today);
    if (!e) return;
    // A new pace changes the calorie estimate; keep the person's other choices.
    const fresh = draftFromTargets(e.targets, profile.unitSystem);
    setDraft({ ...draft, calories: fresh.calories, protein: fresh.protein, carbs: fresh.carbs, fat: fresh.fat, macrosEdited: false });
  };

  const resetToEstimate = () => {
    if (estimate) setDraft(draftFromTargets(estimate.targets, profile.unitSystem));
  };

  const validate = (): TargetsInput | null => {
    const parsed = parseTargetDraft(draft, profile.unitSystem);
    setErrors(parsed.errors);
    if (!parsed.targets) {
      setProblems([]);
      return null;
    }
    const t = parsed.targets;
    const found = reviewManualTargets(
      {
        caloriesKcal: t.trackCalories ? t.caloriesKcal : null,
        proteinG: t.trackMacros ? t.proteinG : null,
        carbsG: t.trackMacros ? t.carbsG : null,
        fatG: t.trackMacros ? t.fatG : null,
        waterMl: t.trackWater ? t.waterMl : null,
      },
      { isMinor: estimate?.isMinor ?? false, maintenanceKcal: estimate?.maintenanceKcal ?? null },
    );
    setProblems(found);
    if (found.length > 0) return null;
    return { effectiveFrom: today, primaryGoal: profile.primaryGoal ?? 'unsure', goalPace: estimate?.isMinor ? 'gentle' : pace, ...t };
  };

  return { estimate, pace, setPace, draft, setDraft, errors, problems, resetToEstimate, validate };
}

export interface TargetsReviewProps {
  state: TargetsReviewState;
  profile: Profile;
  onAddDetails?: () => void;
}

export function TargetsReview({ state, profile, onAddDetails }: TargetsReviewProps) {
  const { colors } = useTheme();
  const { estimate } = state;
  const goal = profile.primaryGoal ?? 'unsure';
  const showPace = goalHasPace(goal) && estimate !== null && !estimate.isMinor && estimate.missing.length === 0;
  const missing = estimate?.missing ?? [];
  const missingText = missing.map((m) => MISSING_LABELS[m]);

  return (
    <View style={styles.root}>
      <InlineAlert
        tone="info"
        title="These are estimates"
        message="Everyone's body is different. Use these as a starting point, then adjust based on how you feel and how things change over a few weeks."
      />

      {estimate?.isMinor ? (
        <InlineAlert
          tone="info"
          title="Built for growing bodies"
          message="Because you're under 18, FORM won't set a calorie deficit or surplus. If you have questions about food or weight, a doctor or registered dietitian can help."
          testID="minor-notice"
        />
      ) : null}

      {missing.length > 0 ? (
        <InlineAlert
          tone="info"
          title="Want a calorie estimate?"
          message={`Add your ${listText(missingText)} and we'll estimate your calories. You can also type your own targets below.`}
          actionLabel={onAddDetails ? 'Add details' : undefined}
          onAction={onAddDetails}
          testID="missing-details"
        />
      ) : null}

      {showPace ? (
        <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Pace">
          <Text variant="section">{goal === 'lose_fat' ? 'How quickly?' : 'How quickly to build?'}</Text>
          <Text variant="supporting" color="textSecondary">
            {`Your goal: ${GOAL_LABELS[goal].title.toLowerCase()}. Both options are moderate by design.`}
          </Text>
          {GOAL_PACES.map((p) => (
            <OptionCard
              key={p}
              title={PACE_LABELS[p].title}
              description={paceDescription(goal, p)}
              selected={state.pace === p}
              onPress={() => state.setPace(p)}
              testID={`pace-${p}`}
            />
          ))}
        </View>
      ) : null}

      <TargetsEditor
        draft={state.draft}
        onChange={state.setDraft}
        errors={state.errors}
        unitSystem={profile.unitSystem}
        estimatedProteinG={estimate?.targets.proteinG ?? null}
      />

      {state.problems.length > 0 ? (
        <InlineAlert tone="danger" title="A few things to check" message={state.problems.join('\n')} testID="target-problems" />
      ) : null}

      {estimate && estimate.notes.length > 0 ? (
        <Card variant="outline" style={styles.notes} accessibilityLabel={`How we estimated this. ${estimate.notes.join(' ')}`}>
          <View style={styles.notesHeader}>
            <Info size={18} color={colors.textSecondary} />
            <Text variant="cardTitle">How we estimated this</Text>
          </View>
          {estimate.notes.map((note) => (
            <Text key={note} variant="supporting" color="textSecondary">
              {`• ${note}`}
            </Text>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

function paceDescription(goal: Profile['primaryGoal'], pace: GoalPace): string {
  if (goal === 'lose_fat') return pace === 'gentle' ? 'About 10% below your estimated needs.' : 'About 15% below your estimated needs, never below a safe minimum.';
  return pace === 'gentle' ? 'About 5% above your estimated needs.' : 'About 10% above your estimated needs.';
}

function listText(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const styles = StyleSheet.create({
  root: { gap: SPACING.lg },
  group: { gap: SPACING.sm },
  notes: { gap: SPACING.xs },
  notesHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
});
