import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import { useData, type Repositories } from '@/services/data/DataProvider';
import type { SyncTableName } from '@/services/sync/tables';

/**
 * A mutation against the local repositories. On success the affected tables' queries refresh and
 * an upload is scheduled.
 */
export function useRepoMutation<TVars, TResult>(
  fn: (repos: Repositories, vars: TVars) => Promise<TResult>,
  tables: readonly SyncTableName[],
): UseMutationResult<TResult, Error, TVars> {
  const data = useData();
  return useMutation<TResult, Error, TVars>({
    mutationFn: (vars) => fn(data.repos, vars),
    onSuccess: () => data.changed(tables),
  });
}
