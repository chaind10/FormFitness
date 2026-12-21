import { createClaudeProvider } from '../_shared/deno/claude.ts';
import { baseDeps, createRest } from '../_shared/deno/runtime.ts';
import { handleAiCoachRequest, parseAiCoachLimits } from '../_shared/handlers/ai-coach.ts';

// With no ANTHROPIC_API_KEY secret (or AI_COACH_ENABLED=false) the handler answers 503
// `ai_not_configured` and the app keeps its on-device answers.
const rest = createRest();
const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
const enabled = Deno.env.get('AI_COACH_ENABLED') !== 'false';
const deps = {
  ...baseDeps(rest),
  provider: apiKey && enabled ? createClaudeProvider(apiKey, Deno.env.get('AI_COACH_MODEL') || undefined) : null,
  aiLimits: parseAiCoachLimits((name) => Deno.env.get(name)),
  birthDate: ({ jwt, user }: { jwt: string; user: { id: string } }) => rest.getBirthDate(jwt, user.id),
};

Deno.serve((req) => handleAiCoachRequest(req, deps));
