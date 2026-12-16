import { baseDeps, createRest } from '../_shared/deno/runtime.ts';
import { handleAiCoachRequest } from '../_shared/handlers/ai-coach.ts';

// No language-model provider is connected yet; the handler answers 503 `ai_not_configured`.
const rest = createRest();
const deps = { ...baseDeps(rest), provider: null };

Deno.serve((req) => handleAiCoachRequest(req, deps));
