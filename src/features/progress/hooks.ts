import { useQuery } from '@tanstack/react-query';

import type { MeasurementInput } from '@/features/progress/schemas';
import { useData } from '@/services/data/DataProvider';
import { useRepoMutation } from '@/services/data/mutation';
import type { DayKey } from '@/utils/dates';

export function useMeasurements(range: { from?: DayKey; to?: DayKey } = {}) {
  const { repos } = useData();
  return useQuery({ queryKey: ['body_measurements', range.from ?? null, range.to ?? null], queryFn: () => repos.measurements.list(range) });
}

export function useLatestWeight() {
  const { repos } = useData();
  return useQuery({ queryKey: ['body_measurements', 'latest'], queryFn: () => repos.measurements.latestWeight() });
}

export function useSaveMeasurement() {
  return useRepoMutation((repos, input: MeasurementInput) => repos.measurements.save(input), ['body_measurements']);
}

export function useRemoveMeasurement() {
  return useRepoMutation((repos, id: string) => repos.measurements.remove(id), ['body_measurements']);
}

export function useLogWeight() {
  return useRepoMutation((repos, { day, kg }: { day: DayKey; kg: number }) => repos.measurements.logWeight(day, kg), ['body_measurements']);
}
