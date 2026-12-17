import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ErrorState, LoadingState } from '@/components/ui/display';
import { useToast } from '@/components/ui/Toast';
import { TargetsReview, useTargetsReview } from '@/features/goals/components/TargetsReview';
import { useSaveTargets } from '@/features/goals/hooks';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { useProfile, useUpdateProfile } from '@/features/profile/hooks';
import type { Profile } from '@/features/profile/types';
import { useLatestWeight } from '@/features/progress/hooks';
import { SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';

export default function TargetsStep() {
  const profile = useProfile();
  const latest = useLatestWeight();
  if (profile.isError || latest.isError) {
    return <ErrorState title="We couldn't load your details" message="Please try again." onRetry={() => void Promise.all([profile.refetch(), latest.refetch()])} />;
  }
  if (!profile.data || latest.isPending) return <LoadingState />;
  // Keyed so going back, changing details and returning recalculates from scratch.
  const key = `${profile.data.updatedAt}:${latest.data?.updatedAt ?? ''}`;
  return <TargetsForm key={key} profile={profile.data} weightKg={latest.data?.weightKg ?? null} />;
}

function TargetsForm({ profile, weightKg }: { profile: Profile; weightKg: number | null }) {
  const state = useTargetsReview(profile, weightKg, null);
  const saveTargets = useSaveTargets();
  const update = useUpdateProfile();
  const toast = useToast();
  const busy = saveTargets.isPending || update.isPending;

  const approve = async () => {
    const input = state.validate();
    if (!input) {
      toast.show('Check your targets before approving.', { tone: 'error' });
      return;
    }
    try {
      await saveTargets.mutateAsync(input);
      // Completing onboarding switches the navigator to the app.
      await update.mutateAsync({ goalPace: input.goalPace, onboardingCompletedAt: new Date().toISOString() });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save your targets.'), { tone: 'error' });
    }
  };

  const later = async () => {
    try {
      await update.mutateAsync({ onboardingCompletedAt: new Date().toISOString() });
      toast.show('You can set targets anytime in Profile → Targets.');
    } catch (e) {
      toast.show(friendlyError(e, 'Something went wrong.'), { tone: 'error' });
    }
  };

  return (
    <OnboardingFrame
      step={3}
      title="Review your"
      titleAccent="targets."
      subtitle="Edit anything that doesn't feel right. Nothing is saved until you approve."
      testID="onboarding-targets"
      footer={
        <View style={styles.footer}>
          <Button label="Approve targets" fullWidth loading={busy} onPress={() => void approve()} testID="approve-targets" />
          <Button label="Set targets later" variant="ghost" fullWidth disabled={busy} onPress={() => void later()} testID="targets-later" />
        </View>
      }
    >
      <TargetsReview state={state} profile={profile} onAddDetails={() => (router.canGoBack() ? router.back() : router.replace('/onboarding/personalize'))} />
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({ footer: { gap: SPACING.xs } });
