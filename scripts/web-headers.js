#!/usr/bin/env node
/**
 * Security headers for hosting the web build.
 *
 *   node scripts/web-headers.js            # writes dist/_headers (Netlify / Cloudflare Pages format)
 *   node scripts/web-headers.js --print    # prints the headers, to copy into any other host's config
 *
 * The Supabase origin comes from EXPO_PUBLIC_SUPABASE_URL, the same value the build embedded.
 * scripts/e2e-web.mjs serves the app with these exact headers, so the policy is tested in a real
 * browser; tests/unit/config/web-headers.test.ts covers the rules.
 */
const { existsSync, writeFileSync } = require('node:fs');
const { dirname, join } = require('node:path');

/** Food photos come only from these hosts (ALLOWED_IMAGE_HOSTS in supabase/functions/_shared/normalize-off.ts). */
const IMAGE_HOSTS = ['https://images.openfoodfacts.org', 'https://static.openfoodfacts.org'];

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/** The API origin to allow, or null in device-only builds. Throws for anything but HTTPS (or a local dev server). */
function supabaseOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL is not a valid URL.');
  }
  const localDev = url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !localDev)
    throw new Error('EXPO_PUBLIC_SUPABASE_URL must use HTTPS.');
  if (url.username || url.password)
    throw new Error('EXPO_PUBLIC_SUPABASE_URL must not contain credentials.');
  return url.origin;
}

function contentSecurityPolicy({ supabaseUrl } = {}) {
  const api = supabaseOrigin(supabaseUrl);
  const withApi = api ? [api] : [];
  const directives = [
    ['default-src', "'self'"],
    // 'wasm-unsafe-eval' lets the on-device database (SQLite compiled to WebAssembly) start.
    // It does not allow eval() or new Function().
    ['script-src', "'self'", "'wasm-unsafe-eval'"],
    // React Native Web writes its styles at run time.
    ['style-src', "'self'", "'unsafe-inline'"],
    ['img-src', "'self'", 'data:', 'blob:', ...IMAGE_HOSTS, ...withApi],
    ['font-src', "'self'", 'data:'],
    ['connect-src', "'self'", ...withApi],
    ['worker-src', "'self'", 'blob:'],
    ['manifest-src', "'self'"],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['frame-ancestors', "'none'"],
  ];
  return directives.map((d) => d.join(' ')).join('; ');
}

function securityHeaders(options = {}) {
  return {
    'Content-Security-Policy': contentSecurityPolicy(options),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
    // Keeps the opener for the sign-in pop-up (Google/Apple on the web) while isolating everything else.
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    // Ignored over plain HTTP, so harmless in local testing.
    'Strict-Transport-Security': 'max-age=31536000',
  };
}

/** Netlify / Cloudflare Pages `_headers` format. */
function toHeadersFile(headers) {
  return ['/*', ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`), ''].join(
    '\n',
  );
}

module.exports = { supabaseOrigin, contentSecurityPolicy, securityHeaders, toHeadersFile };

if (require.main === module) {
  const headers = securityHeaders({ supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL });
  if (process.argv.includes('--print')) {
    for (const [name, value] of Object.entries(headers)) console.log(`${name}: ${value}`);
  } else {
    const dist = join(dirname(module.filename), '..', 'dist');
    if (!existsSync(join(dist, 'index.html'))) {
      console.error('dist/ has no web build. Run `npm run build:web` first.');
      process.exit(1);
    }
    writeFileSync(join(dist, '_headers'), toHeadersFile(headers));
    console.log('Wrote dist/_headers');
  }
}
