/**
 * A small dependency-free client for the Supabase HTTP APIs used by Edge Functions.
 *
 * Two privilege levels are kept deliberately separate:
 *   - `asUser(jwt)` calls the Data API with the end user's token, so row-level security applies.
 *   - `admin` uses the service-role key and is only used for operations no user may perform
 *     directly (rate limiting, the shared food cache, deleting the auth user and their files).
 */

import { fetchWithTimeout, HttpError, isRecord } from './http.ts';

export interface SupabaseRestConfig {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  fetch: typeof fetch;
  timeoutMs?: number;
}

export interface AuthUser {
  id: string;
  email: string | null;
  createdAt: string | null;
  providers: string[];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABLE_RE = /^[a-z_]{1,63}$/;
const BUCKET_RE = /^[a-z0-9-]{1,63}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function createSupabaseRest(config: SupabaseRestConfig) {
  const base = config.url.replace(/\/+$/, '');
  const timeoutMs = config.timeoutMs ?? 10_000;

  async function call(path: string, init: RequestInit & { key: string; bearer: string }): Promise<Response> {
    const { key, bearer, headers, ...rest } = init;
    return fetchWithTimeout(config.fetch, `${base}${path}`, {
      ...rest,
      timeoutMs,
      headers: { apikey: key, Authorization: `Bearer ${bearer}`, ...(headers as Record<string, string> | undefined) },
    });
  }

  async function expectOk(res: Response, what: string): Promise<void> {
    if (!res.ok) {
      // Drain the body so connections are released; the content is not forwarded to clients.
      await res.text().catch(() => '');
      throw new HttpError(502, 'upstream_error', `Could not ${what}.`);
    }
  }

  return {
    /** Verifies a user access token with Supabase Auth and returns the user, or null if invalid. */
    async getUser(jwt: string): Promise<AuthUser | null> {
      const res = await call('/auth/v1/user', { method: 'GET', key: config.anonKey, bearer: jwt });
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        await res.text().catch(() => '');
        return null;
      }
      await expectOk(res.clone(), 'verify the session');
      const body = (await res.json()) as unknown;
      if (!isRecord(body) || !isUuid(body.id)) return null;
      const identities = Array.isArray(body.identities) ? body.identities : [];
      return {
        id: body.id,
        email: typeof body.email === 'string' ? body.email : null,
        createdAt: typeof body.created_at === 'string' ? body.created_at : null,
        providers: identities
          .map((i) => (isRecord(i) && typeof i.provider === 'string' ? i.provider : null))
          .filter((p): p is string => p !== null),
      };
    },

    /** Reads every row of a table visible to the user (row-level security applies), paginated. */
    async selectAllAsUser(jwt: string, table: string, pageSize = 1000, maxRows = 200_000): Promise<unknown[]> {
      if (!TABLE_RE.test(table)) throw new Error(`Invalid table name: ${table}`);
      const rows: unknown[] = [];
      for (let offset = 0; offset < maxRows; offset += pageSize) {
        const res = await call(`/rest/v1/${table}?select=*&order=created_at.asc,id.asc&limit=${pageSize}&offset=${offset}`, {
          method: 'GET',
          key: config.anonKey,
          bearer: jwt,
          headers: { Accept: 'application/json' },
        });
        await expectOk(res.clone(), `read ${table}`);
        const page = (await res.json()) as unknown;
        if (!Array.isArray(page)) throw new HttpError(502, 'upstream_error', `Could not read ${table}.`);
        rows.push(...page);
        if (page.length < pageSize) break;
      }
      return rows;
    },

    /** The signed-in user's date of birth from their profile (row-level security applies), or null. */
    async getBirthDate(jwt: string, userId: string): Promise<string | null> {
      if (!isUuid(userId)) return null;
      const res = await call(`/rest/v1/profiles?select=date_of_birth&id=eq.${userId}&limit=1`, {
        method: 'GET',
        key: config.anonKey,
        bearer: jwt,
        headers: { Accept: 'application/json' },
      });
      await expectOk(res.clone(), 'read your profile');
      const rows = (await res.json()) as unknown;
      const row = Array.isArray(rows) ? rows[0] : null;
      return isRecord(row) && typeof row.date_of_birth === 'string' ? row.date_of_birth : null;
    },

    admin: {
      async consumeRateLimit(userId: string, bucket: string, max: number, windowSeconds: number): Promise<boolean> {
        const res = await call('/rest/v1/rpc/consume_rate_limit', {
          method: 'POST',
          key: config.serviceRoleKey,
          bearer: config.serviceRoleKey,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_user_id: userId, p_bucket: bucket, p_max: max, p_window_seconds: windowSeconds }),
        });
        await expectOk(res.clone(), 'check the rate limit');
        return (await res.json()) === true;
      },

      async getCachedFoods(ids: readonly string[]): Promise<unknown[]> {
        if (ids.length === 0) return [];
        const list = ids.map((id) => `"${id.replace(/["\\]/g, '')}"`).join(',');
        const res = await call(`/rest/v1/food_cache?select=item,fetched_at&id=in.(${encodeURIComponent(list)})`, {
          method: 'GET',
          key: config.serviceRoleKey,
          bearer: config.serviceRoleKey,
        });
        await expectOk(res.clone(), 'read the food cache');
        const rows = (await res.json()) as unknown;
        return Array.isArray(rows) ? rows : [];
      },

      async getCachedFoodsByBarcode(barcodes: readonly string[]): Promise<unknown[]> {
        const clean = barcodes.filter((b) => /^\d{8,14}$/.test(b));
        if (clean.length === 0) return [];
        const res = await call(`/rest/v1/food_cache?select=item,fetched_at&barcode=in.(${clean.join(',')})&limit=5`, {
          method: 'GET',
          key: config.serviceRoleKey,
          bearer: config.serviceRoleKey,
        });
        await expectOk(res.clone(), 'read the food cache');
        const rows = (await res.json()) as unknown;
        return Array.isArray(rows) ? rows : [];
      },

      async putCachedFoods(rows: { id: string; source: string; barcode: string | null; item: unknown }[]): Promise<void> {
        if (rows.length === 0) return;
        const res = await call('/rest/v1/food_cache?on_conflict=id', {
          method: 'POST',
          key: config.serviceRoleKey,
          bearer: config.serviceRoleKey,
          headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(rows.map((r) => ({ ...r, fetched_at: new Date().toISOString() }))),
        });
        await expectOk(res, 'update the food cache');
      },

      /** Lists every object under `<userId>/` in a bucket (recursively, bounded). */
      async listUserObjects(bucket: string, userId: string, maxObjects = 10_000): Promise<string[]> {
        if (!BUCKET_RE.test(bucket) || !isUuid(userId)) throw new Error('Invalid bucket or user id');
        const found: string[] = [];
        const queue: string[] = [userId];
        while (queue.length > 0 && found.length < maxObjects) {
          const prefix = queue.shift()!;
          for (let offset = 0; ; offset += 1000) {
            const res = await call(`/storage/v1/object/list/${bucket}`, {
              method: 'POST',
              key: config.serviceRoleKey,
              bearer: config.serviceRoleKey,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
            });
            await expectOk(res.clone(), 'list files');
            const page = (await res.json()) as unknown;
            if (!Array.isArray(page)) break;
            for (const entry of page) {
              if (!isRecord(entry) || typeof entry.name !== 'string' || entry.name.includes('..')) continue;
              const path = `${prefix}/${entry.name}`;
              // Folders have no id in the Storage list response.
              if (entry.id === null || entry.id === undefined) queue.push(path);
              else found.push(path);
            }
            if (page.length < 1000) break;
          }
        }
        return found;
      },

      async removeObjects(bucket: string, paths: readonly string[]): Promise<void> {
        if (!BUCKET_RE.test(bucket)) throw new Error('Invalid bucket');
        for (let i = 0; i < paths.length; i += 500) {
          const res = await call(`/storage/v1/object/${bucket}`, {
            method: 'DELETE',
            key: config.serviceRoleKey,
            bearer: config.serviceRoleKey,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prefixes: paths.slice(i, i + 500) }),
          });
          await expectOk(res, 'delete files');
        }
      },

      async deleteAuthUser(userId: string): Promise<void> {
        if (!isUuid(userId)) throw new Error('Invalid user id');
        const res = await call(`/auth/v1/admin/users/${userId}`, {
          method: 'DELETE',
          key: config.serviceRoleKey,
          bearer: config.serviceRoleKey,
        });
        if (res.status === 404) {
          await res.text().catch(() => '');
          return;
        }
        await expectOk(res, 'delete the account');
      },
    },
  };
}

export type SupabaseRest = ReturnType<typeof createSupabaseRest>;
