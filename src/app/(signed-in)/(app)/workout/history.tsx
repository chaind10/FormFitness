import { useState } from 'react';

import { ErrorState, Skeleton } from '@/components/ui/display';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { useProfile } from '@/features/profile/hooks';
import { HistoryList } from '@/features/workouts/components/HistoryList';
import { useSessions } from '@/features/workouts/hooks';

const PAGE = 20;

/** Every finished workout, newest first, a page at a time. */
export default function WorkoutHistoryScreen() {
  const profile = useProfile();
  const [limit, setLimit] = useState(PAGE);
  // One extra row tells us whether there is an older page.
  const sessions = useSessions({ limit: limit + 1 }, { keepPrevious: true });
  const history = sessions.data ?? [];

  return (
    <Screen testID="history-screen">
      <ScreenHeader title="Workout history" subtitle="Every workout you've finished." back />
      {sessions.isError ? (
        <ErrorState message="Your workout history could not be loaded." onRetry={() => void sessions.refetch()} />
      ) : sessions.isPending ? (
        <Skeleton height={220} radius={16} />
      ) : (
        <HistoryList
          sessions={history.slice(0, limit)}
          unitSystem={profile.data?.unitSystem ?? 'metric'}
          weekStartsOn={profile.data?.weekStartsOn ?? 1}
          canLoadMore={history.length > limit}
          loadingMore={sessions.isPlaceholderData}
          onLoadMore={() => setLimit((n) => n + PAGE)}
        />
      )}
    </Screen>
  );
}
