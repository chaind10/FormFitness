/**
 * Social sign-in, account linking, email and password changes, account deletion and data export.
 * Every failure reaches the person as a plain AuthFlowError; raw server details never do.
 */
import { createHash } from 'node:crypto';

import { AuthFlowError } from '@/features/auth/errors';
import {
  changeEmail,
  deleteAccount,
  exportAccountData,
  isNativeAppleSignInAvailable,
  linkProvider,
  listIdentities,
  PENDING_NAME_PREF,
  reauthenticate,
  reauthenticateWithPassword,
  setNewPassword,
  signInWithProvider,
  signOut,
} from '@/features/auth/service';

const mockAuth = {
  signInWithPassword: jest.fn(),
  updateUser: jest.fn(),
  exchangeCodeForSession: jest.fn(),
  signInWithOAuth: jest.fn(),
  signInWithIdToken: jest.fn(),
  linkIdentity: jest.fn(),
  getUserIdentities: jest.fn(),
  signOut: jest.fn(),
};
const mockInvoke = jest.fn();
const mockSetPref = jest.fn();
const mockOpenAuthSession = jest.fn();
const mockApple = { isAvailableAsync: jest.fn(), signInAsync: jest.fn() };

jest.mock('@/services/supabase/client', () => ({
  requireSupabase: () => ({ auth: mockAuth, functions: { invoke: (name: string, options: unknown) => mockInvoke(name, options) } }),
  getSupabase: () => null,
}));
jest.mock('@/services/storage/device-prefs', () => ({ setDevicePref: (k: string, v: unknown) => mockSetPref(k, v), getDevicePref: () => null }));
jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn(), openAuthSessionAsync: (url: string, redirect: string) => mockOpenAuthSession(url, redirect) }));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `form://${path}` }));
jest.mock('expo-apple-authentication', () => ({
  isAvailableAsync: () => mockApple.isAvailableAsync(),
  signInAsync: (options: unknown) => mockApple.signInAsync(options),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));

const CODE = 'abcdefghijklmnop1234';
const apiError = (code: string, status = 400) => Object.assign(new Error('raw server detail'), { name: 'AuthApiError', code, status });
const fnError = (status: number, body: unknown) => ({ data: null, error: { name: 'FunctionsHttpError', message: 'x', context: new Response(JSON.stringify(body), { status }) } });

async function failure(promise: Promise<unknown>): Promise<AuthFlowError> {
  const e = await promise.then(
    () => null,
    (error: unknown) => error,
  );
  expect(e).toBeInstanceOf(AuthFlowError);
  return e as AuthFlowError;
}

beforeEach(() => {
  for (const fn of Object.values(mockAuth)) fn.mockReset();
  mockAuth.exchangeCodeForSession.mockResolvedValue({ data: {}, error: null });
  mockAuth.signInWithOAuth.mockResolvedValue({ data: { url: 'https://auth.example/authorize' }, error: null });
  mockAuth.signInWithIdToken.mockResolvedValue({ data: {}, error: null });
  mockAuth.linkIdentity.mockResolvedValue({ data: { url: 'https://auth.example/link' }, error: null });
  mockAuth.updateUser.mockResolvedValue({ data: {}, error: null });
  mockAuth.signInWithPassword.mockResolvedValue({ data: {}, error: null });
  mockAuth.signOut.mockResolvedValue({ error: null });
  mockOpenAuthSession.mockResolvedValue({ type: 'success', url: `form://auth/callback?code=${CODE}` });
  mockApple.isAvailableAsync.mockResolvedValue(false);
});

describe('Google sign-in', () => {
  it('opens a secure auth session and finishes with the returned code', async () => {
    await signInWithProvider('google');
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: 'form://auth/callback', skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    expect(mockOpenAuthSession).toHaveBeenCalledWith('https://auth.example/authorize', 'form://auth/callback');
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith(CODE);
  });

  it.each(['cancel', 'dismiss', 'locked'])('reports a %s auth session as cancelled', async (type) => {
    mockOpenAuthSession.mockResolvedValue({ type });
    expect((await failure(signInWithProvider('google'))).kind).toBe('cancelled');
    expect(mockAuth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('refuses a return to anything but our own callback', async () => {
    mockOpenAuthSession.mockResolvedValue({ type: 'success', url: `https://evil.example/auth/callback?code=${CODE}` });
    expect((await failure(signInWithProvider('google'))).kind).toBe('unknown');
    expect(mockAuth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('reports an error sent back by the provider', async () => {
    mockOpenAuthSession.mockResolvedValue({ type: 'success', url: 'form://auth/callback?error=access_denied' });
    expect((await failure(signInWithProvider('google'))).kind).toBe('cancelled');
  });

  it('reports an expired or malformed code as an expired link', async () => {
    mockOpenAuthSession.mockResolvedValue({ type: 'success', url: 'form://auth/callback?code=x' });
    expect((await failure(signInWithProvider('google'))).kind).toBe('link_expired');
  });

  it('turns a server refusal into a plain message', async () => {
    mockAuth.signInWithOAuth.mockResolvedValue({ data: { url: null }, error: apiError('signup_disabled', 422) });
    const e = await failure(signInWithProvider('google'));
    expect(e.kind).toBe('unavailable');
    expect(e.message).not.toContain('raw server detail');
  });
});

describe('Sign in with Apple', () => {
  beforeEach(() => mockApple.isAvailableAsync.mockResolvedValue(true));

  it('sends Apple a hash of a fresh nonce and Supabase the nonce itself', async () => {
    mockApple.signInAsync.mockResolvedValue({ identityToken: 'apple.jwt', fullName: null });
    await signInWithProvider('apple');
    const { nonce: hashed } = mockApple.signInAsync.mock.calls[0][0] as { nonce: string };
    const { nonce: raw, token, provider } = mockAuth.signInWithIdToken.mock.calls[0][0] as { nonce: string; token: string; provider: string };
    expect(provider).toBe('apple');
    expect(token).toBe('apple.jwt');
    expect(raw).toMatch(/^[0-9a-f]{64}$/);
    expect(hashed).toBe(createHash('sha256').update(raw).digest('hex'));
    expect(mockOpenAuthSession).not.toHaveBeenCalled();
  });

  it('uses a different nonce every time', async () => {
    mockApple.signInAsync.mockResolvedValue({ identityToken: 'apple.jwt', fullName: null });
    await signInWithProvider('apple');
    await signInWithProvider('apple');
    const [a, b] = mockAuth.signInWithIdToken.mock.calls.map(([o]) => (o as { nonce: string }).nonce);
    expect(a).not.toBe(b);
  });

  it('keeps the name Apple shares once, as plain text', async () => {
    mockApple.signInAsync.mockResolvedValue({ identityToken: 'apple.jwt', fullName: { givenName: 'Ana\u202e', familyName: 'García' } });
    await signInWithProvider('apple');
    expect(mockSetPref).toHaveBeenCalledWith(PENDING_NAME_PREF, 'Ana García');
  });

  it('stores nothing when Apple shares no name', async () => {
    mockApple.signInAsync.mockResolvedValue({ identityToken: 'apple.jwt', fullName: { givenName: null, familyName: null } });
    await signInWithProvider('apple');
    expect(mockSetPref).not.toHaveBeenCalled();
  });

  it('reports cancelling the Apple sheet as cancelled', async () => {
    mockApple.signInAsync.mockRejectedValue(Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' }));
    expect((await failure(signInWithProvider('apple'))).kind).toBe('cancelled');
  });

  it('refuses a credential without an identity token', async () => {
    mockApple.signInAsync.mockResolvedValue({ identityToken: null, fullName: null });
    expect((await failure(signInWithProvider('apple'))).kind).toBe('unknown');
    expect(mockAuth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('falls back to the web flow where native sign-in is missing', async () => {
    mockApple.isAvailableAsync.mockResolvedValue(false);
    await signInWithProvider('apple');
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledWith(expect.objectContaining({ provider: 'apple', options: expect.objectContaining({ queryParams: undefined }) }));
  });

  it('treats an availability check that throws as unavailable', async () => {
    mockApple.isAvailableAsync.mockRejectedValue(new Error('module missing'));
    expect(await isNativeAppleSignInAvailable()).toBe(false);
  });
});

describe('linked sign-in methods', () => {
  it('lists identities', async () => {
    mockAuth.getUserIdentities.mockResolvedValue({ data: { identities: [{ id: 'a' }] }, error: null });
    expect(await listIdentities()).toEqual([{ id: 'a' }]);
  });

  it('links a provider through the secure auth session', async () => {
    await linkProvider('google');
    expect(mockAuth.linkIdentity).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: 'form://auth/callback', skipBrowserRedirect: true } });
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith(CODE);
  });

  it('reports a provider already used by another account plainly', async () => {
    mockAuth.linkIdentity.mockResolvedValue({ data: { url: null }, error: apiError('identity_already_exists', 422) });
    expect((await failure(linkProvider('google'))).kind).toBe('conflict');
  });
});

describe('passwords and email', () => {
  it('validates a new password before contacting the server', async () => {
    await failure(setNewPassword({ password: 'short', confirm: 'short' } as never));
    expect(mockAuth.updateUser).not.toHaveBeenCalled();
  });

  it('sets a new password after a recovery link', async () => {
    await setNewPassword({ password: 'correct horse 42', confirm: 'correct horse 42' } as never);
    expect(mockAuth.updateUser).toHaveBeenCalledWith({ password: 'correct horse 42' });
  });

  it('reports a reused password plainly', async () => {
    mockAuth.updateUser.mockResolvedValue({ data: null, error: apiError('same_password', 422) });
    expect((await failure(setNewPassword({ password: 'correct horse 42', confirm: 'correct horse 42' } as never))).kind).toBe('same_password');
  });

  it('says a wrong current password is incorrect', async () => {
    mockAuth.signInWithPassword.mockResolvedValue({ data: null, error: apiError('invalid_credentials') });
    const e = await failure(reauthenticateWithPassword('sam@example.com', 'wrong password'));
    expect(e.message).toBe('That password is incorrect.');
  });

  it('confirms presence with a password or a provider', async () => {
    await reauthenticate({ kind: 'password', email: 'sam@example.com', password: 'secret password 1' });
    expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({ email: 'sam@example.com', password: 'secret password 1' });
    await reauthenticate({ kind: 'provider', provider: 'google' });
    expect(mockAuth.signInWithOAuth).toHaveBeenCalled();
  });

  it('starts a secure email change with a redirect back to the app', async () => {
    await changeEmail('  New@Example.com ');
    expect(mockAuth.updateUser).toHaveBeenCalledWith({ email: 'new@example.com' }, { emailRedirectTo: 'form://auth/callback' });
  });

  it.each(['', 'not an email', 'a@b', `${'a'.repeat(250)}@example.com`])('refuses the address %p before contacting the server', async (email) => {
    await failure(changeEmail(email));
    expect(mockAuth.updateUser).not.toHaveBeenCalled();
  });
});

describe('signOut', () => {
  it('signs out everywhere when asked', async () => {
    await signOut('global');
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'global' });
  });

  it('still signs this device out when signing out everywhere fails', async () => {
    mockAuth.signOut.mockResolvedValueOnce({ error: apiError('unexpected_failure', 500) });
    await signOut('global');
    expect(mockAuth.signOut.mock.calls).toEqual([[{ scope: 'global' }], [{ scope: 'local' }]]);
  });
});

describe('deleteAccount', () => {
  it('asks the server to delete with an explicit confirmation', async () => {
    mockInvoke.mockResolvedValue({ data: { deleted: true }, error: null });
    await deleteAccount();
    expect(mockInvoke).toHaveBeenCalledWith('delete-account', { body: { confirm: 'DELETE' } });
  });

  it.each([
    [fnError(401, { error: { code: 'reauthentication_required' } }), 'reauthentication_required'],
    [fnError(429, { error: { code: 'rate_limited' } }), 'rate_limited'],
    [{ data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send a request' } }, 'network'],
    [fnError(500, { error: { code: 'internal', message: 'stack trace here' } }), 'unknown'],
    [{ data: null, error: { name: 'FunctionsHttpError', context: new Response('not json', { status: 500 }) } }, 'unknown'],
  ])('reports a failure as %#', async (reply, kind) => {
    mockInvoke.mockResolvedValue(reply);
    const e = await failure(deleteAccount());
    expect(e.kind).toBe(kind);
    expect(e.message).not.toContain('stack trace');
  });

  it('says nothing was removed when deletion fails', async () => {
    mockInvoke.mockResolvedValue(fnError(500, {}));
    expect((await failure(deleteAccount())).message).toBe("We couldn't delete your account. Nothing was removed. Please try again.");
  });
});

describe('exportAccountData', () => {
  it('returns the export', async () => {
    mockInvoke.mockResolvedValue({ data: { profile: {} }, error: null });
    expect(await exportAccountData()).toEqual({ profile: {} });
    expect(mockInvoke).toHaveBeenCalledWith('export-data', { body: {} });
  });

  it.each([
    [{ data: null, error: { name: 'FunctionsFetchError', message: 'offline' } }, 'network'],
    [fnError(429, { error: { code: 'rate_limited' } }), 'rate_limited'],
    [fnError(500, {}), 'unknown'],
  ])('reports a failure as %#', async (reply, kind) => {
    mockInvoke.mockResolvedValue(reply);
    expect((await failure(exportAccountData())).kind).toBe(kind);
  });
});
