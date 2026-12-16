import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useStore } from 'zustand';

import { useToast } from '@/components/ui/Toast';
import { createActiveWorkoutStore, type ActiveWorkoutActions, type ActiveWorkoutState, type ActiveWorkoutStore } from '@/features/workouts/active/store';
import { useData } from '@/services/data/DataProvider';
import { haptics } from '@/services/haptics';
import { cancelScheduled, scheduleRestEnd } from '@/services/notifications';

const ActiveWorkoutContext = createContext<ActiveWorkoutStore | null>(null);

/** Owns the workout in progress for the signed-in person. Mounted once inside the app. */
export function ActiveWorkoutProvider({ children }: { children: ReactNode }) {
  const { repos, changed } = useData();
  const toast = useToast();
  const [store] = useState(() =>
    createActiveWorkoutStore({
      repo: repos.workouts,
      // Respects the "Rest timer alerts" setting at the moment the rest starts.
      scheduleRestEnd: async (endsAt, nextLabel) => {
        const profile = await repos.profile.get().catch(() => null);
        if (profile && !profile.notifications.restTimer) return null;
        return scheduleRestEnd(endsAt, nextLabel);
      },
      cancelScheduled,
      onPersistError: () => toast.show("We couldn't save your latest change. Keep the app open and try again.", { tone: 'error' }),
    }),
  );

  useEffect(() => {
    void store.getState().hydrate();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void store.getState().flush();
      // Catch up on a rest that ended while the app was in the background.
      else store.getState().tickRest();
    });
    return () => {
      sub.remove();
      void store.getState().flush();
    };
  }, [store]);

  // Fires exactly when the rest ends (no polling), even when the workout screen is closed.
  const rest = useStore(store, (s) => s.rest.timer);
  useEffect(() => {
    if (rest.status !== 'running') return;
    const delay = Math.max(0, rest.endsAt - Date.now());
    const id = setTimeout(() => {
      if (store.getState().tickRest() && AppState.currentState === 'active') haptics.success();
    }, delay + 20);
    return () => clearTimeout(id);
  }, [rest, store]);

  // Finishing a workout writes to history; refresh anything that shows it.
  useEffect(
    () =>
      store.subscribe((state, prev) => {
        if (prev.session && !state.session) changed(['workout_sessions']);
      }),
    [store, changed],
  );

  return <ActiveWorkoutContext value={store}>{children}</ActiveWorkoutContext>;
}

function useStoreApi(): ActiveWorkoutStore {
  const store = use(ActiveWorkoutContext);
  if (!store) throw new Error('useActiveWorkout must be used inside ActiveWorkoutProvider');
  return store;
}

/** Subscribes to part of the active workout state. Return primitives or stable references. */
export function useActiveWorkout<T>(selector: (state: ActiveWorkoutState & ActiveWorkoutActions) => T): T {
  return useStore(useStoreApi(), selector);
}

const ACTION_KEYS = [
  'hydrate',
  'start',
  'apply',
  'undoLast',
  'setFocus',
  'startRest',
  'pauseRest',
  'resumeRest',
  'skipRest',
  'adjustRest',
  'tickRest',
  'finish',
  'discard',
  'flush',
] as const satisfies readonly (keyof ActiveWorkoutActions)[];

/** Actions without subscribing to changes. The object is stable for the life of the store. */
export function useActiveWorkoutActions(): ActiveWorkoutActions {
  const store = useStoreApi();
  return useMemo(() => {
    const state = store.getState();
    return Object.fromEntries(ACTION_KEYS.map((k) => [k, state[k]])) as unknown as ActiveWorkoutActions;
  }, [store]);
}

/** Reads the latest state inside event handlers without re-rendering on every change. */
export function useActiveWorkoutSnapshot(): () => ActiveWorkoutState {
  const store = useStoreApi();
  return store.getState;
}
