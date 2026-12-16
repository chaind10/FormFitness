/**
 * POST /functions/v1/ai-coach — conversational coaching.
 *
 * No language-model provider is connected yet, so this endpoint validates the request and answers
 * 503 `ai_not_configured`. The app shows rule-based insights (computed on the device) instead.
 * When a provider is added, implement `AiProvider` and keep the key in Edge Function secrets —
 * never in the app.
 */

import { cleanText, HttpError, isRecord, jsonResponse, readJsonBody } from '../http.ts';
import { type BaseDeps, enforceRateLimit, handle } from './common.ts';

export interface AiMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiProvider {
  /** Returns the assistant's reply. Implementations must apply the safety guidance below. */
  complete(input: { messages: AiMessage[]; context: Record<string, unknown> }): Promise<string>;
}

export interface AiCoachDeps extends BaseDeps {
  provider: AiProvider | null;
}

export const AI_LIMITS = { maxMessages: 20, maxMessageChars: 2000, maxBodyBytes: 64 * 1024 } as const;

/** Guidance every provider must include in its system instructions. */
export const AI_SAFETY_GUIDANCE = [
  'You are FORM Coach, a supportive fitness and nutrition guide. You are not a doctor or dietitian.',
  'Never diagnose, treat or give medical advice; suggest a qualified professional for pain, injury, illness, pregnancy or eating concerns.',
  'Never recommend extreme diets, very low calorie intakes, dehydration, or training through pain.',
  'For users under 18, do not discuss weight loss diets or calorie restriction.',
  'Use plain language, be encouraging and never shame the user.',
].join('\n');

export function parseAiRequest(body: unknown): { messages: AiMessage[]; context: Record<string, unknown> } {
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
  if (messages[messages.length - 1]!.role !== 'user') throw new HttpError(400, 'invalid_request', 'The last message must be yours.');
  const context = isRecord(body.context) ? body.context : {};
  return { messages, context };
}

export function handleAiCoachRequest(req: Request, deps: AiCoachDeps): Promise<Response> {
  return handle(req, deps, 'ai_coach', async ({ user }, cors) => {
    const request = parseAiRequest(await readJsonBody(req, AI_LIMITS.maxBodyBytes));
    if (!deps.provider) {
      throw new HttpError(503, 'ai_not_configured', 'The AI coach is not available yet.');
    }
    await enforceRateLimit(deps, user.id, { bucket: 'ai:coach', max: 30, windowSeconds: 3600 });
    const reply = await deps.provider.complete(request);
    // Keep line breaks for readability; strip other control characters.
    // eslint-disable-next-line no-control-regex
    const safeReply = reply.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim().slice(0, 8000);
    return jsonResponse({ reply: safeReply }, 200, cors);
  });
}
