/**
 * Only errors written for people are shown to them. Anything else (a database or network
 * failure) gets a plain fallback, so internal details never end up on screen.
 */
const USER_FACING = new Set([
  'ValidationError',
  'NotFoundError',
  'SessionError',
  'EstimateInputError',
  'AuthFlowError',
  'AvatarError',
  'ExportShareError',
  'InputRangeError',
  'DataUnavailableError',
]);

/**
 * A value the person can fix (an amount out of range, a recipe with no ingredients). It is still a
 * RangeError for range checks, but unlike a programming RangeError its message is shown.
 */
export class InputRangeError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = 'InputRangeError';
  }
}

/** This device's data can't be opened or loaded; the message says what the person can do. */
export class DataUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataUnavailableError';
  }
}

export function friendlyError(error: unknown, fallback: string): string {
  if (error instanceof Error && USER_FACING.has(error.name) && error.message.trim()) return error.message.trim().slice(0, 300);
  return fallback;
}
