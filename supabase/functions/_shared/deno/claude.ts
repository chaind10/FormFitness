/**
 * Deno-only Claude provider for the AI coach. The API key is read from the ANTHROPIC_API_KEY
 * Edge Function secret; it never reaches the app.
 *
 * Optional secrets: AI_COACH_MODEL (defaults to claude-opus-5-5).
 */

import Anthropic from 'npm:@anthropic-ai/sdk@1.23.0';

import { buildSystemPrompt, readModelReply } from '../ai-coach-prompt.ts';
import { AiProviderError, type AiProvider } from '../handlers/ai-coach.ts';

const DEFAULT_MODEL = 'claude-opus-5-5';
/** Caps the cost of one answer; the prompt asks for about 180 words. */
const MAX_TOKENS = 6000;

/** A stable, opaque id for abuse reports: the provider never sees the raw account id. */
async function opaqueUserId(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`form-coach:${userId}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createClaudeProvider(apiKey: string, model = DEFAULT_MODEL): AiProvider {
  const client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 });
  return {
    async complete({ messages, summary, userId }) {
      try {
        const response = await client.beta.messages.create({
          model,
          max_tokens: MAX_TOKENS,
          output_config: { effort: 'low' },
          // If the model is overloaded, the API retries the request on a fallback model.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: buildSystemPrompt(summary),
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
          metadata: { user_id: await opaqueUserId(userId) },
        });
        const reply = readModelReply(response);
        if (reply === null) throw new AiProviderError('failed', 'Empty reply');
        return reply;
      } catch (error) {
        if (error instanceof AiProviderError) throw error;
        if (error instanceof Anthropic.APIError && (error.status === 429 || error.status === 529 || error.status === 503)) {
          throw new AiProviderError('busy');
        }
        if (error instanceof Anthropic.APIError) throw new AiProviderError('failed', `Provider status ${error.status ?? 'none'}`);
        throw new AiProviderError('failed');
      }
    },
  };
}
