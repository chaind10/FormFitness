/** POST /functions/v1/foods — search, barcode lookup and details for provider foods. */

import { FOOD_ID_RE, type FoodService } from '../food-service.ts';
import { cleanText, HttpError, isRecord, jsonResponse, readJsonBody } from '../http.ts';
import { type BaseDeps, enforceRateLimit, handle, type RateLimitRule } from './common.ts';

export interface FoodsDeps extends BaseDeps {
  foods: FoodService;
}

export type FoodsRequest =
  | { action: 'search'; query: string; page: number }
  | { action: 'barcode'; barcode: string }
  | { action: 'details'; id: string };

export const FOODS_LIMITS = {
  maxBodyBytes: 2048,
  minQuery: 2,
  maxQuery: 80,
  maxPage: 10,
  maxBarcode: 32,
} as const;

export const FOODS_RATE_LIMITS: Record<FoodsRequest['action'], RateLimitRule> = {
  search: { bucket: 'foods:search', max: 60, windowSeconds: 60 },
  barcode: { bucket: 'foods:barcode', max: 30, windowSeconds: 60 },
  details: { bucket: 'foods:details', max: 60, windowSeconds: 60 },
};

export function parseFoodsRequest(body: unknown): FoodsRequest {
  if (!isRecord(body)) throw new HttpError(400, 'invalid_request', 'Invalid request.');
  switch (body.action) {
    case 'search': {
      if (typeof body.query !== 'string') throw new HttpError(400, 'invalid_query', 'Enter a food to search for.');
      const query = cleanText(body.query);
      if (query.length < FOODS_LIMITS.minQuery) throw new HttpError(400, 'invalid_query', 'Type at least 2 characters.');
      if (query.length > FOODS_LIMITS.maxQuery) throw new HttpError(400, 'invalid_query', 'That search is too long.');
      const page = body.page === undefined ? 1 : body.page;
      if (typeof page !== 'number' || !Number.isInteger(page) || page < 1 || page > FOODS_LIMITS.maxPage) {
        throw new HttpError(400, 'invalid_page', 'Invalid page.');
      }
      return { action: 'search', query, page };
    }
    case 'barcode': {
      if (typeof body.barcode !== 'string' || body.barcode.length > FOODS_LIMITS.maxBarcode) {
        throw new HttpError(400, 'invalid_barcode', 'That barcode is not valid.');
      }
      return { action: 'barcode', barcode: body.barcode };
    }
    case 'details': {
      if (typeof body.id !== 'string' || !FOOD_ID_RE.test(body.id)) {
        throw new HttpError(400, 'invalid_food_id', 'That food id is not valid.');
      }
      return { action: 'details', id: body.id };
    }
    default:
      throw new HttpError(400, 'invalid_action', 'Unknown action.');
  }
}

export function handleFoodsRequest(req: Request, deps: FoodsDeps): Promise<Response> {
  return handle(req, deps, 'foods', async ({ user }, cors) => {
    const request = parseFoodsRequest(await readJsonBody(req, FOODS_LIMITS.maxBodyBytes));
    await enforceRateLimit(deps, user.id, FOODS_RATE_LIMITS[request.action]);

    switch (request.action) {
      case 'search': {
        const result = await deps.foods.search(request.query, { page: request.page });
        return jsonResponse(result, 200, cors);
      }
      case 'barcode': {
        const item = await deps.foods.barcode(request.barcode);
        if (!item) throw new HttpError(404, 'not_found', 'We could not find that product. You can add it as a custom food.');
        return jsonResponse({ item }, 200, cors);
      }
      case 'details': {
        const item = await deps.foods.details(request.id);
        if (!item) throw new HttpError(404, 'not_found', 'That food is no longer available.');
        return jsonResponse({ item }, 200, cors);
      }
    }
  });
}
