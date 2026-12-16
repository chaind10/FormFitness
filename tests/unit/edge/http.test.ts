/**
 * @jest-environment node
 */
import {
  bearerToken,
  cleanText,
  corsHeaders,
  decodeJwtPayload,
  errorResponse,
  fetchWithTimeout,
  HttpError,
  lastAuthenticatedAt,
  parseAllowedOrigins,
  readJsonBody,
} from '@shared/http.ts';

const jsonRequest = (body: BodyInit | null, headers: Record<string, string> = {}) =>
  new Request('https://x.test/fn', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });

async function rejects(promise: Promise<unknown>, status: number, code: string) {
  await expect(promise).rejects.toMatchObject({ status, code });
}

describe('readJsonBody', () => {
  it('parses a valid JSON body', async () => {
    await expect(readJsonBody(jsonRequest('{"a":1}'), 100)).resolves.toEqual({ a: 1 });
  });
  it('rejects non-JSON content types', async () => {
    await rejects(readJsonBody(jsonRequest('{}', { 'content-type': 'text/plain' }), 100), 415, 'unsupported_media_type');
  });
  it('rejects a declared length over the limit before reading', async () => {
    await rejects(readJsonBody(jsonRequest('{}', { 'content-length': '5000' }), 100), 413, 'payload_too_large');
  });
  it('rejects a streamed body over the limit even without Content-Length', async () => {
    const stream = new ReadableStream({
      start(controller) {
        for (let i = 0; i < 10; i++) controller.enqueue(new TextEncoder().encode('x'.repeat(50)));
        controller.close();
      },
    });
    const req = new Request('https://x.test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: stream,
      // @ts-expect-error -- Node requires duplex for streamed request bodies
      duplex: 'half',
    });
    await rejects(readJsonBody(req, 100), 413, 'payload_too_large');
  });
  it('rejects malformed JSON and invalid UTF-8', async () => {
    await rejects(readJsonBody(jsonRequest('{oops'), 100), 400, 'invalid_json');
    await rejects(readJsonBody(jsonRequest(new Uint8Array([0x7b, 0xff, 0x7d])), 100), 400, 'invalid_json');
  });
  it('rejects an empty body', async () => {
    await rejects(readJsonBody(jsonRequest(null), 100), 400, 'invalid_body');
  });
});

describe('bearerToken', () => {
  const req = (value?: string) => new Request('https://x.test', value ? { headers: { authorization: value } } : {});
  it('extracts a bearer token', () => {
    expect(bearerToken(req('Bearer abc.def.ghi'))).toBe('abc.def.ghi');
  });
  it('rejects missing, malformed and non-bearer headers', () => {
    expect(bearerToken(req())).toBeNull();
    expect(bearerToken(req('Basic dXNlcjpwYXNz'))).toBeNull();
    expect(bearerToken(req('Bearer '))).toBeNull();
    expect(bearerToken(req('Bearer abc def'))).toBeNull();
  });
});

describe('JWT claims', () => {
  const encode = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  it('decodes a payload with unicode', () => {
    const token = `${encode({ alg: 'HS256' })}.${encode({ sub: 'u1', name: 'Zoë' })}.sig`;
    expect(decodeJwtPayload(token)).toEqual({ sub: 'u1', name: 'Zoë' });
  });
  it('returns null for malformed tokens and non-object payloads', () => {
    expect(decodeJwtPayload('nope')).toBeNull();
    expect(decodeJwtPayload('a.b')).toBeNull();
    expect(decodeJwtPayload(`x.${encode([1, 2])}.y`)).toBeNull();
    expect(decodeJwtPayload('x.!!!.y')).toBeNull();
  });
  it('finds the most recent authentication time', () => {
    expect(lastAuthenticatedAt({ amr: [{ method: 'password', timestamp: 100 }, { method: 'otp', timestamp: 300 }] })).toBe(300);
    expect(lastAuthenticatedAt({ amr: [{ method: 'password' }] })).toBeNull();
    expect(lastAuthenticatedAt({})).toBeNull();
    expect(lastAuthenticatedAt({ amr: 'password' })).toBeNull();
  });
});

describe('CORS', () => {
  const req = (origin?: string) => new Request('https://x.test', origin ? { headers: { origin } } : {});
  it('allows any origin when unconfigured', () => {
    expect(corsHeaders(req('https://evil.test'), '*')['Access-Control-Allow-Origin']).toBe('*');
  });
  it('reflects only configured origins', () => {
    const allowed = parseAllowedOrigins('https://app.form.test, https://form.test');
    expect(corsHeaders(req('https://form.test'), allowed)['Access-Control-Allow-Origin']).toBe('https://form.test');
    expect(corsHeaders(req('https://evil.test'), allowed)['Access-Control-Allow-Origin']).toBeUndefined();
  });
  it('drops malformed origins from configuration', () => {
    expect(parseAllowedOrigins('https://ok.test, javascript:alert(1), https://bad.test/path')).toEqual(['https://ok.test']);
    expect(parseAllowedOrigins('')).toBe('*');
  });
});

describe('errorResponse', () => {
  it('returns the public message for expected errors', async () => {
    const res = errorResponse(new HttpError(429, 'rate_limited', 'Slow down', { 'Retry-After': '60' }));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await res.json()).toEqual({ error: { code: 'rate_limited', message: 'Slow down' } });
  });
  it('never leaks internal error details', async () => {
    const res = errorResponse(new Error('duplicate key value violates constraint "secret_table_pkey"'));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toMatch(/secret_table|duplicate/);
  });
});

describe('cleanText', () => {
  it('removes control, zero-width and line-separator characters', () => {
    expect(cleanText('  pea\u0000nut\u200b  butter\u2028\n ')).toBe('pea nut butter');
  });
});

describe('fetchWithTimeout', () => {
  it('maps a timeout to 504', async () => {
    const hang: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    await expect(fetchWithTimeout(hang, 'https://x.test', { timeoutMs: 5 })).rejects.toMatchObject({ status: 504 });
  });
  it('maps a network failure to 502', async () => {
    const fail: typeof fetch = () => Promise.reject(new TypeError('network down'));
    await expect(fetchWithTimeout(fail, 'https://x.test', { timeoutMs: 1000 })).rejects.toMatchObject({ status: 502 });
  });
});
