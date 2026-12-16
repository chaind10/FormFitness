/**
 * @jest-environment node
 *
 * The sync engine's Supabase transport, driven through the real Supabase client with a fake
 * fetch, so the exact PostgREST requests (filters, ordering, paging) are checked.
 */
import { createClient } from '@supabase/supabase-js';

import { SyncError } from '@/services/sync/engine';
import { classifyError, createSupabaseRemote, cursorFilter } from '@/services/sync/supabase-remote';

const USER = '11111111-1111-4111-8111-111111111111';

interface Call {
  url: URL;
  method: string;
  headers: Headers;
  body: unknown;
}

function remoteWith(respond: (call: Call) => Response) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      url: new URL(String(input instanceof Request ? input.url : input)),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
    };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  const client = createClient('https://project.supabase.co', 'anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchImpl },
  });
  return { remote: createSupabaseRemote(client), calls };
}

// Retry-After: 0 lets the client's own retry of a 503 happen at once instead of after a backoff.
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'retry-after': '0' } });

describe('pull', () => {
  it('reads one owner’s rows oldest first with a page limit', async () => {
    const { remote, calls } = remoteWith(() => json([{ id: 'a' }]));
    expect(await remote.pull('water_logs', 'user_id', USER, null, 500)).toEqual([{ id: 'a' }]);
    const url = calls[0]!.url;
    expect(url.pathname).toBe('/rest/v1/water_logs');
    expect(url.searchParams.get('user_id')).toBe(`eq.${USER}`);
    expect(url.searchParams.get('order')).toBe('server_updated_at.asc,id.asc');
    expect(url.searchParams.get('limit')).toBe('500');
    expect(url.searchParams.has('or')).toBe(false);
    expect(url.searchParams.has('server_updated_at')).toBe(false);
  });

  it('filters profiles by their own id', async () => {
    const { remote, calls } = remoteWith(() => json([]));
    await remote.pull('profiles', 'id', USER, null, 10);
    expect(calls[0]!.url.searchParams.get('id')).toBe(`eq.${USER}`);
  });

  it('resumes after a time when there is no row position', async () => {
    const { remote, calls } = remoteWith(() => json([]));
    await remote.pull('water_logs', 'user_id', USER, { at: '2026-12-16T09:59:00.000Z', id: null }, 500);
    expect(calls[0]!.url.searchParams.get('server_updated_at')).toBe('gt.2026-12-16T09:59:00.000Z');
  });

  it('pages strictly after the last row, using its id to break timestamp ties', async () => {
    const { remote, calls } = remoteWith(() => json([]));
    const at = '2026-12-16T10:00:00.123456+00:00';
    const id = '00000000-0000-4000-8000-000000000003';
    await remote.pull('water_logs', 'user_id', USER, { at, id }, 500);
    const url = calls[0]!.url;
    expect(url.searchParams.get('or')).toBe(`(server_updated_at.gt."${at}",and(server_updated_at.eq."${at}",id.gt."${id}"))`);
    // The "+" of the offset must reach the server encoded, not as a space.
    expect(url.search).toContain('%2B00%3A00');
  });

  it('lets the client retry a temporarily unavailable server before giving up', async () => {
    const { remote, calls } = remoteWith(() => json({ message: 'schema cache loading' }, 503));
    await expect(remote.pull('water_logs', 'user_id', USER, null, 5)).rejects.toMatchObject({ kind: 'server' });
    expect(calls.length).toBeGreaterThan(1);
  });

  it('returns an empty list when the server sends no body', async () => {
    const { remote } = remoteWith(() => json(null));
    expect(await remote.pull('water_logs', 'user_id', USER, null, 5)).toEqual([]);
  });

  it.each([
    [401, { code: 'PGRST301', message: 'JWT expired' }, 'auth'],
    [503, { message: 'unavailable' }, 'server'],
    [429, { message: 'slow down' }, 'network'],
    [400, { code: '22P02', message: 'invalid input' }, 'rejected'],
  ])('turns HTTP %p into a %s sync error', async (status, body, kind) => {
    const { remote } = remoteWith(() => json(body, status));
    const error = await remote.pull('water_logs', 'user_id', USER, null, 5).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SyncError);
    expect((error as SyncError).kind).toBe(kind);
    expect((error as SyncError).message).toMatch(/^water_logs:/);
  });
});

describe('upsert', () => {
  it('upserts on id and returns the stored rows', async () => {
    const stored = [{ id: 'a', server_updated_at: '2026-12-16T10:00:00.000001+00:00' }];
    const { remote, calls } = remoteWith(() => json(stored, 201));
    expect(await remote.upsert('water_logs', [{ id: 'a', user_id: USER }])).toEqual(stored);
    const call = calls[0]!;
    expect(call.method).toBe('POST');
    expect(call.url.searchParams.get('on_conflict')).toBe('id');
    expect(call.headers.get('prefer')).toMatch(/resolution=merge-duplicates/);
    expect(call.headers.get('prefer')).toMatch(/return=representation/);
    expect(call.body).toEqual([{ id: 'a', user_id: USER }]);
  });

  it('sends nothing for an empty batch', async () => {
    const { remote, calls } = remoteWith(() => json([]));
    expect(await remote.upsert('water_logs', [])).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('reports a row-level security refusal as rejected', async () => {
    const { remote } = remoteWith(() => json({ code: '42501', message: 'new row violates row-level security policy' }, 403));
    await expect(remote.upsert('water_logs', [{ id: 'a' }])).rejects.toMatchObject({ kind: 'rejected' });
  });
});

describe('cursorFilter', () => {
  it.each(['2026-12-16T10:00:00Z', '2026-12-16T10:00:00.1+00', '2026-12-16T10:00:00.123456-05:30', '2026-12-16T10:00:00.000Z'])('accepts the timestamp %s', (at) => {
    expect(cursorFilter({ at, id: null })).toEqual({ gt: at });
  });

  it.each(['custom-goblet-squat', '00000000-0000-4000-8000-000000000003', 'usda:123'])('accepts the id %s', (id) => {
    expect('or' in cursorFilter({ at: '2026-12-16T10:00:00Z', id })).toBe(true);
  });

  it.each([
    '2026-12-16T10:00:00Z",id.neq."x',
    '2026-12-16T10:00:00Z)',
    '2026-12-16 10:00:00',
    '2026-12-16T10:00:00.1234567Z',
    'yesterday',
    '',
  ])('refuses a timestamp that could change the filter: %p', (at) => {
    expect(() => cursorFilter({ at, id: null })).toThrow(SyncError);
  });

  it.each(['a"),or(id.neq.', 'a,b', 'a(b)', 'with space', 'a.b', '', 'x'.repeat(101)])('refuses an id that could change the filter: %p', (id) => {
    expect(() => cursorFilter({ at: '2026-12-16T10:00:00Z', id })).toThrow(SyncError);
  });
});

describe('classifyError', () => {
  it.each([
    [0, null, 'network'],
    [401, null, 'auth'],
    [200, { code: 'PGRST301' }, 'auth'],
    [403, { code: 'PGRST302' }, 'auth'],
    [408, null, 'network'],
    [429, null, 'network'],
    [500, null, 'server'],
    [502, { code: 'X' }, 'server'],
    [400, null, 'rejected'],
    [403, { code: '42501' }, 'rejected'],
    [409, { code: '23505' }, 'rejected'],
    [422, null, 'rejected'],
    [200, { message: 'odd' }, 'server'],
  ])('status %p with %p is %s', (status, error, kind) => {
    expect(classifyError(status, error)).toBe(kind);
  });
});
