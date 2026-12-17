import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ErrorState, LoadingState } from '@/components/ui/display';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { ProfileDetailsFields, type DetailsSection } from '@/features/profile/components/ProfileDetailsFields';
import { useProfile, useSaveProfileDetails } from '@/features/profile/hooks';
import { draftFromProfile, validateDraft, weightChanged, type DetailsDraft, type DetailsErrors } from '@/features/profile/logic/details-draft';
import type { Profile } from '@/features/profile/types';
import { useLatestWeight } from '@/features/progress/hooks';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { haptics } from '@/services/haptics';
import { SPACING } from '@/theme/tokens';
import { toDayKey } from '@/utils/dates';
import { friendlyError } from '@/utils/errors';

const NAME_MAX = 80;

/** The two parts of the form that Profile opens: "Personal information" and "Dietary preferences & injuries". */
type DetailsPart = 'personal' | 'diet';

const PARTS: Record<DetailsPart, { title: string; subtitle: string; sections: readonly DetailsSection[] }> = {
  personal: { title: 'Personal information', subtitle: 'Everything here is optional.', sections: ['body', 'activity', 'equipment'] },
  diet: { title: 'Dietary preferences & injuries', subtitle: 'Optional. Used to tailor food and exercise suggestions.', sections: ['food', 'health'] },
};

export default function DetailsScreen() {
  const params = useLocalSearchParams<{ section?: string }>();
  // Anything but a known part (a missing or forged param) opens personal information.
  const part: DetailsPart = params.section === 'diet' ? 'diet' : 'personal';
  const profile = useProfile();
  const latest = useLatestWeight();
  if (profile.isError || latest.isError) {
    return <ErrorState title="We couldn't load your details" message="Please try again." onRetry={() => void Promise.all([profile.refetch(), latest.refetch()])} />;
  }
  if (!profile.data || latest.isPending) return <LoadingState />;
  return <DetailsForm key={`${part}-${profile.data.updatedAt}`} part={part} profile={profile.data} latestWeightKg={latest.data?.weightKg ?? null} />;
}

function DetailsForm({ part, profile, latestWeightKg }: { part: DetailsPart; profile: Profile; latestWeightKg: number | null }) {
  const { title, subtitle, sections } = PARTS[part];
  const showName = part === 'personal';
  const save = useSaveProfileDetails();
  const toast = useToast();
  const hideWeight = profile.privacy.hideWeight;
  // With weight hidden the field starts empty, so the number is never shown.
  const [initial] = useState(() => ({ name: profile.displayName ?? '', draft: draftFromProfile(profile, hideWeight ? null : latestWeightKg) }));
  const [name, setName] = useState(initial.name);
  const [draft, setDraft] = useState<DetailsDraft>(initial.draft);
  const [errors, setErrors] = useState<DetailsErrors>({});
  const dirty = name.trim() !== initial.name.trim() || JSON.stringify(draft) !== JSON.stringify(initial.draft);
  const { allowLeave } = useUnsavedChangesGuard(dirty);

  const submit = async () => {
    const today = toDayKey();
    const result = validateDraft(draft, today);
    setErrors(result.errors);
    if (!result.value) {
      haptics.warning();
      // A saved detail from the other part of the form can't be highlighted here, so point to it.
      const elsewhere = part === 'diet' && Object.keys(result.errors).some((key) => key !== 'limitations');
      toast.show(
        elsewhere ? 'Some personal information needs a look before this can be saved.' : 'Check the highlighted details, or clear them to skip.',
        elsewhere ? { tone: 'error', actionLabel: 'Open', onAction: () => router.replace('/profile/details') } : { tone: 'error' },
      );
      return;
    }
    const { patch, weightKg } = result.value;
    const displayName = name.trim().slice(0, NAME_MAX);
    const bodyChanged =
      patch.dateOfBirth !== profile.dateOfBirth ||
      patch.sex !== profile.sex ||
      patch.heightCm !== profile.heightCm ||
      patch.activityLevel !== profile.activityLevel ||
      weightChanged(weightKg, latestWeightKg);
    try {
      await save.mutateAsync({
        patch: { ...patch, displayName: displayName === '' ? null : displayName },
        weight: weightKg !== null && weightChanged(weightKg, latestWeightKg) ? { day: today, kg: weightKg } : null,
      });
      haptics.success();
      allowLeave();
      router.back();
      toast.show(
        bodyChanged ? 'Details saved. Your targets may need a refresh.' : 'Details saved.',
        bodyChanged ? { tone: 'success', actionLabel: 'Review', onAction: () => router.push('/profile/targets') } : { tone: 'success' },
      );
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save your details.'), { tone: 'error' });
    }
  };

  return (
    <Screen
      testID="details-screen"
      footer={<Button label="Save" fullWidth loading={save.isPending} disabled={!dirty} onPress={() => void submit()} testID="details-save" />}
    >
      <ScreenHeader title={title} subtitle={subtitle} back />
      {showName ? (
        <View style={styles.name}>
          <TextField
            label="Name"
            optional
            value={name}
            onChangeText={setName}
            maxLength={NAME_MAX}
            autoComplete="name"
            textContentType="name"
            autoCapitalize="words"
            helper="Shown on your profile and in greetings."
            testID="details-name"
          />
        </View>
      ) : null}
      <ProfileDetailsFields
        sections={sections}
        draft={draft}
        onChange={(next) => {
          setDraft(next);
          if (Object.keys(errors).length > 0) setErrors({});
        }}
        errors={errors}
        weightLabel="Today’s weight"
        weightHelper={hideWeight ? 'Hidden by your privacy setting. Enter a new weight to log it, or leave it empty.' : 'Saved as today’s weigh-in.'}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { marginBottom: SPACING.xs },
});
