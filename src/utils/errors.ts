/**
 * Only errors written for people are shown to them. Anything else (a database or network
 * failure) gets a plain fallback, so internal details never end up on screen.
 */
const USER_FACING = new Set(['ValidationError', 'NotFoundError', 'SessionError', 'EstimateInputError', 'AuthFlowError', 'AvatarError', 'ExportShareError']);

export function friendlyError(error: unknown, fallback: string): string {
  if (error instanceof Error && USER_FACING.has(error.name) && error.message.trim()) return error.message.trim().slice(0, 300);
  return fallback;
}
