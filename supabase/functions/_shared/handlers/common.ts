/** Request plumbing shared by every handler: CORS, method, authentication, rate limits, errors. */

import { bearerToken, corsHeaders, decodeJwtPayload, errorResponse, HttpError, type Logger, silentLogger } from '../http.ts';
import type { AuthUser } from '../supabase-rest.ts';

export interface BaseDeps {
  getUser(jwt: string): Promise<AuthUser | null>;
  rateLimit(userId: string, bucket: string, max: number, windowSeconds: number): Promise<boolean>;
  allowedOrigins: readonly string[] | '*';
  logger?: Logger;
}

export interface AuthContext {
  user: AuthUser;
  jwt: string;
  claims: Record<string, unknown>;
}

export interface RateLimitRule {
  bucket: string;
  max: number;
  windowSeconds: number;
}

/**
 * Wraps a handler with CORS, POST-only routing, authentication and uniform error handling.
 * `handler` only runs for an authenticated POST request.
 */
export async function handle(
  req: Request,
  deps: BaseDeps,
  name: string,
  handler: (auth: AuthContext, cors: Record<string, string>) => Promise<Response>,
): Promise<Response> {
  const cors = corsHeaders(req, deps.allowedOrigins);
  const logger = deps.logger ?? silentLogger;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Use POST.', { Allow: 'POST, OPTIONS' });
    const jwt = bearerToken(req);
    if (!jwt) throw new HttpError(401, 'unauthenticated', 'Sign in to continue.');
    const user = await deps.getUser(jwt);
    if (!user) throw new HttpError(401, 'unauthenticated', 'Your session has expired. Sign in again.');
    const claims = decodeJwtPayload(jwt) ?? {};
    // Anonymous Supabase users (if ever enabled) are not allowed to use server features.
    if (claims.is_anonymous === true) throw new HttpError(403, 'forbidden', 'Create an account to use this feature.');
    return await handler({ user, jwt, claims }, cors);
  } catch (error) {
    if (!(error instanceof HttpError) || error.status >= 500) {
      logger.error(`${name}_failed`, { status: error instanceof HttpError ? error.status : 500 });
    }
    return errorResponse(error, cors);
  }
}

export async function enforceRateLimit(deps: BaseDeps, userId: string, rule: RateLimitRule): Promise<void> {
  const allowed = await deps.rateLimit(userId, rule.bucket, rule.max, rule.windowSeconds);
  if (!allowed) {
    throw new HttpError(429, 'rate_limited', 'Too many requests. Please wait a moment and try again.', {
      'Retry-After': String(rule.windowSeconds),
    });
  }
}
