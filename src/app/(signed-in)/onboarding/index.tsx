import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { OnboardingFrame } from '@/features/onboarding/components/OnboardingFrame';
import { OptionCard } from '@/features/onboarding/components/OptionCard';
import { GOAL_ICONS } from '@/features/profile/goal-icons';
import { useProfile, useUpdateProfile } from '@/features/profile/hooks';
import { GOAL_LABELS } from '@/features/profile/labels';
import type { PrimaryGoal } from '@/features/profile/types';
import { useSignOutFlow } from '@/features/profile/useSignOut';
import { SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';

/** The goals offered as cards. "Not sure yet" is the link under them. */
const GOAL_CHOICES = ['build_muscle', 'lose_fat', 'maintain', 'improve_fitness'] as const satisfies readonly PrimaryGoal[];

export default function GoalStep() {
  const profile = useProfile();
  const update = useUpdateProfile();
  const toast = useToast();
  const leave = useSignOutFlow();
  const [goal, setGoal] = useState<PrimaryGoal | null>(profile.data?.primaryGoal ?? null);
  const busy = update.isPending || leave.busy;

  const next = async () => {
    if (!goal || busy) return;
    try {
      await update.mutateAsync({ primaryGoal: goal });
      router.push('/onboarding/personalize');
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save your goal.'), { tone: 'error' });
    }
  };

  /** "Not sure yet": skip the rest of setup and look around with balanced defaults. */
  const explore = async () => {
    if (busy) return;
    try {
      // Completing onboarding switches the navigator to the app.
      await update.mutateAsync({ primaryGoal: 'unsure', onboardingCompletedAt: new Date().toISOString() });
      toast.show('Set your goal and targets anytime in Profile.');
    } catch (e) {
      toast.show(friendlyError(e, 'Something went wrong.'), { tone: 'error' });
    }
  };

  const selected = goal !== null && (GOAL_CHOICES as readonly PrimaryGoal[]).includes(goal) ? goal : null;
  return (
    <OnboardingFrame
      step={1}
      title="Let’s find your"
      titleAccent="starting point."
      subtitle="What would you like to work toward? You can change your mind anytime."
      testID="onboarding-goal"
      onBack={() => void leave.signOut()}
      footer={
        <View style={styles.footer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Not sure yet? Explore the app first"
            accessibilityHint="Skips setup. You can set your goal later in Profile."
            aria-disabled={busy}
            disabled={busy}
            onPress={() => void explore()}
            style={({ pressed }) => [styles.explore, pressed && { opacity: 0.6 }]}
            testID="onboarding-explore"
          >
            <Text variant="supporting" color="textSecondary" align="center">
              Not sure yet?{' '}
              <Text variant="supportingStrong" color="text">
                You can explore first.
              </Text>
            </Text>
          </Pressable>
          <Button label="Continue" fullWidth disabled={!selected || leave.busy} loading={update.isPending} onPress={() => void next()} testID="onboarding-continue" />
          <Button
            label="Skip for now"
            variant="ghost"
            fullWidth
            disabled={busy}
            onPress={() => router.push('/onboarding/personalize')}
            testID="onboarding-skip-goal"
          />
        </View>
      }
    >
      <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel="Your main goal">
        {GOAL_CHOICES.map((key) => (
          <OptionCard
            key={key}
            title={GOAL_LABELS[key].title}
            description={GOAL_LABELS[key].description}
            icon={GOAL_ICONS[key].icon}
            tone={GOAL_ICONS[key].tone}
            selected={selected === key}
            onPress={() => setGoal(key)}
            testID={`goal-${key}`}
          />
        ))}
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  list: { gap: SPACING.sm },
  footer: { gap: SPACING.xs },
  explore: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
