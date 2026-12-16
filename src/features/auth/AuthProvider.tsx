import type { Session } from '@supabase/supabase-js';
import { useEffect, type ReactNode } from 'react';
import { create } from 'zustand';

import { getAppConfig } from '@/services/config/env';
import { getDevicePref, setDevicePref } from '@/services/storage/device-prefs';
import { getSupabase } from '@/services/supabase/client';
import { createId, isUuid } from '@/utils/ids';

export interface AuthUser {
  id: string;
  email: string | null;
  emailVerified: boolean;
  /** Sign-in methods linked to the account, e.g. ["email", "google"]. */
  providers: string[];
}

export type AuthState =
  | { status: 'initializing' }
  /** The build is misconfigured (production without a server, privileged key…). */
  | { status: 'unconfigured'; message: string }
  | { status: 'signed-out' }
  | { status: 'signed-in'; mode: 'cloud'; user: AuthUser }
  /** Development builds without a server keep everything on this device. */
  | { status: 'signed-in'; mode: 'local'; user: AuthUser };

interface AuthStore {
  state: AuthState;
  /** Set when the person arrived through a password-recovery link and must choose a new password. */
  passwordRecovery: boolean;
  set(state: AuthState): void;
  setPasswordRecovery(value: boolean): void;
}

export const useAuthStore = create<AuthStore>((set) => ({
  state: { status: 'initializing' },
  passwordRecovery: false,
  set: (state) => set({ state }),
  setPasswordRecovery: (passwordRecovery) => set({ passwordRecovery }),
}));

const LOCAL_SESSION_PREF = 'local-session';
const LOCAL_USER_PREF = 'local-user-id';

function userFromSession(session: Session): AuthUser {
  const providers = session.user.app_metadata?.providers;
  return {
    id: session.user.id,
    email: session.user.email ?? null,
    emailVerified: Boolean(session.user.email_confirmed_at),
    providers: Array.isArray(providers) ? providers.filter((p): p is string => typeof p === 'string') : [],
  };
}

function applySession(session: Session | null): void {
  const { state, set } = useAuthStore.getState();
  if (!session) {
    if (state.status !== 'signed-out') set({ status: 'signed-out' });
    return;
  }
  const user = userFromSession(session);
  // Avoid re-rendering the whole app on routine token refreshes.
  if (
    state.status === 'signed-in' &&
    state.mode === 'cloud' &&
    state.user.id === user.id &&
    state.user.email === user.email &&
    state.user.emailVerified === user.emailVerified &&
    state.user.providers.join() === user.providers.join()
  ) {
    return;
  }
  set({ status: 'signed-in', mode: 'cloud', user });
}

function localUser(): AuthUser {
  let id = getDevicePref(LOCAL_USER_PREF);
  if (!id || !isUuid(id)) {
    id = createId();
    setDevicePref(LOCAL_USER_PREF, id);
  }
  return { id, email: null, emailVerified: false, providers: [] };
}

/** Local mode (development builds without a server): start using the app on this device. */
export function continueLocally(): void {
  if (getAppConfig().backend.kind !== 'local') return;
  setDevicePref(LOCAL_SESSION_PREF, '1');
  useAuthStore.getState().set({ status: 'signed-in', mode: 'local', user: localUser() });
}

export function leaveLocalMode(): void {
  setDevicePref(LOCAL_SESSION_PREF, null);
  useAuthStore.getState().set({ status: 'signed-out' });
}

export function isLocalBackend(): boolean {
  return getAppConfig().backend.kind === 'local';
}

/** Restores the session on launch and follows every auth change for the lifetime of the app. */
export function AuthProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const config = getAppConfig();
    const { set, setPasswordRecovery } = useAuthStore.getState();
    if (config.error) {
      set({ status: 'unconfigured', message: config.error });
      return;
    }
    const sb = getSupabase();
    if (!sb) {
      set(getDevicePref(LOCAL_SESSION_PREF) === '1' ? { status: 'signed-in', mode: 'local', user: localUser() } : { status: 'signed-out' });
      return;
    }
    let active = true;
    sb.auth
      .getSession()
      .then(({ data }) => {
        if (active) applySession(data.session);
      })
      .catch(() => {
        if (active) applySession(null);
      });
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      // Keep this callback synchronous: awaiting Supabase calls here can deadlock the auth client.
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      if (event === 'SIGNED_OUT') setPasswordRecovery(false);
      applySession(session);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return children;
}

export function useAuth(): AuthState {
  return useAuthStore((s) => s.state);
}

export function useSignedInUser(): AuthUser {
  const state = useAuth();
  if (state.status !== 'signed-in') throw new Error('useSignedInUser requires a signed-in user.');
  return state.user;
}
