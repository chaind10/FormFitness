import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { OptionCard } from '@/features/onboarding/components/OptionCard';
import { GOAL_ICONS } from '@/features/profile/goal-icons';
import { useProfile, useUpdateProfile } from '@/features/profile/hooks';
import { GOAL_LABELS } from '@/features/profile/labels';
import { PRIMARY_GOALS, type PrimaryGoal } from '@/features/profile/types';
import { SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';

export default function GoalStep() {
  const profile = useProfile();
  const update = useUpdateProfile();
  const toast = useToast();
  const [goal, setGoal] = useState<PrimaryGoal | null>(profile.data?.primaryGoal ?? null);

  const next = async () => {
    if (!goal) return;
    try {
      await update.mutateAsync({ primaryGoal: goal });
      router.push('/onboarding/personalize');
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save your goal.'), { tone: 'error' });
    }
  };

  return (
    <OnboardingFrame
      step={1}
      title="Let's find your starting point."
      subtitle="What matters most to you right now? You can change this anytime."
      testID="onboarding-goal"
      footer={<Button label="Continue" fullWidth disabled={!goal} loading={update.isPending} onPress={() => void next()} testID="onboarding-continue" />}
    >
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
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({ list: { gap: SPACING.sm } });
