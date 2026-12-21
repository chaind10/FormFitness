import {
  AI_MAX_MESSAGE_CHARS,
  askAiCoach,
  buildAiMessages,
  buildAiSummary,
  fallbackNotice,
  getAiConsent,
  retryPhrase,
  setAiConsent,
} from '@/features/ai-coach/ai-service';
import type { CoachContext } from '@/features/ai-coach/logic/answers';
import { addDays, assertDayKey } from '@/utils/dates';

import { doneSet, session, sessionExercise } from '../../helpers/factories';

const mockInvoke = jest.fn();
let mockConfigured = true;
const mockPrefs = new Map<string, string>();

jest.mock('@/services/supabase/client', () => ({
  getSupabase: () => (mockConfigured ? { functions: { invoke: (name: string, options: unknown) => mockInvoke(name, options) } } : null),
}));
jest.mock('@/services/storage/device-prefs', () => ({
  getDevicePref: (k: string) => mockPrefs.get(k) ?? null,
  setDevicePref: (k: string, v: string | null) => (v === null ? mockPrefs.delete(k) : mockPrefs.set(k, v)),
}));

const today = assertDayKey('2026-12-16');

function ctx(patch: Partial<CoachContext> = {}): CoachContext {
  return {
    today,
    firstName: 'Alex Morgan',
    isMinor: false,
    goal: 'build_muscle',
    hideWeight: false,
    hideCalories: false,
    unitSystem: 'metric',
    workoutsPerWeek: 4,
    sessions: [],
    recentDays: Array.from({ length: 7 }, (_, i) => ({ dayKey: addDays(today, -(i + 1)), entries: i < 5 ? 3 : 0, caloriesKcal: i < 5 ? 2500 : null, proteinG: i < 5 ? 140 : null, waterMl: 2000 })),
    targets: { caloriesKcal: 2700, proteinG: 150, waterMl: 2500, trackCalories: true, trackMacros: true, trackWater: true },
    latestTrendKg: 80.04,
    ...patch,
  };
}

const httpError = (status: number, body: unknown, headers: Record<string, string> = {}) => ({
  data: null,
  error: { name: 'FunctionsHttpError', message: 'x', context: new Response(JSON.stringify(body), { status, headers }) },
});

beforeEach(() => {
  mockInvoke.mockReset();
  mockConfigured = true;
  mockPrefs.clear();
});

describe('buildAiSummary', () => {
  it('summarizes goal, workouts, nutrition, targets and weight trend, without the name', () => {
    const s = session([sessionExercise('barbell-bench-press', [doneSet(60, 8), doneSet(60, 8)])], {
      name: 'Push day',
      startedAt: `${addDays(today, -1)}T12:00:00.000Z`,
      endedAt: `${addDays(today, -1)}T13:00:00.000Z`,
    });
    const summary = buildAiSummary(ctx({ sessions: [s] }));
    expect(summary).toMatchObject({
      goal: 'build_muscle',
      unitSystem: 'metric',
      workoutsPerWeekTarget: 4,
      workoutsLast7Days: 1,
      workoutsLast28Days: 1,
      recentWorkouts: [{ daysAgo: 1, name: 'Push day', exercises: 1, completedSets: 2 }],
      nutrition: { daysLogged: 5, avgCaloriesKcal: 2500, avgProteinG: 140, avgWaterMl: 2000 },
      targets: { caloriesKcal: 2700, proteinG: 150, waterMl: 2500 },
      weightTrendKg: 80,
    });
    expect(JSON.stringify(summary)).not.toContain('Alex');
  });

  it('leaves out weight and calories when the person hides them', () => {
    const summary = buildAiSummary(ctx({ hideWeight: true, hideCalories: true }));
    expect(summary.weightTrendKg).toBeUndefined();
    expect(summary.nutrition?.avgCaloriesKcal).toBeUndefined();
    expect(summary.targets?.caloriesKcal).toBeUndefined();
    expect(summary.nutrition?.avgProteinG).toBe(140);
  });

  it('handles an empty history', () => {
    const summary = buildAiSummary(ctx({ goal: null, workoutsPerWeek: null, recentDays: [], latestTrendKg: null }));
    expect(summary).toEqual({
      unitSystem: 'metric',
      workoutsLast7Days: 0,
      workoutsLast28Days: 0,
      nutrition: { daysLogged: 0 },
      targets: { caloriesKcal: 2700, proteinG: 150, waterMl: 2500 },
    });
  });

  it('ignores unfinished and future workouts', () => {
    const ex = () => [sessionExercise('barbell-bench-press', [doneSet(60, 8)])];
    const summary = buildAiSummary(
      ctx({
        sessions: [
          session(ex(), { status: 'active', startedAt: `${today}T10:00:00.000Z`, endedAt: null }),
          session(ex(), { startedAt: `${addDays(today, 2)}T10:00:00.000Z`, endedAt: `${addDays(today, 2)}T11:00:00.000Z` }),
        ],
      }),
    );
    expect(summary.workoutsLast7Days).toBe(0);
    expect(summary.recentWorkouts).toBeUndefined();
  });
});

describe('buildAiMessages', () => {
  it('alternates the last three exchanges and ends with the question', () => {
    const history = Array.from({ length: 5 }, (_, i) => ({ question: `q${i}`, reply: `a${i}` }));
    const messages = buildAiMessages(history, 'new?');
    expect(messages).toHaveLength(7);
    expect(messages[0]).toEqual({ role: 'user', content: 'q2' });
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'new?' });
    messages.forEach((m, i) => expect(m.role).toBe(i % 2 === 0 ? 'user' : 'assistant'));
  });

  it('flattens line breaks, strips hidden characters and clips long replies', () => {
    const [, reply] = buildAiMessages([{ question: 'q', reply: `line one\n- two\u202e${'x'.repeat(3000)}` }], 'next');
    expect(reply?.content.startsWith('line one - two')).toBe(true);
    expect(reply?.content).toHaveLength(AI_MAX_MESSAGE_CHARS);
  });
});

describe('askAiCoach', () => {
  const input = { history: [], question: 'How do I build a habit?', summary: {} };

  it('returns the reply, keeping line breaks and removing hidden characters', async () => {
    mockInvoke.mockResolvedValue({ data: { reply: 'Start small.\n\n\n- Two\u202e days' }, error: null });
    await expect(askAiCoach(input)).resolves.toEqual({ status: 'ok', reply: 'Start small.\n\n- Two days' });
    expect(mockInvoke).toHaveBeenCalledWith('ai-coach', { body: { messages: [{ role: 'user', content: input.question }], context: {} } });
  });

  it('works without the server in device-only mode', async () => {
    mockConfigured = false;
    await expect(askAiCoach(input)).resolves.toEqual({ status: 'local' });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it.each([
    [httpError(429, { error: { code: 'rate_limited' } }, { 'Retry-After': '120' }), { status: 'rate_limited', retryAfterSeconds: 120 }],
    [httpError(429, {}), { status: 'rate_limited', retryAfterSeconds: null }],
    [httpError(503, { error: { code: 'ai_not_configured' } }), { status: 'not_configured' }],
    [httpError(503, { error: { code: 'ai_busy' } }), { status: 'busy' }],
    [httpError(403, { error: { code: 'ai_age_restricted' } }), { status: 'age_restricted' }],
    [httpError(502, { error: { code: 'ai_unavailable' } }), { status: 'unavailable' }],
    [{ data: null, error: { name: 'FunctionsFetchError', message: 'x' } }, { status: 'offline' }],
    [{ data: { reply: 42 }, error: null }, { status: 'unavailable' }],
    [{ data: { reply: ' \u200b ' }, error: null }, { status: 'unavailable' }],
    [{ data: null, error: null }, { status: 'unavailable' }],
  ])('maps responses (%#)', async (response, expected) => {
    mockInvoke.mockResolvedValue(response);
    await expect(askAiCoach(input)).resolves.toEqual(expected);
  });

  it('treats a thrown error as unavailable', async () => {
    mockInvoke.mockRejectedValue(new Error('boom'));
    await expect(askAiCoach(input)).resolves.toEqual({ status: 'unavailable' });
  });
});

describe('consent and notices', () => {
  it('remembers the choice on this device', () => {
    expect(getAiConsent()).toBeNull();
    setAiConsent('granted');
    expect(getAiConsent()).toBe('granted');
    setAiConsent('declined');
    expect(getAiConsent()).toBe('declined');
  });

  it.each([
    [null, 'later'],
    [30, 'in a minute'],
    [600, 'in 10 minutes'],
    [3600, 'in an hour'],
    [40_000, 'in 12 hours'],
  ])('phrases a retry after %p seconds', (seconds, phrase) => {
    expect(retryPhrase(seconds)).toBe(phrase);
  });

  it('explains fallbacks only when the person should know', () => {
    expect(fallbackNotice({ status: 'rate_limited', retryAfterSeconds: 600 })).toContain('in 10 minutes');
    expect(fallbackNotice({ status: 'offline' })).toContain('offline');
    expect(fallbackNotice({ status: 'busy' })).toContain('couldn’t answer');
    expect(fallbackNotice({ status: 'not_configured' })).toBeNull();
    expect(fallbackNotice({ status: 'age_restricted' })).toBeNull();
  });
});
