import type { SqlDatabase } from '@/services/database/types';
import { createId } from '@/utils/ids';

/** Everything a repository needs. `now` and `createId` are injectable for tests. */
export interface RepoContext {
  db: SqlDatabase;
  userId: string;
  now: () => Date;
  createId: () => string;
}

export function createRepoContext(db: SqlDatabase, userId: string, overrides: Partial<RepoContext> = {}): RepoContext {
  return { db, userId, now: () => new Date(), createId, ...overrides };
}

/** Thrown for invalid input; `message` is written for the person using the app. */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} was not found.`);
    this.name = 'NotFoundError';
  }
}

/** Parses with a zod schema and turns the first issue into a friendly ValidationError. */
export function validate<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: { message: string }[] } } }, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ValidationError(result.error.issues[0]?.message ?? 'Please check your entry.');
  return result.data;
}
