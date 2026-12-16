/**
 * Authentication flows on top of Supabase Auth.
 *
 * - Email/password with verification, PKCE OAuth (Google, Apple on Android/web), native Sign in
 *   with Apple on iOS (hashed nonce), password reset by email link, identity linking.
 * - Every failure becomes an AuthFlowError with a human message; cancelling is never an error the
 *   person has to read.
 */
import type { Provider, UserIdentity } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { authError, redirectError, toAuthFlowError } from '@/features/auth/errors';
import {
  ChangePasswordSchema,
  EmailSchema,
  NewPasswordSchema,
  ResetRequestSchema,
  SignInSchema,
  SignUpSchema,
  type ChangePasswordInput,
  type NewPasswordInput,
  type SignInInput,
  type SignUpInput,
} from '@/features/auth/schemas';
import { setDevicePref } from '@/services/storage/device-prefs';
import { requireSupabase } from '@/services/supabase/client';
import { stripUnsafeText } from '@/utils/text';

export type SocialProvider = 'google' | 'apple';
export type RedirectPath = 'auth/callback' | 'auth/reset-password';

/** Display name Apple shares only on the very first sign-in; applied to the profile once loaded. */
export const PENDING_NAME_PREF = 'pending-display-name';

WebBrowser.maybeCompleteAuthSession();

export function redirectUrl(path: RedirectPath): string {
  return Linking.createURL(path);
}

function firstIssue(result: { success: boolean; error?: { issues: { message: string }[] } }): string {
  return result.error?.issues[0]?.message ?? 'Please check your details.';
}

function parse<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: { message: string }[] } } }, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw authError('unknown', firstIssue(result));
  return result.data;
}

/** Reads query and fragment parameters from a redirect URL. */
export function redirectParams(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const parsed = new URL(url);
    parsed.searchParams.forEach((v, k) => (out[k] = v));
    const hash = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
    new URLSearchParams(hash).forEach((v, k) => (out[k] = v));
  } catch {
    // Malformed URL: no parameters.
  }
  return out;
}

const CODE_RE = /^[A-Za-z0-9._~-]{8,512}$/;

/** Completes a PKCE redirect (OAuth, email confirmation, recovery) by exchanging its code. */
export async function completeRedirect(params: Record<string, string | undefined>): Promise<void> {
  const failure = redirectError({ error: params.error ?? null, error_code: params.error_code ?? null });
  if (failure) throw failure;
  const code = params.code;
  if (!code || !CODE_RE.test(code)) throw authError('link_expired');
  const { error } = await requireSupabase().auth.exchangeCodeForSession(code);
  if (error) throw toAuthFlowError(error);
}

export async function signUpWithEmail(input: SignUpInput): Promise<{ needsVerification: boolean }> {
  const valid = parse(SignUpSchema, input);
  try {
    const { data, error } = await requireSupabase().auth.signUp({
      email: valid.email,
      password: valid.password,
      options: { emailRedirectTo: redirectUrl('auth/callback'), data: { display_name: valid.displayName } },
    });
    if (error) throw error;
    // For an existing address Supabase answers exactly like a new sign-up (no session, no
    // identities) so nobody can probe which emails have accounts. We show the same message.
    return { needsVerification: !data.session };
  } catch (error) {
    const flow = toAuthFlowError(error);
    // If a project ever turns email confirmation off, Supabase reports an existing address
    // directly. Answer exactly as for a new sign-up, so the form still can't reveal accounts.
    if (flow.kind === 'conflict') return { needsVerification: true };
    throw flow;
  }
}

export async function signInWithEmail(input: SignInInput): Promise<void> {
  const valid = parse(SignInSchema, input);
  try {
    const { error } = await requireSupabase().auth.signInWithPassword({ email: valid.email, password: valid.password });
    if (error) throw error;
  } catch (error) {
    throw toAuthFlowError(error);
  }
}

export async function resendVerification(email: string): Promise<void> {
  const valid = parse(EmailSchema, email);
  try {
    const { error } = await requireSupabase().auth.resend({ type: 'signup', email: valid, options: { emailRedirectTo: redirectUrl('auth/callback') } });
    if (error) throw error;
  } catch (error) {
    const flow = toAuthFlowError(error);
    if (flow.kind === 'network' || flow.kind === 'rate_limited') throw flow;
    // Any other answer is not shown, so the response never reveals whether an account exists.
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { email: valid } = parse(ResetRequestSchema, { email });
  try {
    const { error } = await requireSupabase().auth.resetPasswordForEmail(valid, { redirectTo: redirectUrl('auth/reset-password') });
    if (error) throw error;
  } catch (error) {
    const flow = toAuthFlowError(error);
    if (flow.kind === 'network' || flow.kind === 'rate_limited') throw flow;
  }
}

/** Sets a new password after following a recovery link (the link created a short session). */
export async function setNewPassword(input: NewPasswordInput): Promise<void> {
  const valid = parse(NewPasswordSchema, input);
  try {
    const { error } = await requireSupabase().auth.updateUser({ password: valid.password });
    if (error) throw error;
  } catch (error) {
    throw toAuthFlowError(error);
  }
}

/** Re-checks the current password (which also refreshes the sign-in time), then changes it. */
export async function changePassword(email: string, input: ChangePasswordInput): Promise<void> {
  const valid = parse(ChangePasswordSchema, input);
  await reauthenticateWithPassword(email, valid.current);
  try {
    const { error } = await requireSupabase().auth.updateUser({ password: valid.password });
    if (error) throw error;
  } catch (error) {
    throw toAuthFlowError(error);
  }
}

export async function reauthenticateWithPassword(email: string, password: string): Promise<void> {
  try {
    const { error } = await requireSupabase().auth.signInWithPassword({ email, password });
    if (error) throw error;
  } catch (error) {
    const flow = toAuthFlowError(error);
    if (flow.kind === 'invalid_credentials') throw authError('invalid_credentials', 'That password is incorrect.');
    throw flow;
  }
}

/** Starts a secure email change; Supabase emails both the old and the new address. */
export async function changeEmail(newEmail: string): Promise<void> {
  const valid = parse(EmailSchema, newEmail);
  try {
    const { error } = await requireSupabase().auth.updateUser({ email: valid }, { emailRedirectTo: redirectUrl('auth/callback') });
    if (error) throw error;
  } catch (error) {
    throw toAuthFlowError(error);
  }
}

async function runBrowserFlow(url: string): Promise<void> {
  const redirectTo = redirectUrl('auth/callback');
  const result = await WebBrowser.openAuthSessionAsync(url, redirectTo);
  if (result.type !== 'success') throw authError('cancelled');
  // Only a return to our own callback can complete the sign-in.
  if (!result.url.startsWith(redirectTo)) throw authError('unknown');
  await completeRedirect(redirectParams(result.url));
}

async function signInWithOAuth(provider: Provider): Promise<void> {
  const sb = requireSupabase();
  const redirectTo = redirectUrl('auth/callback');
  const { data, error } = await sb.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      // On the web the page navigates to the provider; on devices we open a secure auth session.
      skipBrowserRedirect: Platform.OS !== 'web',
      queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
    },
  });
  if (error) throw toAuthFlowError(error);
  if (Platform.OS !== 'web') await runBrowserFlow(data.url);
}

function randomNonce(): string {
  return Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function signInWithAppleNative(): Promise<void> {
  const rawNonce = randomNonce();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw authError('cancelled');
    throw toAuthFlowError(error);
  }
  if (!credential.identityToken) throw authError('unknown');
  const { error } = await requireSupabase().auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
  if (error) throw toAuthFlowError(error);
  // Apple shares the name only on the first sign-in; keep it (as plain text) for the profile.
  const name = stripUnsafeText([credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ')).slice(0, 50).trim();
  if (name) setDevicePref(PENDING_NAME_PREF, name);
}

export async function isNativeAppleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function signInWithProvider(provider: SocialProvider): Promise<void> {
  try {
    if (provider === 'apple' && (await isNativeAppleSignInAvailable())) await signInWithAppleNative();
    else await signInWithOAuth(provider);
  } catch (error) {
    throw toAuthFlowError(error);
  }
}

export async function listIdentities(): Promise<UserIdentity[]> {
  const { data, error } = await requireSupabase().auth.getUserIdentities();
  if (error) throw toAuthFlowError(error);
  return data.identities;
}

export async function linkProvider(provider: SocialProvider): Promise<void> {
  const sb = requireSupabase();
  const { data, error } = await sb.auth.linkIdentity({
    provider,
    options: { redirectTo: redirectUrl('auth/callback'), skipBrowserRedirect: Platform.OS !== 'web' },
  });
  if (error) throw toAuthFlowError(error);
  if (Platform.OS !== 'web' && data.url) await runBrowserFlow(data.url);
}

export async function unlinkProvider(identity: UserIdentity): Promise<void> {
  const identities = await listIdentities();
  if (identities.length < 2) throw authError('unknown', 'Keep at least one way to sign in. Add another method before removing this one.');
  const { error } = await requireSupabase().auth.unlinkIdentity(identity);
  if (error) throw toAuthFlowError(error);
}

/** Proves the person is present again (required before deleting the account). */
export async function reauthenticate(method: { kind: 'password'; email: string; password: string } | { kind: 'provider'; provider: SocialProvider }): Promise<void> {
  if (method.kind === 'password') await reauthenticateWithPassword(method.email, method.password);
  else await signInWithProvider(method.provider);
}

export async function signOut(scope: 'local' | 'global' = 'local'): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb.auth.signOut({ scope });
  // Signing out of this device must never depend on the network.
  if (error) await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
}

async function functionErrorCode(error: unknown): Promise<string | null> {
  const context = (error as { context?: unknown }).context;
  if (context instanceof Response) {
    try {
      const body = (await context.clone().json()) as { error?: { code?: unknown } };
      return typeof body.error?.code === 'string' ? body.error.code : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Permanently deletes the account and all its data on the server. */
export async function deleteAccount(): Promise<void> {
  const { error } = await requireSupabase().functions.invoke('delete-account', { body: { confirm: 'DELETE' } });
  if (!error) return;
  const code = await functionErrorCode(error);
  if (code === 'reauthentication_required') throw authError('reauthentication_required');
  if (code === 'rate_limited') throw authError('rate_limited');
  if ((error as { name?: string }).name === 'FunctionsFetchError') throw authError('network');
  throw authError('unknown', "We couldn't delete your account. Nothing was removed. Please try again.");
}

/** Everything stored about the person, as JSON (GDPR/CCPA data portability). */
export async function exportAccountData(): Promise<unknown> {
  const { data, error } = await requireSupabase().functions.invoke('export-data', { body: {} });
  if (!error) return data;
  if ((error as { name?: string }).name === 'FunctionsFetchError') throw authError('network');
  const code = await functionErrorCode(error);
  if (code === 'rate_limited') throw authError('rate_limited');
  throw authError('unknown', "We couldn't prepare your export. Please try again.");
}
