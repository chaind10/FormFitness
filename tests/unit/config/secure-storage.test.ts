import * as SecureStore from 'expo-secure-store';

import { chunkedSecureStorage } from '@/services/supabase/secure-storage';

const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;
const KEY = 'sb-project-auth-token';

beforeEach(() => store.clear());

describe('chunkedSecureStorage', () => {
  it('round-trips a small value', async () => {
    await chunkedSecureStorage.setItem(KEY, '{"access_token":"a"}');
    expect(await chunkedSecureStorage.getItem(KEY)).toBe('{"access_token":"a"}');
    expect(store.get(`${KEY}.n`)).toBe('1');
  });

  it('splits a large session into chunks and joins it back exactly', async () => {
    const value = 'é🙂x'.repeat(3000);
    await chunkedSecureStorage.setItem(KEY, value);
    expect(Number(store.get(`${KEY}.n`))).toBeGreaterThan(1);
    expect(await chunkedSecureStorage.getItem(KEY)).toBe(value);
  });

  it('removes leftover chunks when the session shrinks', async () => {
    await chunkedSecureStorage.setItem(KEY, 'x'.repeat(10_000));
    await chunkedSecureStorage.setItem(KEY, 'short');
    expect([...store.keys()].filter((k) => k.startsWith(`${KEY}.`)).sort()).toEqual([`${KEY}.0`, `${KEY}.n`]);
    expect(await chunkedSecureStorage.getItem(KEY)).toBe('short');
  });

  it('stores an empty value as signed out', async () => {
    await chunkedSecureStorage.setItem(KEY, '');
    expect(await chunkedSecureStorage.getItem(KEY)).toBeNull();
  });

  it('treats an interrupted write as signed out rather than returning half a token', async () => {
    await chunkedSecureStorage.setItem(KEY, 'x'.repeat(5000));
    store.delete(`${KEY}.1`);
    expect(await chunkedSecureStorage.getItem(KEY)).toBeNull();
  });

  it.each(['-1', '65', '1e3', 'abc', '2.5', ''])('ignores a tampered chunk count %p', async (n) => {
    store.set(`${KEY}.n`, n);
    store.set(`${KEY}.0`, 'x');
    expect(await chunkedSecureStorage.getItem(KEY)).toBeNull();
  });

  it('refuses a value too large to be a real session', async () => {
    await expect(chunkedSecureStorage.setItem(KEY, 'x'.repeat(1800 * 64 + 1))).rejects.toThrow('Session is too large to store.');
    expect(store.size).toBe(0);
  });

  it.each(['../etc', 'a/b', 'key with space', '', 'ключ', 'a\u0000b'])('refuses the key %p', async (key) => {
    await expect(chunkedSecureStorage.getItem(key)).rejects.toThrow('Invalid storage key.');
    await expect(chunkedSecureStorage.setItem(key, 'x')).rejects.toThrow('Invalid storage key.');
    await expect(chunkedSecureStorage.removeItem(key)).rejects.toThrow('Invalid storage key.');
  });

  it('removes every chunk on sign-out', async () => {
    await chunkedSecureStorage.setItem(KEY, 'x'.repeat(5000));
    await chunkedSecureStorage.removeItem(KEY);
    expect(store.size).toBe(0);
    expect(await chunkedSecureStorage.getItem(KEY)).toBeNull();
  });

  it('only stores secrets with device-only keychain access', async () => {
    await chunkedSecureStorage.setItem(KEY, 'x');
    for (const call of (SecureStore.setItemAsync as jest.Mock).mock.calls) {
      expect(call[2]).toEqual({ keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
    }
  });
});
