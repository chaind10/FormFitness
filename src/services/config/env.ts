/**
 * Runtime configuration, validated at startup.
 *
 * Expo inlines `process.env.EXPO_PUBLIC_*` at build time, so every variable must be referenced
 * statically (no dynamic property access).
 */
import { z } from 'zod';

export type AppEnv = 'development' | 'preview' | 'production' | 'test';

export type BackendConfig =
  | { kind: 'supabase'; url: string; anonKey: string }
  | { kind: 'local'; reason: 'explicit' | 'not-configured' };

export interface AppConfig {
  appEnv: AppEnv;
  backend: BackendConfig;
  /** Set when configuration is unusable; the app shows a blocking configuration screen. */
  error: string | null;
}

const RawEnvSchema = z.object({
  appEnv: z.enum(['development', 'preview', 'production', 'test']).default('development'),
  supabaseUrl: z.string().trim().optional(),
  supabaseAnonKey: z.string().trim().optional(),
  enableLocalMode: z.enum(['true', 'false']).optional(),
});

export type RawEnv = z.input<typeof RawEnvSchema>;

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Minimal, dependency-free base64url decoder (ASCII payloads such as JWT claims). */
export function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  let bits = 0;
  let buffer = 0;
  let out = '';
  for (const char of normalized) {
    const value = BASE64_ALPHABET.indexOf(char);
    if (value === -1) throw new Error('Invalid base64 input');
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

function decodeJwtRole(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const json = decodeBase64Url(parts[1]!);
    const payload = JSON.parse(json) as { role?: unknown };
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

/**
 * Rejects privileged keys. A service-role or secret key in the client bundle would bypass every
 * row-level security policy, so the app refuses to start with one.
 */
export function isPrivilegedKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const role = decodeJwtRole(key);
  return role !== null && role !== 'anon';
}

function isLocalHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '10.0.2.2' ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)
  );
}

export function resolveConfig(raw: RawEnv): AppConfig {
  const parsed = RawEnvSchema.safeParse(raw);
  if (!parsed.success) {
    return { appEnv: 'development', backend: { kind: 'local', reason: 'not-configured' }, error: 'Invalid app configuration.' };
  }
  const { appEnv, supabaseUrl, supabaseAnonKey, enableLocalMode } = parsed.data;
  const isProd = appEnv === 'production';

  if (enableLocalMode === 'true') {
    if (isProd) {
      return { appEnv, backend: { kind: 'local', reason: 'explicit' }, error: 'Local mode cannot be enabled in production builds.' };
    }
    return { appEnv, backend: { kind: 'local', reason: 'explicit' }, error: null };
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    return {
      appEnv,
      backend: { kind: 'local', reason: 'not-configured' },
      error: isProd ? 'FORM is missing its server configuration.' : null,
    };
  }

  let url: URL;
  try {
    url = new URL(supabaseUrl);
  } catch {
    return { appEnv, backend: { kind: 'local', reason: 'not-configured' }, error: 'EXPO_PUBLIC_SUPABASE_URL is not a valid URL.' };
  }
  const insecure = url.protocol !== 'https:';
  if (insecure && (isProd || !isLocalHost(url.hostname))) {
    return { appEnv, backend: { kind: 'local', reason: 'not-configured' }, error: 'The Supabase URL must use HTTPS.' };
  }
  if (isPrivilegedKey(supabaseAnonKey)) {
    return {
      appEnv,
      backend: { kind: 'local', reason: 'not-configured' },
      error: 'A privileged Supabase key was found in the app configuration. Use the publishable (anon) key only.',
    };
  }
  return { appEnv, backend: { kind: 'supabase', url: url.origin, anonKey: supabaseAnonKey }, error: null };
}

let cached: AppConfig | null = null;

export function getAppConfig(): AppConfig {
  if (!cached) {
    cached = resolveConfig({
      appEnv: (process.env.EXPO_PUBLIC_APP_ENV as RawEnv['appEnv']) ?? undefined,
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
      supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      enableLocalMode: process.env.EXPO_PUBLIC_ENABLE_LOCAL_MODE as RawEnv['enableLocalMode'],
    });
  }
  return cached;
}
