/**
 * POST /functions/v1/ai-coach — conversational coaching.
 *
 * Until a provider is connected (the ANTHROPIC_API_KEY secret), this answers 503 `ai_not_configured`
 * and the app keeps its on-device answers. The key lives only in Edge Function secrets, never in
 * the app.
 *
 * Every signed-in adult gets per-user limits per minute, hour and day (configurable, see
 * `parseAiCoachLimits`), so one account cannot run up the provider bill.
 */

import { type CoachSummary, sanitizeCoachContext } from '../ai-coach-prompt.ts';
import { cleanText, HttpError, isRecord, jsonResponse, readJsonBody } from '../http.ts';
import { type AuthContext, type BaseDeps, handle, type RateLimitRule } from './common.ts';

export { AI_SAFETY_GUIDANCE } from '../ai-coach-prompt.ts';

export interface AiMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Thrown by providers. `busy` means try again soon (overloaded or provider-side rate limit). */
export class AiProviderError extends Error {
  readonly kind: 'busy' | 'failed';

  constructor(kind: 'busy' | 'failed', message = 'AI provider error') {
    super(message);
    this.name = 'AiProviderError';
    this.kind = kind;
  }
}

export interface AiProvider {
  /** Returns the assistant's reply. Implementations must build their prompt with ai-coach-prompt.ts. */
  complete(input: { messages: AiMessage[]; summary: CoachSummary; userId: string }): Promise<string>;
}

export interface AiCoachLimits {
  perMinute: number;
  perHour: number;
  perDay: number;
}

export interface AiCoachDeps extends BaseDeps {
  provider: AiProvider | null;
  aiLimits?: AiCoachLimits;
  /** The user's date of birth (YYYY-MM-DD) from their profile, or null when unknown. */
  birthDate?: (auth: AuthContext) => Promise<string | null>;
  now?: () => Date;
}

export const AI_LIMITS = { maxMessages: 20, maxMessageChars: 2000, maxBodyBytes: 64 * 1024 } as const;

export const DEFAULT_AI_COACH_LIMITS: AiCoachLimits = { perMinute: 5, perHour: 20, perDay: 50 };

const ADULT_AGE = 18;

function limitFrom(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : fallback;
}

/** Reads AI_COACH_PER_MINUTE, AI_COACH_PER_HOUR and AI_COACH_PER_DAY; bad values use the defaults. */
export function parseAiCoachLimits(env: (name: string) => string | undefined): AiCoachLimits {
  return {
    perMinute: limitFrom(env('AI_COACH_PER_MINUTE'), DEFAULT_AI_COACH_LIMITS.perMinute),
    perHour: limitFrom(env('AI_COACH_PER_HOUR'), DEFAULT_AI_COACH_LIMITS.perHour),
    perDay: limitFrom(env('AI_COACH_PER_DAY'), DEFAULT_AI_COACH_LIMITS.perDay),
  };
}

/** Whole years between a YYYY-MM-DD birth date and `now` (UTC), or null for an invalid date. */
export function ageInYears(birthDate: string, now: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  let age = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < mo || (now.getUTCMonth() + 1 === mo && now.getUTCDate() < d)) age -= 1;
  return age >= 0 && age < 150 ? age : null;
}

export function parseAiRequest(body: unknown): { messages: AiMessage[]; summary: CoachSummary } {
  if (!isRecord(body) || !Array.isArray(body.messages)) throw new HttpError(400, 'invalid_request', 'Invalid request.');
  if (body.messages.length === 0 || body.messages.length > AI_LIMITS.maxMessages) {
    throw new HttpError(400, 'invalid_request', 'Invalid conversation length.');
  }
  const messages = body.messages.map((m): AiMessage => {
    if (!isRecord(m) || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') {
      throw new HttpError(400, 'invalid_request', 'Invalid message.');
    }
    const content = cleanText(m.content);
    if (content.length === 0 || content.length > AI_LIMITS.maxMessageChars) {
      throw new HttpError(400, 'invalid_request', 'Messages must be between 1 and 2,000 characters.');
    }
    return { role: m.role, content };
  });
  if (messages[0]!.role !== 'user') throw new HttpError(400, 'invalid_request', 'The conversation must start with you.');
  if (messages[messages.length - 1]!.role !== 'user') throw new HttpError(400, 'invalid_request', 'The last message must be yours.');
  for (let i = 1; i < messages.length; i++) {
    if (messages[i]!.role === messages[i - 1]!.role) throw new HttpError(400, 'invalid_request', 'Messages must alternate.');
  }
  return { messages, summary: sanitizeCoachContext(body.context) };
}

/** Seconds until a fixed window (aligned to epoch multiples, as consume_rate_limit uses) resets. */
export function secondsUntilReset(now: Date, windowSeconds: number): number {
  const nowSeconds = Math.floor(now.getTime() / 1000);
  return windowSeconds - (nowSeconds % windowSeconds);
}

const LIMIT_MESSAGES = {
  minute: 'You are asking quickly. Please wait a minute and try again.',
  hour: 'You have reached the hourly AI coach limit. Please try again later.',
  day: 'You have reached today’s AI coach limit. It resets at midnight UTC.',
} as const;

async function enforceAiLimits(deps: AiCoachDeps, userId: string, now: Date): Promise<void> {
  const limits = deps.aiLimits ?? DEFAULT_AI_COACH_LIMITS;
  const rules: (RateLimitRule & { period: keyof typeof LIMIT_MESSAGES })[] = [
    { period: 'minute', bucket: 'ai:coach:minute', max: limits.perMinute, windowSeconds: 60 },
    { period: 'hour', bucket: 'ai:coach:hour', max: limits.perHour, windowSeconds: 3600 },
    { period: 'day', bucket: 'ai:coach:day', max: limits.perDay, windowSeconds: 86_400 },
  ];
  // Shortest window first: a burst is stopped before it uses up the hourly or daily allowance.
  for (const rule of rules) {
    if (!(await deps.rateLimit(userId, rule.bucket, rule.max, rule.windowSeconds))) {
      throw new HttpError(429, 'rate_limited', LIMIT_MESSAGES[rule.period], {
        'Retry-After': String(secondsUntilReset(now, rule.windowSeconds)),
      });
    }
  }
}

export function handleAiCoachRequest(req: Request, deps: AiCoachDeps): Promise<Response> {
  return handle(req, deps, 'ai_coach', async (auth, cors) => {
    const request = parseAiRequest(await readJsonBody(req, AI_LIMITS.maxBodyBytes));
    if (!deps.provider) {
      throw new HttpError(503, 'ai_not_configured', 'The AI coach is not available yet.');
    }
    const now = deps.now?.() ?? new Date();
    // Checked on the server too, from the synced profile: the app is not the only gate.
    const birthDate = deps.birthDate ? await deps.birthDate(auth) : null;
    const age = birthDate ? ageInYears(birthDate, now) : null;
    if (age !== null && age < ADULT_AGE) {
      throw new HttpError(403, 'ai_age_restricted', 'The AI coach is for members 18 and over. Your on-device coach is still here.');
    }
    await enforceAiLimits(deps, auth.user.id, now);

    let reply: string;
    try {
      reply = await deps.provider.complete({ ...request, userId: auth.user.id });
    } catch (error) {
      if (error instanceof AiProviderError && error.kind === 'busy') {
        throw new HttpError(503, 'ai_busy', 'The AI coach is busy. Please try again in a moment.', { 'Retry-After': '30' });
      }
      deps.logger?.error('ai_coach_provider_failed', { kind: error instanceof AiProviderError ? error.kind : 'unexpected' });
      throw new HttpError(502, 'ai_unavailable', 'The AI coach could not answer right now. Please try again.');
    }
    return jsonResponse({ reply }, 200, cors);
  });
}
