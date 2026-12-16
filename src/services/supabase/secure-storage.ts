/**
 * Session storage for Supabase Auth on iOS and Android.
 *
 * Sessions (access token, refresh token, user) are larger than what the keychain/keystore handles
 * comfortably in one entry, so values are split into chunks. Everything stays in the secure
 * enclave-backed store; nothing is written to plain files.
 */
import * as SecureStore from 'expo-secure-store';

const CHUNK_SIZE = 1800;
const MAX_CHUNKS = 64; // ~115 KB; a session is a few KB, so anything larger is corrupt.
const KEY_RE = /^[A-Za-z0-9._-]+$/;

const OPTIONS: SecureStore.SecureStoreOptions = {
  // Readable after the first unlock so tokens can refresh while the app is in the background.
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

function safeKey(key: string): string {
  if (!KEY_RE.test(key)) throw new Error('Invalid storage key.');
  return key;
}

async function chunkCount(key: string): Promise<number> {
  const raw = await SecureStore.getItemAsync(`${key}.n`, OPTIONS);
  // Strictly digits: anything else (a partial write, tampering) reads as no session.
  const n = raw !== null && /^\d{1,3}$/.test(raw) ? Number(raw) : 0;
  return n <= MAX_CHUNKS ? n : 0;
}

export const chunkedSecureStorage = {
  async getItem(rawKey: string): Promise<string | null> {
    const key = safeKey(rawKey);
    const n = await chunkCount(key);
    if (n === 0) return null;
    const parts: string[] = [];
    for (let i = 0; i < n; i++) {
      const part = await SecureStore.getItemAsync(`${key}.${i}`, OPTIONS);
      if (part === null) return null; // Interrupted write: treat as signed out rather than corrupt.
      parts.push(part);
    }
    return parts.join('');
  },

  async setItem(rawKey: string, value: string): Promise<void> {
    const key = safeKey(rawKey);
    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += CHUNK_SIZE) chunks.push(value.slice(i, i + CHUNK_SIZE));
    if (chunks.length > MAX_CHUNKS) throw new Error('Session is too large to store.');
    const previous = await chunkCount(key);
    for (let i = 0; i < chunks.length; i++) await SecureStore.setItemAsync(`${key}.${i}`, chunks[i]!, OPTIONS);
    await SecureStore.setItemAsync(`${key}.n`, String(chunks.length), OPTIONS);
    for (let i = chunks.length; i < previous; i++) await SecureStore.deleteItemAsync(`${key}.${i}`, OPTIONS);
  },

  async removeItem(rawKey: string): Promise<void> {
    const key = safeKey(rawKey);
    const n = await chunkCount(key);
    await SecureStore.deleteItemAsync(`${key}.n`, OPTIONS);
    for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(`${key}.${i}`, OPTIONS);
  },
};
