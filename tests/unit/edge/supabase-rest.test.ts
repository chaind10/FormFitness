/**
 * @jest-environment node
 */
import { HttpError } from '@shared/http.ts';
import { createSupabaseRest } from '@shared/supabase-rest.ts';

const USER = '11111111-1111-4111-8111-111111111111';
const ANON = 'anon-key';
const SERVICE = 'service-role-key';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function fakeFetch(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
    };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  const rest = createSupabaseRest({ url: 'https://project.supabase.co/', anonKey: ANON, serviceRoleKey: SERVICE, fetch: fetchImpl, timeoutMs: 1000 });
  return { rest, calls };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('getUser', () => {
  it('checks the token with the anon key and returns a minimal user', async () => {
    const { rest, calls } = fakeFetch(() => json({ id: USER, email: 'a@example.com', created_at: '2026-01-01T00:00:00Z', identities: [{ provider: 'email' }, { provider: 'google' }, 'junk'] }));
    expect(await rest.getUser('user-jwt')).toEqual({ id: USER, email: 'a@example.com', createdAt: '2026-01-01T00:00:00Z', providers: ['email', 'google'] });
    expect(calls[0]).toMatchObject({ url: 'https://project.supabase.co/auth/v1/user', method: 'GET', headers: { apikey: ANON, Authorization: 'Bearer user-jwt' } });
  });

  it.each([401, 403, 404])('treats status %i as signed out', async (status) => {
    const { rest } = fakeFetch(() => json({ msg: 'bad jwt' }, status));
    expect(await rest.getUser('x')).toBeNull();
  });

  it('rejects a malformed user', async () => {
    const { rest } = fakeFetch(() => json({ id: 'not-a-uuid' }));
    expect(await rest.getUser('x')).toBeNull();
  });

  it('never forwards upstream error details', async () => {
    const { rest } = fakeFetch(() => json({ message: 'internal: connection to 10.0.0.3 refused' }, 500));
    const error = await rest.getUser('x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 502, code: 'upstream_error' });
    expect((error as Error).message).not.toMatch(/10\.0\.0\.3/);
  });

  it('maps a network failure to an unavailable error', async () => {
    const { rest } = fakeFetch(() => {
      throw new TypeError('fetch failed');
    });
    await expect(rest.getUser('x')).rejects.toMatchObject({ status: 502, code: 'upstream_unavailable' });
  });
});

describe('selectAllAsUser', () => {
  it('reads with the user’s token, page by page', async () => {
    const pages = [[{ id: 1 }, { id: 2 }], [{ id: 3 }]];
    const { rest, calls } = fakeFetch(() => json(pages.shift() ?? []));
    expect(await rest.selectAllAsUser('user-jwt', 'diary_entries', 2)).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.headers.Authorization === 'Bearer user-jwt' && c.headers.apikey === ANON)).toBe(true);
    expect(calls[1]!.url).toContain('offset=2');
  });

  it.each(['users; drop table x', 'Diary', '../auth', 'a'.repeat(64), '', 'food cache'])('refuses the table name %p', async (table) => {
    const { rest, calls } = fakeFetch(() => json([]));
    await expect(rest.selectAllAsUser('jwt', table)).rejects.toThrow('Invalid table name');
    expect(calls).toHaveLength(0);
  });

  it('stops at the row limit', async () => {
    const { rest, calls } = fakeFetch(() => json(Array.from({ length: 10 }, (_, i) => ({ id: i }))));
    expect(await rest.selectAllAsUser('jwt', 'diary_entries', 10, 30)).toHaveLength(30);
    expect(calls).toHaveLength(3);
  });

  it('fails safely on a response that is not a list', async () => {
    const { rest } = fakeFetch(() => json({ not: 'a list' }));
    await expect(rest.selectAllAsUser('jwt', 'diary_entries')).rejects.toMatchObject({ status: 502 });
  });
});

describe('admin calls', () => {
  it('use the service role only on the server and quote food ids', async () => {
    const { rest, calls } = fakeFetch(() => json([]));
    await rest.admin.getCachedFoods(['usda:123', 'off:"),id.neq.(x', 'off:a\\b']);
    expect(calls[0]!.headers).toMatchObject({ apikey: SERVICE, Authorization: `Bearer ${SERVICE}` });
    const query = decodeURIComponent(calls[0]!.url.split('id=in.')[1]!);
    expect(query).toBe('("usda:123","off:),id.neq.(x","off:ab")');
    expect(await rest.admin.getCachedFoods([])).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it('only looks up barcodes made of digits', async () => {
    const { rest, calls } = fakeFetch(() => json([]));
    expect(await rest.admin.getCachedFoodsByBarcode(['abc', '12', '1'.repeat(15), '0123456789012),or=(x'])).toEqual([]);
    expect(calls).toHaveLength(0);
    await rest.admin.getCachedFoodsByBarcode(['3017620422003']);
    expect(calls[0]!.url).toContain('barcode=in.(3017620422003)');
  });

  it('reads the rate limit answer strictly', async () => {
    const answers = [json(true), json('true'), json(1)];
    const { rest, calls } = fakeFetch(() => answers.shift()!);
    expect(await rest.admin.consumeRateLimit(USER, 'foods', 60, 60)).toBe(true);
    expect(await rest.admin.consumeRateLimit(USER, 'foods', 60, 60)).toBe(false);
    expect(await rest.admin.consumeRateLimit(USER, 'foods', 60, 60)).toBe(false);
    expect(calls[0]!.body).toEqual({ p_user_id: USER, p_bucket: 'foods', p_max: 60, p_window_seconds: 60 });
  });

  it('lists a person’s files recursively, only inside their folder', async () => {
    const { rest, calls } = fakeFetch((call) => {
      const prefix = (call.body as { prefix: string }).prefix;
      if (prefix === USER) return json([{ name: 'avatar.jpg', id: 'a' }, { name: 'old', id: null }, { name: '../other-user', id: null }, { name: 42 }]);
      if (prefix === `${USER}/old`) return json([{ name: 'avatar-2025.jpg', id: 'b' }]);
      return json([]);
    });
    expect(await rest.admin.listUserObjects('avatars', USER)).toEqual([`${USER}/avatar.jpg`, `${USER}/old/avatar-2025.jpg`]);
    expect(calls.map((c) => (c.body as { prefix: string }).prefix)).toEqual([USER, `${USER}/old`]);
  });

  it.each([
    ['Avatars', USER],
    ['avatars/../x', USER],
    ['avatars', 'not-a-uuid'],
    ['avatars', `${USER}/..`],
  ])('refuses to list bucket %p for %p', async (bucket, user) => {
    const { rest, calls } = fakeFetch(() => json([]));
    await expect(rest.admin.listUserObjects(bucket, user)).rejects.toThrow('Invalid bucket or user id');
    expect(calls).toHaveLength(0);
  });

  it('deletes files in batches and validates the bucket', async () => {
    const { rest, calls } = fakeFetch(() => json([]));
    const paths = Array.from({ length: 1001 }, (_, i) => `${USER}/f${i}`);
    await rest.admin.removeObjects('avatars', paths);
    expect(calls.map((c) => (c.body as { prefixes: string[] }).prefixes.length)).toEqual([500, 500, 1]);
    await expect(rest.admin.removeObjects('../secrets', paths)).rejects.toThrow('Invalid bucket');
  });

  it('deletes the auth user, treating an already deleted user as done', async () => {
    const answers = [new Response(null, { status: 404 }), json({}), json({ error: 'boom' }, 500)];
    const { rest, calls } = fakeFetch(() => answers.shift()!);
    await expect(rest.admin.deleteAuthUser(USER)).resolves.toBeUndefined();
    await expect(rest.admin.deleteAuthUser(USER)).resolves.toBeUndefined();
    await expect(rest.admin.deleteAuthUser(USER)).rejects.toMatchObject({ status: 502 });
    expect(calls[0]).toMatchObject({ url: `https://project.supabase.co/auth/v1/admin/users/${USER}`, method: 'DELETE' });
    await expect(rest.admin.deleteAuthUser('../../users')).rejects.toThrow('Invalid user id');
    expect(calls).toHaveLength(3);
  });
});
