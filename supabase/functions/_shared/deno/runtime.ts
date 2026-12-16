/**
 * Deno-only wiring for Edge Functions. Reads configuration from the Edge Runtime environment.
 * SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are injected by Supabase;
 * USDA_API_KEY, OFF_USER_AGENT and ALLOWED_ORIGINS are set with `supabase secrets set`.
 */

import { createFoodService, type FoodCacheStore, parseCachedFoods } from '../food-service.ts';
import type { FoodItem } from '../food-model.ts';
import { consoleLogger, parseAllowedOrigins } from '../http.ts';
import type { BaseDeps } from '../handlers/common.ts';
import { createSupabaseRest, type SupabaseRest } from '../supabase-rest.ts';

const FOOD_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export function createRest(): SupabaseRest {
  return createSupabaseRest({
    url: requiredEnv('SUPABASE_URL'),
    anonKey: requiredEnv('SUPABASE_ANON_KEY'),
    serviceRoleKey: requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
    fetch: (input, init) => fetch(input, init),
  });
}

export function baseDeps(rest: SupabaseRest): BaseDeps {
  return {
    getUser: (jwt) => rest.getUser(jwt),
    rateLimit: (userId, bucket, max, windowSeconds) => rest.admin.consumeRateLimit(userId, bucket, max, windowSeconds),
    allowedOrigins: parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS')),
    logger: consoleLogger,
  };
}

export function createFoodCache(rest: SupabaseRest): FoodCacheStore {
  return {
    async get(ids) {
      return parseCachedFoods(await rest.admin.getCachedFoods(ids), FOOD_CACHE_MAX_AGE_MS);
    },
    async getByBarcode(barcodes) {
      return parseCachedFoods(await rest.admin.getCachedFoodsByBarcode(barcodes), FOOD_CACHE_MAX_AGE_MS)[0] ?? null;
    },
    async put(items: readonly FoodItem[]) {
      await rest.admin.putCachedFoods(
        items.map((item) => ({ id: item.id, source: item.source, barcode: item.barcode ?? null, item })),
      );
    },
  };
}

export function createFoods(rest: SupabaseRest) {
  return createFoodService({
    fetch: (input, init) => fetch(input, init),
    usdaApiKey: Deno.env.get('USDA_API_KEY') || undefined,
    offUserAgent: Deno.env.get('OFF_USER_AGENT') || 'FORM/1.0 (fitness app)',
    cache: createFoodCache(rest),
    logger: consoleLogger,
  });
}
