import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ErrorState, LoadingState } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { TargetsReview, useTargetsReview } from '@/features/goals/components/TargetsReview';
import { useActiveTargets, useSaveTargets } from '@/features/goals/hooks';
import type { StoredTargets } from '@/features/goals/types';
import { useProfile, useUpdateProfile } from '@/features/profile/hooks';
import type { Profile } from '@/features/profile/types';
import { useLatestWeight } from '@/features/progress/hooks';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { haptics } from '@/services/haptics';
import { SPACING } from '@/theme/tokens';
import { formatDayInHistory, toDayKey } from '@/utils/dates';
import { friendlyError } from '@/utils/errors';

export default function TargetsScreen() {
  const params = useLocalSearchParams<{ reason?: string }>();
  const goalChanged = params.reason === 'goal';
  const today = toDayKey();
  const profile = useProfile();
  const latest = useLatestWeight();
  const active = useActiveTargets(today);
  if (profile.isError || latest.isError || active.isError) {
    return (
      <ErrorState
        title="We couldn't load your targets"
        message="Please try again."
        onRetry={() => void Promise.all([profile.refetch(), latest.refetch(), active.refetch()])}
      />
    );
  }
  if (!profile.data || latest.isPending || active.isPending) return <LoadingState />;
  const key = `${profile.data.updatedAt}:${latest.data?.updatedAt ?? ''}:${active.data?.updatedAt ?? ''}:${goalChanged}`;
  return (
    <TargetsForm
      key={key}
      profile={profile.data}
      weightKg={latest.data?.weightKg ?? null}
      // After a goal change, start from fresh estimates instead of the old targets.
      active={goalChanged ? null : (active.data ?? null)}
      current={active.data ?? null}
      goalChanged={goalChanged}
    />
  );
}

function TargetsForm({
  profile,
  weightKg,
  active,
  current,
  goalChanged,
}: {
  profile: Profile;
  weightKg: number | null;
  active: StoredTargets | null;
  current: StoredTargets | null;
  goalChanged: boolean;
}) {
  const today = toDayKey();
  const state = useTargetsReview(profile, weightKg, active);
  const saveTargets = useSaveTargets();
  const update = useUpdateProfile();
  const toast = useToast();
  const [initial] = useState(() => ({ draft: JSON.stringify(state.draft), pace: state.pace }));
  const dirty = goalChanged || JSON.stringify(state.draft) !== initial.draft || state.pace !== initial.pace;
  const { allowLeave } = useUnsavedChangesGuard(dirty, goalChanged ? 'Your current targets will stay as they are.' : 'Your changes will be lost.');
  const busy = saveTargets.isPending || update.isPending;

  const approve = async () => {
    const input = state.validate();
    if (!input) {
      haptics.warning();
      toast.show('Check your targets before approving.', { tone: 'error' });
      return;
    }
    try {
      await saveTargets.mutateAsync(input);
      if (input.goalPace !== profile.goalPace) await update.mutateAsync({ goalPace: input.goalPace });
      haptics.success();
      allowLeave();
      if (router.canGoBack()) router.back();
      else router.replace('/profile');
      toast.show('Targets updated. Earlier days keep the targets they had.', { tone: 'success' });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save your targets.'), { tone: 'error' });
    }
  };

  return (
    <Screen
      testID="targets-screen"
      footer={
        <View style={styles.footer}>
          <Button label="Approve targets" fullWidth loading={busy} onPress={() => void approve()} testID="approve-targets" />
          {state.estimate && !goalChanged ? (
            <Button
              label="Start again from my details"
              variant="ghost"
              fullWidth
              disabled={busy}
              onPress={() => {
                haptics.selection();
                state.resetToEstimate();
              }}
              testID="targets-recalculate"
            />
          ) : null}
        </View>
      }
    >
      <ScreenHeader title="Targets" subtitle="Nothing changes until you approve." back />
      {goalChanged ? (
        <InlineAlert
          tone="info"
          title="New goal, new estimates"
          message="These targets are worked out for your new goal. Approve them to start using them, or go back to keep your current targets."
          testID="targets-goal-changed"
        />
      ) : current ? (
        <Text variant="supporting" color="textSecondary">
          Your current targets started {formatDayInHistory(current.effectiveFrom, today)}. New targets apply from today.
        </Text>
      ) : null}
      <TargetsReview state={state} profile={profile} onAddDetails={() => router.push('/profile/details')} />
    </Screen>
  );
}

const styles = StyleSheet.create({ footer: { gap: SPACING.xs } });
