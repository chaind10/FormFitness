/**
 * Small, non-sensitive preferences that belong to this device rather than to an account
 * (the theme before sign-in, the last-used sign-in method hint). Never store secrets here: use
 * SecureStore for those. Reads are synchronous so the first frame already has the right theme.
 */
import { Storage } from 'expo-sqlite/kv-store';

const PREFIX = 'form.pref.';

export function getDevicePref(key: string): string | null {
  try {
    return Storage.getItemSync(PREFIX + key);
  } catch {
    return null;
  }
}

export function setDevicePref(key: string, value: string | null): void {
  try {
    if (value === null) Storage.removeItemSync(PREFIX + key);
    else Storage.setItemSync(PREFIX + key, value);
  } catch {
    // Preferences are best-effort; failing to persist one must never break the app.
  }
}
