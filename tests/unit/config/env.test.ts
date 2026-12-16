import { isPrivilegedKey, resolveConfig } from '@/services/config/env';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (payload: object) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.signature`;
const ANON = jwt({ role: 'anon', iss: 'supabase' });
const SERVICE = jwt({ role: 'service_role', iss: 'supabase' });

describe('isPrivilegedKey', () => {
  it('detects service-role JWTs and secret keys', () => {
    expect(isPrivilegedKey(SERVICE)).toBe(true);
    expect(isPrivilegedKey('sb_secret_abc123')).toBe(true);
    expect(isPrivilegedKey(ANON)).toBe(false);
    expect(isPrivilegedKey('sb_publishable_abc123')).toBe(false);
    expect(isPrivilegedKey('not-a-jwt')).toBe(false);
  });
});

describe('resolveConfig', () => {
  it('uses Supabase when fully configured', () => {
    const c = resolveConfig({ appEnv: 'production', supabaseUrl: 'https://abc.supabase.co/', supabaseAnonKey: ANON });
    expect(c.error).toBeNull();
    expect(c.backend).toEqual({ kind: 'supabase', url: 'https://abc.supabase.co', anonKey: ANON });
  });

  it('refuses privileged keys', () => {
    const c = resolveConfig({ appEnv: 'development', supabaseUrl: 'https://abc.supabase.co', supabaseAnonKey: SERVICE });
    expect(c.error).toMatch(/privileged/);
    expect(c.backend.kind).toBe('local');
  });

  it('requires HTTPS except for local development hosts', () => {
    expect(resolveConfig({ appEnv: 'production', supabaseUrl: 'http://abc.supabase.co', supabaseAnonKey: ANON }).error).toMatch(/HTTPS/);
    expect(resolveConfig({ appEnv: 'development', supabaseUrl: 'http://example.com', supabaseAnonKey: ANON }).error).toMatch(/HTTPS/);
    expect(resolveConfig({ appEnv: 'development', supabaseUrl: 'http://127.0.0.1:54321', supabaseAnonKey: ANON }).error).toBeNull();
    expect(resolveConfig({ appEnv: 'production', supabaseUrl: 'http://127.0.0.1:54321', supabaseAnonKey: ANON }).error).toMatch(/HTTPS/);
  });

  it('rejects malformed URLs', () => {
    expect(resolveConfig({ appEnv: 'development', supabaseUrl: 'not a url', supabaseAnonKey: ANON }).error).toMatch(/valid URL/);
  });

  it('falls back to local mode in development when unconfigured, but errors in production', () => {
    expect(resolveConfig({ appEnv: 'development' })).toEqual({
      appEnv: 'development',
      backend: { kind: 'local', reason: 'not-configured' },
      error: null,
    });
    expect(resolveConfig({ appEnv: 'production' }).error).toMatch(/missing/);
  });

  it('never allows local mode in production', () => {
    expect(resolveConfig({ appEnv: 'production', enableLocalMode: 'true' }).error).toMatch(/production/);
    expect(resolveConfig({ appEnv: 'preview', enableLocalMode: 'true' }).error).toBeNull();
  });

  it('rejects unknown app environments', () => {
    expect(resolveConfig({ appEnv: 'staging' as never }).error).toMatch(/Invalid/);
  });
});
