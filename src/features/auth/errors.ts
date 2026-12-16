/**
 * Maps Supabase Auth and network failures to messages written for people. Messages never reveal
 * whether an email address has an account (no account enumeration).
 */
export type AuthErrorKind =
  | 'cancelled'
  | 'network'
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'rate_limited'
  | 'weak_password'
  | 'same_password'
  | 'link_expired'
  | 'conflict'
  | 'reauthentication_required'
  | 'unavailable'
  | 'unknown';

export class AuthFlowError extends Error {
  readonly kind: AuthErrorKind;
  constructor(kind: AuthErrorKind, message: string) {
    super(message);
    this.name = 'AuthFlowError';
    this.kind = kind;
  }
}

const MESSAGES: Record<AuthErrorKind, string> = {
  cancelled: 'Sign-in was cancelled.',
  network: "We can't reach FORM right now. Check your connection and try again.",
  invalid_credentials: "That email and password don't match. Check them and try again.",
  email_not_confirmed: 'Please verify your email address first. We can send the link again.',
  rate_limited: 'Too many attempts. Please wait a minute and try again.',
  weak_password: 'Choose a stronger password: at least 10 characters with letters and numbers.',
  same_password: 'Your new password must be different from your current one.',
  link_expired: 'This link has expired or was already used. Please request a new one.',
  conflict: 'That sign-in method or email is already used by another account.',
  reauthentication_required: 'For your security, please confirm it’s you before continuing.',
  unavailable: "This option isn't available right now. Please try another way to sign in.",
  unknown: 'Something went wrong. Please try again.',
};

const CODE_KINDS: Record<string, AuthErrorKind> = {
  invalid_credentials: 'invalid_credentials',
  invalid_grant: 'invalid_credentials',
  email_not_confirmed: 'email_not_confirmed',
  over_request_rate_limit: 'rate_limited',
  over_email_send_rate_limit: 'rate_limited',
  over_sms_send_rate_limit: 'rate_limited',
  weak_password: 'weak_password',
  same_password: 'same_password',
  otp_expired: 'link_expired',
  flow_state_expired: 'link_expired',
  flow_state_not_found: 'link_expired',
  bad_code_verifier: 'link_expired',
  bad_oauth_callback: 'link_expired',
  identity_already_exists: 'conflict',
  email_exists: 'conflict',
  user_already_exists: 'conflict',
  reauthentication_needed: 'reauthentication_required',
  reauthentication_required: 'reauthentication_required',
  provider_disabled: 'unavailable',
  signup_disabled: 'unavailable',
  manual_linking_disabled: 'unavailable',
  email_provider_disabled: 'unavailable',
  oauth_provider_not_supported: 'unavailable',
};

export function authError(kind: AuthErrorKind, message?: string): AuthFlowError {
  return new AuthFlowError(kind, message ?? MESSAGES[kind]);
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined;
}

/** Normalises anything thrown during an auth flow. */
export function toAuthFlowError(error: unknown): AuthFlowError {
  if (error instanceof AuthFlowError) return error;
  const code = field(error, 'code');
  const status = field(error, 'status');
  const name = field(error, 'name');
  if (typeof code === 'string' && CODE_KINDS[code]) return authError(CODE_KINDS[code]);
  if (name === 'AuthRetryableFetchError' || status === 0 || (error instanceof TypeError && /fetch|network/i.test(error.message))) {
    return authError('network');
  }
  if (status === 429) return authError('rate_limited');
  if (status === 400 && typeof field(error, 'message') === 'string' && /invalid login credentials/i.test(String(field(error, 'message')))) {
    return authError('invalid_credentials');
  }
  return authError('unknown');
}

/** Errors returned in an OAuth / email-link redirect (`?error=…&error_code=…`). */
export function redirectError(params: { error?: string | null; error_code?: string | null }): AuthFlowError | null {
  if (!params.error && !params.error_code) return null;
  if (params.error === 'access_denied' && !params.error_code) return authError('cancelled');
  const kind = params.error_code ? CODE_KINDS[params.error_code] : undefined;
  return authError(kind ?? (params.error === 'access_denied' ? 'link_expired' : 'unknown'));
}
