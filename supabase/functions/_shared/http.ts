/**
 * Minimal, dependency-free HTTP helpers shared by every Edge Function.
 * Runs on Deno (Edge Runtime) and Node (unit tests) — only web-standard APIs are used.
 */

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly headers: Record<string, string>;

  constructor(status: number, code: string, message: string, headers: Record<string, string> = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

/**
 * CORS for the web build. Mobile apps do not send an Origin header. Authentication uses bearer
 * tokens (never cookies), so a permissive origin cannot be abused for CSRF; a list can still be
 * configured to limit which sites may call the API from a browser.
 */
export function corsHeaders(req: Request, allowedOrigins: readonly string[] | '*'): Record<string, string> {
  const base: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '600',
  };
  if (allowedOrigins === '*') return { ...base, 'Access-Control-Allow-Origin': '*' };
  const origin = req.headers.get('origin');
  if (origin && allowedOrigins.includes(origin)) {
    return { ...base, 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  }
  return { ...base, Vary: 'Origin' };
}

export function parseAllowedOrigins(value: string | undefined): readonly string[] | '*' {
  if (!value || value.trim() === '' || value.trim() === '*') return '*';
  return value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^https?:\/\/[^\s/]+$/.test(s));
}

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...SECURITY_HEADERS, ...headers } });
}

export function errorResponse(error: unknown, headers: Record<string, string> = {}): Response {
  if (error instanceof HttpError) {
    return jsonResponse({ error: { code: error.code, message: error.message } }, error.status, { ...headers, ...error.headers });
  }
  // Never leak internal details (stack traces, upstream responses, SQL errors) to clients.
  return jsonResponse({ error: { code: 'internal_error', message: 'Something went wrong. Please try again.' } }, 500, headers);
}

/** Reads a JSON request body with a hard size limit, without trusting Content-Length. */
export async function readJsonBody(req: Request, maxBytes: number): Promise<unknown> {
  const type = req.headers.get('content-type') ?? '';
  if (!/^application\/json\b/i.test(type)) {
    throw new HttpError(415, 'unsupported_media_type', 'Send the request body as JSON.');
  }
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new HttpError(413, 'payload_too_large', 'The request is too large.');
  }
  if (!req.body) throw new HttpError(400, 'invalid_body', 'The request body is empty.');

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new HttpError(413, 'payload_too_large', 'The request is too large.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw new HttpError(400, 'invalid_json', 'The request body is not valid JSON.');
  }
}

export function bearerToken(req: Request): string | null {
  const header = req.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/.exec(header.trim());
  return match ? match[1]! : null;
}

/** Decodes (without verifying) a JWT payload. Only use on tokens already verified by Supabase Auth. */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    return typeof payload === 'object' && payload !== null && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** The most recent time (seconds since epoch) the user actively authenticated in this session. */
export function lastAuthenticatedAt(claims: Record<string, unknown>): number | null {
  const amr = claims.amr;
  if (!Array.isArray(amr)) return null;
  let latest: number | null = null;
  for (const entry of amr) {
    if (typeof entry !== 'object' || entry === null) continue;
    const ts = (entry as Record<string, unknown>).timestamp;
    if (typeof ts === 'number' && Number.isFinite(ts) && (latest === null || ts > latest)) latest = ts;
  }
  return latest;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Removes control, zero-width and bidirectional-override characters and collapses whitespace. */
export function cleanText(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface Logger {
  info(event: string, data?: Record<string, unknown>): void;
  error(event: string, data?: Record<string, unknown>): void;
}

/** Structured logs without personal data: callers pass ids and counts, never names or food queries. */
export const consoleLogger: Logger = {
  // eslint-disable-next-line no-console -- Edge Function logs are the server's structured log stream.
  info: (event, data) => console.log(JSON.stringify({ level: 'info', event, ...data })),
  error: (event, data) => console.error(JSON.stringify({ level: 'error', event, ...data })),
};

export const silentLogger: Logger = { info: () => undefined, error: () => undefined };

/** fetch with a timeout. Upstream failures become HttpError 502/504 for the caller. */
export async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  input: string,
  init: RequestInit & { timeoutMs: number },
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs);
  try {
    const { timeoutMs: _timeoutMs, ...rest } = init;
    return await fetchImpl(input, { ...rest, signal: controller.signal });
  } catch {
    if (controller.signal.aborted) throw new HttpError(504, 'upstream_timeout', 'The service took too long to respond.');
    throw new HttpError(502, 'upstream_unavailable', 'The service is unavailable right now.');
  } finally {
    clearTimeout(timer);
  }
}
