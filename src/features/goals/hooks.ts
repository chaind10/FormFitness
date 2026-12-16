import { useQuery } from '@tanstack/react-query';

import type { TargetsInput } from '@/features/goals/schemas';
import { useData } from '@/services/data/DataProvider';
import { useRepoMutation } from '@/services/data/mutation';
import type { DayKey } from '@/utils/dates';

export function useActiveTargets(day: DayKey) {
  const { repos } = useData();
  return useQuery({ queryKey: ['nutrition_targets', 'active', day], queryFn: () => repos.targets.activeOn(day) });
}

export function useTargetsHistory() {
  const { repos } = useData();
  return useQuery({ queryKey: ['nutrition_targets', 'history'], queryFn: () => repos.targets.history() });
}

export function useSaveTargets() {
  return useRepoMutation((repos, input: TargetsInput) => repos.targets.save(input), ['nutrition_targets']);
}
