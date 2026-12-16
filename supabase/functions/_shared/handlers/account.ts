/**
 * Account data rights:
 *   POST /functions/v1/export-data    — every row the user owns, as JSON (row-level security applies)
 *   POST /functions/v1/delete-account — permanently deletes the account, its data and its files
 */

import { HttpError, isRecord, jsonResponse, lastAuthenticatedAt, readJsonBody } from '../http.ts';
import { type BaseDeps, enforceRateLimit, handle } from './common.ts';

/** Tables included in a data export, in a readable order. */
export const EXPORT_TABLES = [
  'profiles',
  'nutrition_targets',
  'body_measurements',
  'routines',
  'workout_sessions',
  'exercises',
  'exercise_favorites',
  'diary_entries',
  'water_logs',
  'custom_foods',
  'food_favorites',
  'recipes',
] as const;

export const USER_BUCKETS = ['avatars', 'progress-photos', 'meal-photos'] as const;

/** Deleting an account requires signing in again within this window. */
export const REAUTH_WINDOW_SECONDS = 10 * 60;

export interface ExportDeps extends BaseDeps {
  selectAllAsUser(jwt: string, table: string): Promise<unknown[]>;
  now?: () => Date;
}

export interface DeleteAccountDeps extends BaseDeps {
  listUserObjects(bucket: string, userId: string): Promise<string[]>;
  removeObjects(bucket: string, paths: readonly string[]): Promise<void>;
  deleteAuthUser(userId: string): Promise<void>;
  now?: () => Date;
}

export function handleExportRequest(req: Request, deps: ExportDeps): Promise<Response> {
  return handle(req, deps, 'export_data', async ({ user, jwt }, cors) => {
    await enforceRateLimit(deps, user.id, { bucket: 'account:export', max: 10, windowSeconds: 3600 });
    const data: Record<string, unknown[]> = {};
    for (const table of EXPORT_TABLES) {
      const rows = await deps.selectAllAsUser(jwt, table);
      // The catalog is public; only the user's own custom exercises belong in their export.
      data[table] =
        table === 'exercises' ? rows.filter((r) => isRecord(r) && r.user_id === user.id) : rows;
    }
    const exportedAt = (deps.now?.() ?? new Date()).toISOString();
    return jsonResponse(
      {
        format: 'form-data-export',
        version: 1,
        exportedAt,
        account: { id: user.id, email: user.email, createdAt: user.createdAt, signInMethods: user.providers },
        data,
      },
      200,
      { ...cors, 'Content-Disposition': `attachment; filename="form-export-${exportedAt.slice(0, 10)}.json"` },
    );
  });
}

export function handleDeleteAccountRequest(req: Request, deps: DeleteAccountDeps): Promise<Response> {
  return handle(req, deps, 'delete_account', async ({ user, claims }, cors) => {
    const body = await readJsonBody(req, 512);
    if (!isRecord(body) || body.confirm !== 'DELETE') {
      throw new HttpError(400, 'confirmation_required', 'Confirm that you want to delete your account.');
    }
    await enforceRateLimit(deps, user.id, { bucket: 'account:delete', max: 5, windowSeconds: 3600 });

    const nowSeconds = Math.floor((deps.now?.() ?? new Date()).getTime() / 1000);
    const authenticatedAt = lastAuthenticatedAt(claims);
    if (authenticatedAt === null || nowSeconds - authenticatedAt > REAUTH_WINDOW_SECONDS) {
      throw new HttpError(403, 'reauthentication_required', 'For your security, sign in again before deleting your account.');
    }

    // Files first: if this fails the account still exists and the user can simply retry.
    for (const bucket of USER_BUCKETS) {
      const paths = await deps.listUserObjects(bucket, user.id);
      if (paths.some((p) => !p.startsWith(`${user.id}/`))) {
        throw new HttpError(500, 'internal_error', 'Unexpected file path.');
      }
      if (paths.length > 0) await deps.removeObjects(bucket, paths);
    }
    // Deleting the auth user cascades to every table that references it.
    await deps.deleteAuthUser(user.id);
    deps.logger?.info('account_deleted');
    return jsonResponse({ deleted: true }, 200, cors);
  });
}
