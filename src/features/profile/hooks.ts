import { useQuery } from '@tanstack/react-query';

import type { ProfilePatch } from '@/features/profile/repository';
import { useData } from '@/services/data/DataProvider';
import { useRepoMutation } from '@/services/data/mutation';
import type { DayKey } from '@/utils/dates';

export function useProfile() {
  const { repos } = useData();
  return useQuery({ queryKey: ['profiles'], queryFn: () => repos.profile.get() });
}

export function useUpdateProfile() {
  return useRepoMutation((repos, patch: ProfilePatch) => repos.profile.update(patch), ['profiles']);
}

export interface SaveDetailsVars {
  patch: ProfilePatch;
  /** Recorded as the day's weigh-in, keeping other measurements from that day. */
  weight: { day: DayKey; kg: number } | null;
}

/** Saves "about you" details and, when given, today's weight. */
export function useSaveProfileDetails() {
  return useRepoMutation(
    async (repos, { patch, weight }: SaveDetailsVars) => {
      const profile = await repos.profile.update(patch);
      if (weight) await repos.measurements.logWeight(weight.day, weight.kg);
      return profile;
    },
    ['profiles', 'body_measurements'],
  );
}
