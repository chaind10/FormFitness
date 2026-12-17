import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ErrorState, LoadingState } from '@/components/ui/display';
import { useToast } from '@/components/ui/Toast';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { ProfileDetailsFields } from '@/features/profile/components/ProfileDetailsFields';
import { useProfile, useSaveProfileDetails } from '@/features/profile/hooks';
import { draftFromProfile, validateDraft, weightChanged, type DetailsDraft, type DetailsErrors } from '@/features/profile/logic/details-draft';
import type { Profile } from '@/features/profile/types';
import { useLatestWeight } from '@/features/progress/hooks';
import { SPACING } from '@/theme/tokens';
import { toDayKey } from '@/utils/dates';
import { friendlyError } from '@/utils/errors';

export default function PersonalizeStep() {
  const profile = useProfile();
  const latest = useLatestWeight();
  if (profile.isError || latest.isError) {
    return <ErrorState title="We couldn't load your details" message="Please try again." onRetry={() => void Promise.all([profile.refetch(), latest.refetch()])} />;
  }
  if (!profile.data || latest.isPending) return <LoadingState />;
  return <PersonalizeForm profile={profile.data} latestWeightKg={latest.data?.weightKg ?? null} />;
}

function PersonalizeForm({ profile, latestWeightKg }: { profile: Profile; latestWeightKg: number | null }) {
  const save = useSaveProfileDetails();
  const toast = useToast();
  const [draft, setDraft] = useState<DetailsDraft>(() => draftFromProfile(profile, latestWeightKg));
  const [errors, setErrors] = useState<DetailsErrors>({});

  const onChange = (next: DetailsDraft) => {
    setDraft(next);
    // Clear an error once the field it belongs to changes.
    if (Object.keys(errors).length > 0) {
      setErrors((prev) => ({
        ...(next.birth === draft.birth ? { birth: prev.birth } : {}),
        ...(next.height === draft.height && next.unitSystem === draft.unitSystem ? { height: prev.height } : {}),
        ...(next.weight === draft.weight && next.unitSystem === draft.unitSystem ? { weight: prev.weight } : {}),
        ...(next.limitations === draft.limitations ? { limitations: prev.limitations } : {}),
      }));
    }
  };

  const next = async () => {
    const today = toDayKey();
    const result = validateDraft(draft, today);
    setErrors(result.errors);
    if (!result.value) {
      toast.show('Check the highlighted details, or clear them to skip.', { tone: 'error' });
      return;
    }
    const { patch, weightKg } = result.value;
    try {
      await save.mutateAsync({
        patch,
        weight: weightKg !== null && weightChanged(weightKg, latestWeightKg) ? { day: today, kg: weightKg } : null,
      });
      router.push('/onboarding/targets');
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save your details.'), { tone: 'error' });
    }
  };

  return (
    <OnboardingFrame
      step={2}
      title="Make it"
      titleAccent="yours."
      subtitle="Everything here is optional. The more you share, the better your starting estimates."
      testID="onboarding-personalize"
      footer={
        <View style={styles.footer}>
          <Button label="Continue" fullWidth loading={save.isPending} onPress={() => void next()} testID="onboarding-continue" />
          <Button label="Skip for now" variant="ghost" fullWidth disabled={save.isPending} onPress={() => router.push('/onboarding/targets')} testID="onboarding-skip" />
        </View>
      }
    >
      <ProfileDetailsFields draft={draft} onChange={onChange} errors={errors} />
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({ footer: { gap: SPACING.xs } });
