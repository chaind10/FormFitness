/**
 * The AI coach: open questions answered by Claude through the `ai-coach` Edge Function, which holds
 * the API key and applies per-user limits. Only a small summary of the person's logs is sent: no
 * name, email, notes or food names, and nothing they chose to hide (weight or calories).
 *
 * Crisis and health-safety questions never go to the AI; the on-device answers handle those, and
 * the AI is off for members under 18.
 */
import type { CoachContext } from '@/features/ai-coach/logic/answers';
import { sessionDayKey } from '@/features/progress/logic/progress';
import { getSupabase } from '@/services/supabase/client';
import { getDevicePref, setDevicePref } from '@/services/storage/device-prefs';
import { addDays, compareDayKeys, diffInDays } from '@/utils/dates';
import { stripUnsafeText } from '@/utils/text';

/** Server limits, mirrored so the app never sends a request the server would reject. */
export const AI_MAX_MESSAGE_CHARS = 2000;
const MAX_HISTORY_EXCHANGES = 3;
const MAX_REPLY_CHARS = 8000;

/** What the person decided about sending questions to the AI on this device. */
export type AiConsent = 'granted' | 'declined' | null;
const CONSENT_PREF = 'ai-coach-consent-v1';

export function getAiConsent(): AiConsent {
  const value = getDevicePref(CONSENT_PREF);
  return value === 'granted' || value === 'declined' ? value : null;
}

export function setAiConsent(value: Exclude<AiConsent, null>): void {
  setDevicePref(CONSENT_PREF, value);
}

/** The summary the server accepts (see sanitizeCoachContext in the Edge Functions). */
export interface AiSummary {
  goal?: string;
  unitSystem?: 'metric' | 'imperial';
  workoutsPerWeekTarget?: number;
  workoutsLast7Days?: number;
  workoutsLast28Days?: number;
  recentWorkouts?: { daysAgo: number; name: string; exercises: number; completedSets: number }[];
  nutrition?: { daysLogged: number; avgCaloriesKcal?: number; avgProteinG?: number; avgWaterMl?: number };
  targets?: { caloriesKcal?: number; proteinG?: number; waterMl?: number };
  weightTrendKg?: number;
}

const round = (n: number) => Math.round(n * 10) / 10;

function average(values: readonly number[]): number | undefined {
  return values.length > 0 ? round(values.reduce((a, b) => a + b, 0) / values.length) : undefined;
}

export function buildAiSummary(ctx: CoachContext): AiSummary {
  const completed = ctx.sessions
    .filter((s) => s.status === 'completed')
    .map((s) => ({ s, day: sessionDayKey(s) }))
    .filter(({ day }) => compareDayKeys(day, ctx.today) <= 0)
    .sort((a, b) => b.s.startedAt.localeCompare(a.s.startedAt));
  const since = (days: number) => completed.filter(({ day }) => compareDayKeys(day, addDays(ctx.today, -(days - 1))) >= 0).length;

  const summary: AiSummary = { unitSystem: ctx.unitSystem, workoutsLast7Days: since(7), workoutsLast28Days: since(28) };
  if (ctx.goal) summary.goal = ctx.goal;
  if (ctx.workoutsPerWeek !== null) summary.workoutsPerWeekTarget = ctx.workoutsPerWeek;

  const recent = completed
    .slice(0, 5)
    .map(({ s, day }) => ({
      daysAgo: diffInDays(day, ctx.today),
      name: stripUnsafeText(s.name).slice(0, 60),
      exercises: s.exercises.filter((e) => !e.skipped).length,
      completedSets: s.exercises.reduce((n, e) => n + (e.skipped ? 0 : e.sets.filter((set) => set.completedAt !== null && set.setType !== 'warmup').length), 0),
    }))
    .filter((w) => w.name.length > 0 && w.daysAgo <= 365);
  if (recent.length > 0) summary.recentWorkouts = recent;

  const logged = ctx.recentDays.slice(0, 7).filter((d) => d.entries > 0);
  const nutrition: NonNullable<AiSummary['nutrition']> = { daysLogged: logged.length };
  if (!ctx.hideCalories) {
    const kcal = average(logged.flatMap((d) => (d.caloriesKcal !== null ? [d.caloriesKcal] : [])));
    if (kcal !== undefined) nutrition.avgCaloriesKcal = kcal;
  }
  const protein = average(logged.flatMap((d) => (d.proteinG !== null ? [d.proteinG] : [])));
  if (protein !== undefined) nutrition.avgProteinG = protein;
  const water = average(ctx.recentDays.slice(0, 7).filter((d) => d.waterMl > 0).map((d) => d.waterMl));
  if (water !== undefined) nutrition.avgWaterMl = water;
  summary.nutrition = nutrition;

  const targets: NonNullable<AiSummary['targets']> = {};
  if (!ctx.hideCalories && ctx.targets.trackCalories && ctx.targets.caloriesKcal !== null) targets.caloriesKcal = ctx.targets.caloriesKcal;
  if (ctx.targets.trackMacros && ctx.targets.proteinG !== null) targets.proteinG = ctx.targets.proteinG;
  if (ctx.targets.trackWater && ctx.targets.waterMl !== null) targets.waterMl = ctx.targets.waterMl;
  if (Object.keys(targets).length > 0) summary.targets = targets;

  if (!ctx.hideWeight && ctx.latestTrendKg !== null) summary.weightTrendKg = round(ctx.latestTrendKg);
  return summary;
}

export interface AiExchange {
  question: string;
  reply: string;
}

/** Earlier exchanges plus the new question, alternating and within the server's limits. */
export function buildAiMessages(history: readonly AiExchange[], question: string): { role: 'user' | 'assistant'; content: string }[] {
  const clip = (text: string) => stripUnsafeText(text.replace(/\s+/g, ' ')).slice(0, AI_MAX_MESSAGE_CHARS);
  const messages: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const ex of history.slice(-MAX_HISTORY_EXCHANGES)) {
    const q = clip(ex.question);
    const a = clip(ex.reply);
    if (q && a) messages.push({ role: 'user', content: q }, { role: 'assistant', content: a });
  }
  messages.push({ role: 'user', content: clip(question) });
  return messages;
}

export type AiResult =
  | { status: 'ok'; reply: string }
  | { status: 'local' | 'offline' | 'not_configured' | 'busy' | 'age_restricted' | 'unavailable' }
  | { status: 'rate_limited'; retryAfterSeconds: number | null };

/** Whether this build can reach the AI at all (signed in to the server, not device-only mode). */
export function aiConfigured(): boolean {
  return getSupabase() !== null;
}

async function errorCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.clone().json()) as { error?: { code?: unknown } };
    return typeof body.error?.code === 'string' ? body.error.code : null;
  } catch {
    return null;
  }
}

export async function askAiCoach(input: { history: readonly AiExchange[]; question: string; summary: AiSummary }): Promise<AiResult> {
  const sb = getSupabase();
  if (!sb) return { status: 'local' };
  const question = input.question.trim();
  if (!question) return { status: 'unavailable' };
  let result: Awaited<ReturnType<typeof sb.functions.invoke>>;
  try {
    result = await sb.functions.invoke('ai-coach', { body: { messages: buildAiMessages(input.history, question), context: input.summary } });
  } catch {
    return { status: 'unavailable' };
  }
  const { data, error } = result;
  if (!error) {
    const reply = (data as { reply?: unknown } | null)?.reply;
    if (typeof reply !== 'string') return { status: 'unavailable' };
    // Keep line breaks; strip anything that could reorder or hide text.
    const clean = reply
      .split('\n')
      .map((line) => stripUnsafeText(line))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, MAX_REPLY_CHARS);
    return clean ? { status: 'ok', reply: clean } : { status: 'unavailable' };
  }
  if ((error as { name?: string }).name === 'FunctionsFetchError') return { status: 'offline' };
  const response = (error as { context?: unknown }).context;
  if (!(response instanceof Response)) return { status: 'unavailable' };
  if (response.status === 429) {
    const retry = Number(response.headers.get('Retry-After'));
    return { status: 'rate_limited', retryAfterSeconds: Number.isFinite(retry) && retry > 0 ? retry : null };
  }
  const code = await errorCode(response);
  if (response.status === 503 && code === 'ai_not_configured') return { status: 'not_configured' };
  if (response.status === 503) return { status: 'busy' };
  if (response.status === 403 && code === 'ai_age_restricted') return { status: 'age_restricted' };
  return { status: 'unavailable' };
}

/** "in a minute", "in 25 minutes", "in 3 hours". */
export function retryPhrase(seconds: number | null): string {
  if (seconds === null) return 'later';
  if (seconds <= 90) return 'in a minute';
  if (seconds < 3600) return `in ${Math.ceil(seconds / 60)} minutes`;
  const hours = Math.ceil(seconds / 3600);
  return hours === 1 ? 'in an hour' : `in ${hours} hours`;
}

/** The note shown above an on-device answer when the AI could not answer. */
export function fallbackNotice(result: Exclude<AiResult, { status: 'ok' }>): string | null {
  switch (result.status) {
    case 'rate_limited':
      return `You’ve reached the AI coach limit for now. Try again ${retryPhrase(result.retryAfterSeconds)}. Here’s what I can tell from your logs.`;
    case 'offline':
      return 'You’re offline, so here’s an answer worked out on your device.';
    case 'busy':
    case 'unavailable':
      return 'The AI coach couldn’t answer just now, so here’s an answer worked out on your device.';
    case 'local':
    case 'not_configured':
    case 'age_restricted':
      return null;
  }
}
