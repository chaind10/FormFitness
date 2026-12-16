import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ErrorState, LoadingState } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { useToast } from '@/components/ui/Toast';
import { OptionCard } from '@/features/onboarding/components/OptionCard';
import { GOAL_ICONS } from '@/features/profile/goal-icons';
import { useProfile, useUpdateProfile } from '@/features/profile/hooks';
import { GOAL_LABELS } from '@/features/profile/labels';
import { PRIMARY_GOALS, type PrimaryGoal, type Profile } from '@/features/profile/types';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { haptics } from '@/services/haptics';
import { SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';

export default function GoalScreen() {
  const profile = useProfile();
  if (profile.isError) return <ErrorState onRetry={() => void profile.refetch()} />;
  if (!profile.data) return <LoadingState />;
  return <GoalForm key={profile.data.updatedAt} profile={profile.data} />;
}

function GoalForm({ profile }: { profile: Profile }) {
  const update = useUpdateProfile();
  const toast = useToast();
  const [goal, setGoal] = useState<PrimaryGoal | null>(profile.primaryGoal);
  const dirty = goal !== profile.primaryGoal;
  const { allowLeave } = useUnsavedChangesGuard(dirty);

  const save = async () => {
    if (!goal || !dirty) return;
    try {
      await update.mutateAsync({ primaryGoal: goal });
      haptics.success();
      allowLeave();
      // New goal, new estimates: the person reviews and approves them before anything changes.
      router.replace({ pathname: '/profile/targets', params: { reason: 'goal' } });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save your goal.'), { tone: 'error' });
    }
  };

  return (
    <Screen
      testID="goal-screen"
      footer={<Button label="Save and review targets" fullWidth disabled={!dirty || !goal} loading={update.isPending} onPress={() => void save()} testID="goal-save" />}
    >
      <ScreenHeader title="Your goal" subtitle="What matters most to you right now?" back />
      <InlineAlert tone="info" message="Changing your goal doesn’t change your targets until you review and approve new ones." />
      <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel="Your main goal">
        {PRIMARY_GOALS.map((key) => (
          <OptionCard
            key={key}
            title={GOAL_LABELS[key].title}
            description={GOAL_LABELS[key].description}
            icon={GOAL_ICONS[key].icon}
            tone={GOAL_ICONS[key].tone}
            selected={goal === key}
            onPress={() => setGoal(key)}
            testID={`goal-${key}`}
          />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ list: { gap: SPACING.sm } });
