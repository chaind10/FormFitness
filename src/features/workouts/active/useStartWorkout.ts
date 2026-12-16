import { router } from 'expo-router';

import { useDialog } from '@/components/ui/Dialog';
import { useToast } from '@/components/ui/Toast';
import { useLatestWeight } from '@/features/progress/hooks';
import { useActiveWorkout, useActiveWorkoutActions } from '@/features/workouts/active/ActiveWorkoutProvider';
import { createEmptySession, createSessionFromRoutine } from '@/features/workouts/logic/session';
import type { Routine, WorkoutSession } from '@/features/workouts/types';
import { haptics } from '@/services/haptics';
import { dayPartForHour } from '@/utils/dates';
import { createId } from '@/utils/ids';

export function defaultWorkoutName(date: Date): string {
  const part = dayPartForHour(date.getHours());
  return part === 'night' ? 'Late workout' : `${part[0]!.toUpperCase()}${part.slice(1)} workout`;
}

/** Starts workouts, handling the case where one is already in progress. */
export function useStartWorkout() {
  const actions = useActiveWorkoutActions();
  const active = useActiveWorkout((s) => s.session);
  const latest = useLatestWeight();
  const dialog = useDialog();
  const toast = useToast();

  const begin = async (build: () => WorkoutSession) => {
    if (active) {
      const replace = await dialog.confirm({
        title: 'You have a workout in progress',
        message: `Continue "${active.name}", or discard it and start a new one?`,
        confirmLabel: 'Discard and start new',
        cancelLabel: 'Continue current',
        destructive: true,
      });
      if (!replace) {
        router.push('/workout/active');
        return;
      }
      await actions.discard();
    }
    const result = actions.start(build());
    if (!result.ok) {
      toast.show(result.message, { tone: 'error' });
      return;
    }
    haptics.impact();
    router.push('/workout/active');
  };

  const bodyweightKg = latest.data?.weightKg ?? null;
  return {
    active,
    startEmpty: () =>
      begin(() => createEmptySession({ id: createId(), name: defaultWorkoutName(new Date()), nowIso: new Date().toISOString(), bodyweightKg })),
    startRoutine: (routine: Routine) =>
      begin(() => createSessionFromRoutine(routine, { id: createId(), nowIso: new Date().toISOString(), createId, bodyweightKg })),
    resume: () => router.push('/workout/active'),
  };
}
