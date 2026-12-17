import { keepPreviousData, useQuery } from '@tanstack/react-query';

import type { RoutineDraft } from '@/features/workouts/repository';
import type { WorkoutSession } from '@/features/workouts/types';
import { useData } from '@/services/data/DataProvider';
import { useRepoMutation } from '@/services/data/mutation';

export function useRoutines(options: { includeArchived?: boolean } = {}) {
  const { repos } = useData();
  return useQuery({
    queryKey: ['routines', 'list', Boolean(options.includeArchived)],
    queryFn: () => repos.workouts.listRoutines(options),
  });
}

export function useRoutine(id: string | undefined) {
  const { repos } = useData();
  return useQuery({ queryKey: ['routines', 'one', id], queryFn: () => (id ? repos.workouts.getRoutine(id) : null), enabled: Boolean(id) });
}

export function useSaveRoutine() {
  return useRepoMutation((repos, v: { draft: RoutineDraft; id?: string }) => repos.workouts.saveRoutine(v.draft, v.id), ['routines']);
}

export function useDuplicateRoutine() {
  return useRepoMutation((repos, id: string) => repos.workouts.duplicateRoutine(id), ['routines']);
}

export function useArchiveRoutine() {
  return useRepoMutation((repos, v: { id: string; archived: boolean }) => repos.workouts.setRoutineArchived(v.id, v.archived), ['routines']);
}

export function useReorderRoutines() {
  return useRepoMutation((repos, ids: readonly string[]) => repos.workouts.reorderRoutines(ids), ['routines']);
}

/** Schedules a weekly plan's routines (see `applySchedule`). */
export function useApplySchedule() {
  return useRepoMutation((repos, days: readonly RoutineDraft[]) => repos.workouts.applySchedule(days), ['routines']);
}

export function useRemoveRoutine() {
  return useRepoMutation((repos, id: string) => repos.workouts.removeRoutine(id), ['routines']);
}

/** Completed workouts, newest first. `keepPrevious` keeps the last page visible while a longer one loads. */
export function useSessions(range: { from?: string; to?: string; limit?: number } = {}, options: { keepPrevious?: boolean } = {}) {
  const { repos } = useData();
  return useQuery({
    queryKey: ['workout_sessions', 'list', range.from ?? null, range.to ?? null, range.limit ?? null],
    queryFn: () => repos.workouts.listSessions(range),
    placeholderData: options.keepPrevious ? keepPreviousData : undefined,
  });
}

export function useExerciseSessions(exerciseId: string | undefined, limit = 100) {
  const { repos } = useData();
  return useQuery({
    queryKey: ['workout_sessions', 'exercise', exerciseId, limit],
    queryFn: () => (exerciseId ? repos.workouts.sessionsWithExercise(exerciseId, limit) : []),
    enabled: Boolean(exerciseId),
  });
}

export function useSessionsBefore(beforeIso: string | undefined, exerciseIds: readonly string[]) {
  const { repos } = useData();
  const key = [...new Set(exerciseIds)].sort().join(',');
  return useQuery({
    queryKey: ['workout_sessions', 'before', beforeIso, key],
    queryFn: () => (beforeIso ? repos.workouts.sessionsBefore(beforeIso, exerciseIds) : []),
    enabled: Boolean(beforeIso),
  });
}

export function useSession(id: string | undefined) {
  const { repos } = useData();
  return useQuery({ queryKey: ['workout_sessions', 'one', id], queryFn: () => (id ? repos.workouts.getSession(id) : null), enabled: Boolean(id) });
}

export function useSaveCompletedSession() {
  return useRepoMutation((repos, session: WorkoutSession) => repos.workouts.saveCompletedSession(session), ['workout_sessions']);
}

export function useUpdateSessionDetails() {
  return useRepoMutation(
    (repos, v: { id: string; patch: { name?: string; notes?: string | null; rating?: number | null } }) => repos.workouts.updateSessionDetails(v.id, v.patch),
    ['workout_sessions'],
  );
}

export function useRemoveSession() {
  return useRepoMutation((repos, id: string) => repos.workouts.removeSession(id), ['workout_sessions']);
}
