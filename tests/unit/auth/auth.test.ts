import { AuthFlowError, redirectError, toAuthFlowError } from '@/features/auth/errors';
import {
  ChangePasswordSchema,
  DisplayNameSchema,
  EmailSchema,
  NewPasswordSchema,
  passwordStrength,
  PasswordSchema,
  SignUpSchema,
} from '@/features/auth/schemas';
import {
  changePassword,
  completeRedirect,
  redirectParams,
  requestPasswordReset,
  resendVerification,
  signInWithEmail,
  signOut,
  signUpWithEmail,
  unlinkProvider,
} from '@/features/auth/service';

const mockAuth = {
  signUp: jest.fn(),
  signInWithPassword: jest.fn(),
  resend: jest.fn(),
  resetPasswordForEmail: jest.fn(),
  updateUser: jest.fn(),
  exchangeCodeForSession: jest.fn(),
  getUserIdentities: jest.fn(),
  unlinkIdentity: jest.fn(),
  signOut: jest.fn(),
};

jest.mock('@/services/supabase/client', () => ({
  requireSupabase: () => ({ auth: mockAuth }),
  getSupabase: () => ({ auth: mockAuth }),
}));
jest.mock('@/services/storage/device-prefs', () => ({ setDevicePref: jest.fn(), getDevicePref: jest.fn(() => null) }));
jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn(), openAuthSessionAsync: jest.fn() }));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `form://${path}` }));
jest.mock('expo-apple-authentication', () => ({ isAvailableAsync: jest.fn(async () => false), signInAsync: jest.fn(), AppleAuthenticationScope: {} }));

const apiError = (code: string, status = 400, message = 'error') => Object.assign(new Error(message), { name: 'AuthApiError', code, status });

beforeEach(() => {
  for (const fn of Object.values(mockAuth)) fn.mockReset();
});

describe('auth error messages', () => {
  it.each([
    ['invalid_credentials', 'invalid_credentials'],
    ['invalid_grant', 'invalid_credentials'],
    ['email_not_confirmed', 'email_not_confirmed'],
    ['over_request_rate_limit', 'rate_limited'],
    ['over_email_send_rate_limit', 'rate_limited'],
    ['weak_password', 'weak_password'],
    ['same_password', 'same_password'],
    ['otp_expired', 'link_expired'],
    ['bad_code_verifier', 'link_expired'],
    ['identity_already_exists', 'conflict'],
    ['reauthentication_needed', 'reauthentication_required'],
    ['signup_disabled', 'unavailable'],
    ['something_new', 'unknown'],
  ])('maps %s to %s', (code, kind) => {
    expect(toAuthFlowError(apiError(code)).kind).toBe(kind);
  });

  it('recognises network failures and rate limits without a code', () => {
    expect(toAuthFlowError(Object.assign(new Error('x'), { name: 'AuthRetryableFetchError' })).kind).toBe('network');
    expect(toAuthFlowError(new TypeError('Network request failed')).kind).toBe('network');
    expect(toAuthFlowError({ status: 0 }).kind).toBe('network');
    expect(toAuthFlowError({ status: 429 }).kind).toBe('rate_limited');
    expect(toAuthFlowError({ status: 400, message: 'Invalid login credentials' }).kind).toBe('invalid_credentials');
  });

  it.each([null, undefined, 'boom', 42, {}, new Error('SELECT * FROM auth.users failed')])('never shows raw details for %p', (value) => {
    const e = toAuthFlowError(value);
    expect(e).toBeInstanceOf(AuthFlowError);
    expect(e.kind).toBe('unknown');
    expect(e.message).toBe('Something went wrong. Please try again.');
  });

  it('passes an AuthFlowError through unchanged', () => {
    const original = new AuthFlowError('cancelled', 'Sign-in was cancelled.');
    expect(toAuthFlowError(original)).toBe(original);
  });

  it('never says whether an account exists', () => {
    for (const code of ['invalid_credentials', 'user_not_found', 'email_not_confirmed']) {
      expect(toAuthFlowError(apiError(code)).message).not.toMatch(/no account|not found|doesn['’]t exist|not registered/i);
    }
  });

  it('reads errors from a redirect', () => {
    expect(redirectError({})).toBeNull();
    expect(redirectError({ error: 'access_denied' })?.kind).toBe('cancelled');
    expect(redirectError({ error: 'access_denied', error_code: 'otp_expired' })?.kind).toBe('link_expired');
    expect(redirectError({ error: 'server_error', error_code: 'something' })?.kind).toBe('unknown');
    expect(redirectError({ error_code: 'identity_already_exists' })?.kind).toBe('conflict');
  });
});

describe('auth input rules', () => {
  it('normalises email addresses', () => {
    expect(EmailSchema.parse('  Person@Example.COM ')).toBe('person@example.com');
  });

  it.each(['', '   ', 'not-an-email', 'a@b', '@example.com', 'person@', 'a b@example.com', `${'a'.repeat(250)}@example.com`, 'person@example.com\n'.repeat(2)])(
    'rejects the email %p',
    (value) => {
      expect(EmailSchema.safeParse(value).success).toBe(false);
    },
  );

  it.each([
    ['short1', false],
    ['onlyletters', false],
    ['1234567890', false],
    ['letters123', true],
    ['a1'.repeat(36), true],
    ['a1'.repeat(36) + 'x', false],
    ['пароль1234', false],
    ['correct horse 1', true],
  ])('password %p valid: %p', (value, ok) => {
    expect(PasswordSchema.safeParse(value).success).toBe(ok);
  });

  it('does not allow the email address as the password', () => {
    const result = SignUpSchema.safeParse({ displayName: 'Sam', email: 'sam12345@x.io', password: 'SAM12345@X.IO' });
    expect(result.success).toBe(false);
  });

  it.each(['Sam\u0000', 'Sam\u202egnp.exe', 'S\u200bam', 'Sa\u2066m', 'A\nB', 'A\u2028B', 'Sa\u0085m'])('rejects hidden characters in a name: %p', (name) => {
    expect(DisplayNameSchema.safeParse(name).success).toBe(false);
  });

  it('trims a byte-order mark at either end like other whitespace', () => {
    expect(DisplayNameSchema.parse('\ufeffSam\ufeff')).toBe('Sam');
  });

  it('accepts real names in any script and trims them', () => {
    for (const name of ['Zoë', '李小龙', 'Siobhán Ní Bhriain', "D'Angelo", 'José-María']) {
      expect(DisplayNameSchema.parse(` ${name} `)).toBe(name);
    }
    expect(DisplayNameSchema.safeParse('x'.repeat(51)).success).toBe(false);
  });

  it('requires matching new passwords and a change from the current one', () => {
    expect(NewPasswordSchema.safeParse({ password: 'letters123', confirm: 'letters124' }).success).toBe(false);
    expect(ChangePasswordSchema.safeParse({ current: 'letters123', password: 'letters123', confirm: 'letters123' }).success).toBe(false);
    expect(ChangePasswordSchema.safeParse({ current: 'old-pass-1', password: 'letters123', confirm: 'letters123' }).success).toBe(true);
  });

  it('rates password strength as guidance', () => {
    expect(passwordStrength('')).toEqual({ score: 0, label: '' });
    expect(passwordStrength('abc').label).toBe('Too short');
    expect(passwordStrength('abcdefghij').label).toBe('Weak');
    expect(passwordStrength('abcdefgh12').label).toBe('Good');
    expect(passwordStrength('abcdefgh12345678').label).toBe('Strong');
    expect(passwordStrength('Abcdefg1!x').label).toBe('Strong');
  });
});

describe('redirectParams', () => {
  it('reads both query and fragment parameters', () => {
    expect(redirectParams('form://auth/callback?code=abc123def&x=1#error=access_denied&error_code=otp_expired')).toEqual({
      code: 'abc123def',
      x: '1',
      error: 'access_denied',
      error_code: 'otp_expired',
    });
  });

  it.each(['', 'not a url', '::::', 'form://'])('returns nothing for %p', (url) => {
    expect(redirectParams(url)).toEqual({});
  });
});

describe('auth flows', () => {
  it('validates sign-up input before calling the server', async () => {
    await expect(signUpWithEmail({ displayName: 'Sam', email: 'nope', password: 'letters123' })).rejects.toThrow('Enter a valid email address.');
    expect(mockAuth.signUp).not.toHaveBeenCalled();
  });

  it('answers the same for a new and an existing address', async () => {
    mockAuth.signUp.mockResolvedValueOnce({ data: { session: null, user: {} }, error: null });
    await expect(signUpWithEmail({ displayName: 'Sam', email: 'new@example.com', password: 'letters123' })).resolves.toEqual({ needsVerification: true });
    mockAuth.signUp.mockResolvedValueOnce({ data: { session: null, user: null }, error: apiError('user_already_exists', 422) });
    await expect(signUpWithEmail({ displayName: 'Sam', email: 'taken@example.com', password: 'letters123' })).resolves.toEqual({ needsVerification: true });
    expect(mockAuth.signUp).toHaveBeenLastCalledWith(expect.objectContaining({ email: 'taken@example.com', options: expect.objectContaining({ emailRedirectTo: 'form://auth/callback' }) }));
  });

  it('turns a failed sign-in into a friendly error', async () => {
    mockAuth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: apiError('invalid_credentials') });
    await expect(signInWithEmail({ email: 'a@example.com', password: 'whatever' })).rejects.toMatchObject({ kind: 'invalid_credentials' });
  });

  it('hides whether an address exists when resending or resetting', async () => {
    mockAuth.resend.mockResolvedValueOnce({ error: apiError('user_not_found', 404) });
    await expect(resendVerification('ghost@example.com')).resolves.toBeUndefined();
    mockAuth.resetPasswordForEmail.mockResolvedValueOnce({ error: apiError('user_not_found', 404) });
    await expect(requestPasswordReset('ghost@example.com')).resolves.toBeUndefined();
    mockAuth.resetPasswordForEmail.mockResolvedValueOnce({ error: apiError('over_email_send_rate_limit', 429) });
    await expect(requestPasswordReset('ghost@example.com')).rejects.toMatchObject({ kind: 'rate_limited' });
  });

  it('only exchanges well-formed codes', async () => {
    await expect(completeRedirect({})).rejects.toMatchObject({ kind: 'link_expired' });
    await expect(completeRedirect({ code: 'short' })).rejects.toMatchObject({ kind: 'link_expired' });
    await expect(completeRedirect({ code: 'abc"><script>' })).rejects.toMatchObject({ kind: 'link_expired' });
    await expect(completeRedirect({ code: 'a'.repeat(513) })).rejects.toMatchObject({ kind: 'link_expired' });
    await expect(completeRedirect({ error: 'access_denied', code: 'valid-code-123' })).rejects.toMatchObject({ kind: 'cancelled' });
    expect(mockAuth.exchangeCodeForSession).not.toHaveBeenCalled();
    mockAuth.exchangeCodeForSession.mockResolvedValueOnce({ error: null });
    await expect(completeRedirect({ code: 'valid-code-123' })).resolves.toBeUndefined();
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith('valid-code-123');
  });

  it('checks the current password before changing it', async () => {
    mockAuth.signInWithPassword.mockResolvedValueOnce({ error: apiError('invalid_credentials') });
    await expect(changePassword('a@example.com', { current: 'wrong-pass1', password: 'letters123', confirm: 'letters123' })).rejects.toThrow('That password is incorrect.');
    expect(mockAuth.updateUser).not.toHaveBeenCalled();
  });

  it('refuses to remove the last way to sign in', async () => {
    mockAuth.getUserIdentities.mockResolvedValueOnce({ data: { identities: [{ provider: 'email' }] }, error: null });
    await expect(unlinkProvider({ provider: 'email' } as never)).rejects.toThrow(/Keep at least one way to sign in/);
    expect(mockAuth.unlinkIdentity).not.toHaveBeenCalled();
  });

  it('signs out of this device even when the server is unreachable', async () => {
    mockAuth.signOut.mockResolvedValueOnce({ error: new Error('offline') }).mockResolvedValueOnce({ error: null });
    await expect(signOut('global')).resolves.toBeUndefined();
    expect(mockAuth.signOut).toHaveBeenNthCalledWith(1, { scope: 'global' });
    expect(mockAuth.signOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
  });
});
