/**
 * @jest-environment node
 */
import type { FoodItem } from '@shared/food-model.ts';
import type { FoodService } from '@shared/food-service.ts';
import { handleDeleteAccountRequest, handleExportRequest, REAUTH_WINDOW_SECONDS } from '@shared/handlers/account.ts';
import { AI_LIMITS, AiProviderError, ageInYears, handleAiCoachRequest, parseAiCoachLimits, secondsUntilReset, type AiCoachDeps } from '@shared/handlers/ai-coach.ts';
import type { BaseDeps } from '@shared/handlers/common.ts';
import { handleFoodsRequest } from '@shared/handlers/foods.ts';
import type { AuthUser } from '@shared/supabase-rest.ts';

const USER: AuthUser = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.test', createdAt: null, providers: ['email'] };
const NOW = new Date('2026-12-16T12:00:00Z');
const nowSeconds = Math.floor(NOW.getTime() / 1000);

function token(claims: Record<string, unknown> = {}): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${enc({ alg: 'HS256' })}.${enc({ sub: USER.id, role: 'authenticated', ...claims })}.signature`;
}

function request(body: unknown, opts: { method?: string; jwt?: string | null; raw?: string } = {}): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const jwt = opts.jwt === undefined ? token() : opts.jwt;
  if (jwt) headers.authorization = `Bearer ${jwt}`;
  const method = opts.method ?? 'POST';
  return new Request('https://fn.test/x', {
    method,
    headers,
    body: method === 'GET' || method === 'OPTIONS' ? null : (opts.raw ?? JSON.stringify(body)),
  });
}

function baseDeps(overrides: Partial<BaseDeps> = {}): BaseDeps & { limits: string[] } {
  const limits: string[] = [];
  return {
    limits,
    getUser: async (jwt) => (jwt.endsWith('.signature') ? USER : null),
    rateLimit: async (_user, bucket) => {
      limits.push(bucket);
      return true;
    },
    allowedOrigins: '*',
    ...overrides,
  };
}

const banana: FoodItem = {
  id: 'usda:1',
  source: 'usda',
  sourceId: '1',
  name: 'Banana',
  baseUnit: 'g',
  nutrientsPer100: { energy_kcal: 89 },
  servings: [{ id: '100g', label: '100 g', amount: 100 }],
  defaultServingId: '100g',
};

function foodService(overrides: Partial<FoodService> = {}): FoodService {
  return {
    search: async () => ({ items: [banana], sources: { usda: 'ok', off: 'ok' } }),
    barcode: async () => null,
    details: async () => banana,
    ...overrides,
  };
}

const body = async (res: Response) => (await res.json()) as { error?: { code: string }; [key: string]: unknown };

describe('request plumbing', () => {
  it('answers CORS preflight without authentication', async () => {
    const res = await handleFoodsRequest(request(null, { method: 'OPTIONS', jwt: null }), { ...baseDeps(), foods: foodService() });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
  });

  it('only accepts POST', async () => {
    const res = await handleFoodsRequest(request(null, { method: 'GET' }), { ...baseDeps(), foods: foodService() });
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('POST, OPTIONS');
  });

  it('requires a valid session', async () => {
    const deps = { ...baseDeps(), foods: foodService() };
    expect((await handleFoodsRequest(request({ action: 'search', query: 'x' }, { jwt: null }), deps)).status).toBe(401);
    expect((await handleFoodsRequest(request({ action: 'search', query: 'xx' }, { jwt: 'a.b.forged' }), deps)).status).toBe(401);
  });

  it('refuses anonymous (guest) sessions', async () => {
    const res = await handleFoodsRequest(request({ action: 'search', query: 'rice' }, { jwt: token({ is_anonymous: true }) }), {
      ...baseDeps(),
      foods: foodService(),
    });
    expect(res.status).toBe(403);
  });

  it('applies rate limits with Retry-After', async () => {
    const res = await handleFoodsRequest(request({ action: 'search', query: 'rice' }), {
      ...baseDeps({ rateLimit: async () => false }),
      foods: foodService(),
    });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
  });

  it('turns unexpected failures into a generic 500', async () => {
    const res = await handleFoodsRequest(request({ action: 'search', query: 'rice' }), {
      ...baseDeps(),
      foods: foodService({ search: () => Promise.reject(new Error('SELECT * FROM secret')) }),
    });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await body(res))).not.toContain('secret');
  });
});

describe('foods endpoint', () => {
  const deps = () => ({ ...baseDeps(), foods: foodService() });

  it.each([
    [{ action: 'search', query: ' a ' }, 'invalid_query'],
    [{ action: 'search', query: 42 }, 'invalid_query'],
    [{ action: 'search', query: 'rice', page: 0 }, 'invalid_page'],
    [{ action: 'search', query: 'rice', page: 1.5 }, 'invalid_page'],
    [{ action: 'search', query: 'rice', page: 99 }, 'invalid_page'],
    [{ action: 'barcode', barcode: 123 }, 'invalid_barcode'],
    [{ action: 'barcode', barcode: '1'.repeat(40) }, 'invalid_barcode'],
    [{ action: 'details', id: 'usda:1;drop' }, 'invalid_food_id'],
    [{ action: 'nope' }, 'invalid_action'],
    [[], 'invalid_request'],
  ])('rejects %j with %s', async (payload, code) => {
    const res = await handleFoodsRequest(request(payload), deps());
    expect(res.status).toBe(400);
    expect((await body(res)).error?.code).toBe(code);
  });

  it('searches with a cleaned query and the search rate limit', async () => {
    const seen: string[] = [];
    const d = { ...baseDeps(), foods: foodService({ search: async (q) => (seen.push(q), { items: [banana], sources: { usda: 'ok', off: 'ok' } }) }) };
    const res = await handleFoodsRequest(request({ action: 'search', query: '  greek\u0000   yogurt ' }), d);
    expect(res.status).toBe(200);
    expect(seen).toEqual(['greek yogurt']);
    expect(d.limits).toEqual(['foods:search']);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns 404 with guidance for unknown barcodes', async () => {
    const res = await handleFoodsRequest(request({ action: 'barcode', barcode: '3017620422003' }), deps());
    expect(res.status).toBe(404);
  });
});

describe('export-data', () => {
  it('exports every table through the user token and omits catalog exercises', async () => {
    const tables: string[] = [];
    const res = await handleExportRequest(request({}), {
      ...baseDeps(),
      now: () => NOW,
      selectAllAsUser: async (jwt, table) => {
        expect(jwt).toMatch(/\.signature$/);
        tables.push(table);
        if (table === 'exercises') return [{ id: 'push-up', user_id: null }, { id: 'mine', user_id: USER.id }];
        return [{ id: `${table}-row`, user_id: USER.id }];
      },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="form-export-2026-12-16.json"');
    const data = (await body(res)) as unknown as { data: Record<string, { id: string }[]>; account: { id: string } };
    expect(tables).toContain('diary_entries');
    expect(data.data.exercises!.map((e) => e.id)).toEqual(['mine']);
    expect(data.account.id).toBe(USER.id);
  });
});

describe('delete-account', () => {
  function deleteDeps(paths: Record<string, string[]> = {}) {
    const log: string[] = [];
    return {
      log,
      deps: {
        ...baseDeps(),
        now: () => NOW,
        listUserObjects: async (bucket: string) => paths[bucket] ?? [],
        removeObjects: async (bucket: string, p: readonly string[]) => void log.push(`remove ${bucket} ${p.length}`),
        deleteAuthUser: async (id: string) => void log.push(`delete ${id}`),
      },
    };
  }
  const fresh = token({ amr: [{ method: 'password', timestamp: nowSeconds - 60 }] });

  it('requires typing DELETE', async () => {
    const { deps, log } = deleteDeps();
    const res = await handleDeleteAccountRequest(request({ confirm: 'delete' }, { jwt: fresh }), deps);
    expect(res.status).toBe(400);
    expect(log).toEqual([]);
  });

  it('requires a recent sign-in', async () => {
    const { deps, log } = deleteDeps();
    const stale = token({ amr: [{ method: 'password', timestamp: nowSeconds - REAUTH_WINDOW_SECONDS - 1 }] });
    const res = await handleDeleteAccountRequest(request({ confirm: 'DELETE' }, { jwt: stale }), deps);
    expect(res.status).toBe(403);
    expect((await body(res)).error?.code).toBe('reauthentication_required');
    const none = await handleDeleteAccountRequest(request({ confirm: 'DELETE' }), deps);
    expect(none.status).toBe(403);
    expect(log).toEqual([]);
  });

  it('removes files before deleting the user', async () => {
    const { deps, log } = deleteDeps({ avatars: [`${USER.id}/a.jpg`], 'meal-photos': [`${USER.id}/m/1.jpg`, `${USER.id}/m/2.jpg`] });
    const res = await handleDeleteAccountRequest(request({ confirm: 'DELETE' }, { jwt: fresh }), deps);
    expect(res.status).toBe(200);
    expect(log).toEqual(['remove avatars 1', 'remove meal-photos 2', `delete ${USER.id}`]);
  });

  it('never deletes files outside the user folder and keeps the account if anything looks wrong', async () => {
    const { deps, log } = deleteDeps({ avatars: [`${USER.id}/a.jpg`, 'someone-else/b.jpg'] });
    const res = await handleDeleteAccountRequest(request({ confirm: 'DELETE' }, { jwt: fresh }), deps);
    expect(res.status).toBe(500);
    expect(log).toEqual([]);
  });
});

describe('ai-coach', () => {
  const message = (content: string, role = 'user') => ({ role, content });

  it('reports not configured when no provider is connected', async () => {
    const res = await handleAiCoachRequest(request({ messages: [message('How many sets?')] }), { ...baseDeps(), provider: null });
    expect(res.status).toBe(503);
    expect((await body(res)).error?.code).toBe('ai_not_configured');
  });

  it.each([
    [{ messages: [] }],
    [{ messages: Array.from({ length: AI_LIMITS.maxMessages + 1 }, () => message('hi')) }],
    [{ messages: [message('x'.repeat(AI_LIMITS.maxMessageChars + 1))] }],
    [{ messages: [message('hi', 'system')] }],
    [{ messages: [message('hi'), message('hello', 'assistant')] }],
  ])('validates conversations before anything else (%#)', async (payload) => {
    const res = await handleAiCoachRequest(request(payload), { ...baseDeps(), provider: null });
    expect(res.status).toBe(400);
  });

  const fake = (reply = 'Keep your heels down.') => {
    const calls: Parameters<NonNullable<AiCoachDeps['provider']>['complete']>[0][] = [];
    return { calls, provider: { complete: async (input: (typeof calls)[number]) => (calls.push(input), reply) } };
  };

  it('returns the provider reply when configured', async () => {
    const res = await handleAiCoachRequest(request({ messages: [message('Tips for squats?')] }), {
      ...baseDeps(),
      provider: fake().provider,
    });
    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ reply: 'Keep your heels down.' });
  });

  it('passes the user id and a sanitized summary, never unknown context fields', async () => {
    const { calls, provider } = fake();
    await handleAiCoachRequest(
      request({
        messages: [message('Tips?')],
        context: { goal: 'build_muscle', email: 'x@example.test', firstName: 'Sam', workoutsLast7Days: 3, weightTrendKg: 'heavy' },
      }),
      { ...baseDeps(), provider },
    );
    expect(calls[0]?.userId).toBe(USER.id);
    expect(calls[0]?.summary).toEqual({ goal: 'build_muscle', workoutsLast7Days: 3 });
  });

  it('checks the minute, hour and day limits in that order', async () => {
    const deps = baseDeps();
    await handleAiCoachRequest(request({ messages: [message('Hi')] }), { ...deps, provider: fake().provider });
    expect(deps.limits).toEqual(['ai:coach:minute', 'ai:coach:hour', 'ai:coach:day']);
  });

  it.each([
    ['ai:coach:minute', 60],
    ['ai:coach:hour', 3600],
    ['ai:coach:day', 86_400],
  ])('answers 429 when the %s limit is reached, with the time until it resets', async (bucket, window) => {
    const { calls, provider } = fake();
    const deps = baseDeps({ rateLimit: async (_u, b) => b !== bucket });
    const res = await handleAiCoachRequest(request({ messages: [message('Hi')] }), { ...deps, provider, now: () => NOW });
    expect(res.status).toBe(429);
    expect((await body(res)).error?.code).toBe('rate_limited');
    expect(res.headers.get('Retry-After')).toBe(String(window - (nowSeconds % window)));
    expect(calls).toHaveLength(0);
  });

  it('uses configured limits', async () => {
    const seen: number[] = [];
    const deps = baseDeps({ rateLimit: async (_u, _b, max) => (seen.push(max), true) });
    await handleAiCoachRequest(request({ messages: [message('Hi')] }), {
      ...deps,
      provider: fake().provider,
      aiLimits: { perMinute: 2, perHour: 10, perDay: 30 },
    });
    expect(seen).toEqual([2, 10, 30]);
  });

  it('refuses members under 18 before using any allowance', async () => {
    const deps = baseDeps();
    const { calls, provider } = fake();
    const res = await handleAiCoachRequest(request({ messages: [message('Hi')] }), {
      ...deps,
      provider,
      now: () => NOW,
      birthDate: async () => '2009-12-17',
    });
    expect(res.status).toBe(403);
    expect((await body(res)).error?.code).toBe('ai_age_restricted');
    expect(deps.limits).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it.each([['2008-12-16'], [null], ['not a date']])('allows adults and unknown birth dates (%s)', async (dob) => {
    const res = await handleAiCoachRequest(request({ messages: [message('Hi')] }), {
      ...baseDeps(),
      provider: fake().provider,
      now: () => NOW,
      birthDate: async () => dob,
    });
    expect(res.status).toBe(200);
  });

  it('reports a busy provider as 503 with Retry-After, and other failures as 502', async () => {
    const busy = await handleAiCoachRequest(request({ messages: [message('Hi')] }), {
      ...baseDeps(),
      provider: { complete: async () => Promise.reject(new AiProviderError('busy')) },
    });
    expect(busy.status).toBe(503);
    expect((await body(busy)).error?.code).toBe('ai_busy');
    expect(busy.headers.get('Retry-After')).toBe('30');

    const failed = await handleAiCoachRequest(request({ messages: [message('Hi')] }), {
      ...baseDeps(),
      provider: { complete: async () => Promise.reject(new Error('socket hang up: secret detail')) },
    });
    expect(failed.status).toBe(502);
    const json = await body(failed);
    expect(json.error?.code).toBe('ai_unavailable');
    expect(JSON.stringify(json)).not.toContain('secret detail');
  });

  it('rejects conversations that do not alternate or start with the assistant', async () => {
    for (const messages of [
      [message('a'), message('b')],
      [message('a', 'assistant'), message('b')],
    ]) {
      const res = await handleAiCoachRequest(request({ messages }), { ...baseDeps(), provider: fake().provider });
      expect(res.status).toBe(400);
    }
  });

  it('requires sign-in', async () => {
    const res = await handleAiCoachRequest(request({ messages: [message('Hi')] }, { jwt: null }), { ...baseDeps(), provider: fake().provider });
    expect(res.status).toBe(401);
  });
});

describe('ai-coach helpers', () => {
  it('parses limits from the environment and ignores bad values', () => {
    const env: Record<string, string> = { AI_COACH_PER_MINUTE: '3', AI_COACH_PER_HOUR: 'lots', AI_COACH_PER_DAY: '0' };
    expect(parseAiCoachLimits((n) => env[n])).toEqual({ perMinute: 3, perHour: 20, perDay: 50 });
    expect(parseAiCoachLimits(() => undefined)).toEqual({ perMinute: 5, perHour: 20, perDay: 50 });
    expect(parseAiCoachLimits(() => '2.5').perDay).toBe(50);
  });

  it.each([
    ['2008-12-16', 18],
    ['2008-12-17', 17],
    ['2000-02-29', 26],
  ])('computes age for %s', (dob, age) => {
    expect(ageInYears(dob, NOW)).toBe(age);
  });

  it('rejects malformed birth dates', () => {
    expect(ageInYears('16/12/2008', NOW)).toBeNull();
    expect(ageInYears('2030-01-01', NOW)).toBeNull();
    expect(ageInYears('1990-13-01', NOW)).toBeNull();
  });

  it('computes the seconds left in a window', () => {
    expect(secondsUntilReset(new Date('2026-12-16T12:00:30Z'), 60)).toBe(30);
    expect(secondsUntilReset(new Date('2026-12-16T00:00:00Z'), 86_400)).toBe(86_400);
    expect(secondsUntilReset(new Date('2026-12-16T23:59:59Z'), 86_400)).toBe(1);
  });
});
