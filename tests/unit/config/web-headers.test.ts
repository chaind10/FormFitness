/**
 * Hosting headers for the web build (scripts/web-headers.js). The browser suite
 * (npm run test:e2e) runs the whole app under this policy; these tests pin the rules.
 */
import {
  contentSecurityPolicy,
  securityHeaders,
  supabaseOrigin,
  toHeadersFile,
} from '../../../scripts/web-headers';

function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy.split(';').map((part) => {
      const [name = '', ...values] = part.trim().split(/\s+/);
      return [name, values] as const;
    }),
  );
}

describe('supabaseOrigin', () => {
  it.each([undefined, null, '', '   '])('is null for a device-only build (%p)', (value) => {
    expect(supabaseOrigin(value)).toBeNull();
  });

  it('keeps only the origin, so a path cannot add directives', () => {
    expect(supabaseOrigin('https://abc.supabase.co/rest/v1;script-src%20*')).toBe(
      'https://abc.supabase.co',
    );
    expect(supabaseOrigin('  https://abc.supabase.co/  ')).toBe('https://abc.supabase.co');
  });

  it('allows plain HTTP only for a local development server', () => {
    expect(supabaseOrigin('http://localhost:54321')).toBe('http://localhost:54321');
    expect(supabaseOrigin('http://127.0.0.1:54321')).toBe('http://127.0.0.1:54321');
    expect(() => supabaseOrigin('http://abc.supabase.co')).toThrow('must use HTTPS');
    expect(() => supabaseOrigin('http://192.168.1.10:54321')).toThrow('must use HTTPS');
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,hi',
    'ftp://abc.supabase.co',
    'ws://localhost:54321',
  ])('refuses %p', (value) => {
    expect(() => supabaseOrigin(value)).toThrow('must use HTTPS');
  });

  it.each(['not a url', 'https://', 'https://evil.example.com; script-src *', '//abc.supabase.co'])(
    'refuses the malformed %p',
    (value) => {
      expect(() => supabaseOrigin(value)).toThrow();
    },
  );

  it('refuses credentials in the URL', () => {
    expect(() => supabaseOrigin('https://user:secret@abc.supabase.co')).toThrow('credentials');
  });
});

describe('contentSecurityPolicy', () => {
  it('forbids inline scripts, eval, plugins, framing and base-tag tricks', () => {
    const csp = directives(contentSecurityPolicy());
    expect(csp.get('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(csp.get('object-src')).toEqual(["'none'"]);
    expect(csp.get('frame-ancestors')).toEqual(["'none'"]);
    expect(csp.get('base-uri')).toEqual(["'self'"]);
    expect(csp.get('form-action')).toEqual(["'self'"]);
    expect(csp.get('default-src')).toEqual(["'self'"]);
    const all = [...csp.values()].flat();
    expect(all).not.toContain("'unsafe-eval'");
    expect(all).not.toContain('*');
    expect(all).not.toContain('https:');
  });

  it('lets a device-only build talk to itself only', () => {
    const csp = directives(contentSecurityPolicy({ supabaseUrl: '' }));
    expect(csp.get('connect-src')).toEqual(["'self'"]);
  });

  it('adds the API origin to connect-src and img-src, and nothing else', () => {
    const csp = directives(contentSecurityPolicy({ supabaseUrl: 'https://abc.supabase.co/' }));
    expect(csp.get('connect-src')).toEqual(["'self'", 'https://abc.supabase.co']);
    expect(csp.get('img-src')).toContain('https://abc.supabase.co');
    expect(csp.get('script-src')).not.toContain('https://abc.supabase.co');
  });

  it('loads images from no outside host: foods are drawn, avatars come from the API', () => {
    const img = directives(contentSecurityPolicy()).get('img-src') ?? [];
    expect(img).toEqual(["'self'", 'data:', 'blob:']);
    const withApi = directives(contentSecurityPolicy({ supabaseUrl: 'https://abc.supabase.co' })).get('img-src') ?? [];
    expect(withApi.filter((v) => v.startsWith('https://'))).toEqual(['https://abc.supabase.co']);
  });

  it('refuses to build a policy for an insecure API', () => {
    expect(() => contentSecurityPolicy({ supabaseUrl: 'http://abc.supabase.co' })).toThrow();
  });
});

describe('securityHeaders', () => {
  it('sets the standard hardening headers', () => {
    const headers = securityHeaders();
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Referrer-Policy']).toBe('no-referrer');
    expect(headers['Permissions-Policy']).toContain('microphone=()');
    expect(headers['Permissions-Policy']).toContain('geolocation=()');
    expect(headers['Cross-Origin-Opener-Policy']).toBe('same-origin-allow-popups');
    expect(headers['Strict-Transport-Security']).toMatch(/^max-age=\d{7,}/);
  });

  it('never puts a line break in a header value', () => {
    for (const value of Object.values(
      securityHeaders({ supabaseUrl: 'https://abc.supabase.co' }),
    )) {
      expect(value).not.toMatch(/[\r\n]/);
    }
  });
});

describe('toHeadersFile', () => {
  it('writes one rule for every path, two-space indented', () => {
    const text = toHeadersFile({ 'X-One': '1', 'X-Two': '2' });
    expect(text).toBe('/*\n  X-One: 1\n  X-Two: 2\n');
  });
});
