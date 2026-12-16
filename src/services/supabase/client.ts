import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { getAppConfig } from '@/services/config/env';
import { chunkedSecureStorage } from '@/services/supabase/secure-storage';

let client: SupabaseClient | null = null;
let appStateWired = false;

/**
 * The Supabase client, or null when the app runs without a backend (local development mode).
 * Only the publishable anon key is ever embedded; row-level security protects all data.
 */
export function getSupabase(): SupabaseClient | null {
  const config = getAppConfig();
  if (config.backend.kind !== 'supabase' || config.error) return null;
  if (!client) {
    client = createClient(config.backend.url, config.backend.anonKey, {
      auth: {
        storage: chunkedSecureStorage,
        persistSession: true,
        autoRefreshToken: true,
        // The web build receives OAuth/email redirects in the URL; native apps handle deep links.
        detectSessionInUrl: Platform.OS === 'web',
        flowType: 'pkce',
      },
      global: { headers: { 'x-client-info': `form-app/${Platform.OS}` } },
    });
  }
  if (!appStateWired && Platform.OS !== 'web') {
    appStateWired = true;
    // Refresh tokens only while in the foreground, as recommended for React Native.
    const sb = client;
    AppState.addEventListener('change', (state) => {
      if (state === 'active') sb.auth.startAutoRefresh();
      else sb.auth.stopAutoRefresh();
    });
    if (AppState.currentState === 'active') sb.auth.startAutoRefresh();
  }
  return client;
}

export function requireSupabase(): SupabaseClient {
  const sb = getSupabase();
  if (!sb) throw new Error('FORM is not connected to a server in this build.');
  return sb;
}
