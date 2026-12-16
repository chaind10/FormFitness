import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

import { createDatabase } from '@/services/database/database';
import { createExpoSqliteDriver } from '@/services/database/expo-sqlite-driver';
import { migrateLocalDatabase } from '@/services/database/migrations';
import type { SqlDatabase } from '@/services/database/types';

const NAME_RE = /^[a-z0-9-]{1,64}$/;

function fileName(name: string): string {
  if (!NAME_RE.test(name)) throw new Error('Invalid database name.');
  return `${name}.db`;
}

function keyName(name: string): string {
  return `form.db-key.${name}`;
}

/** A random 256-bit key per database, stored only in the device keychain/keystore. */
async function databaseKey(name: string): Promise<string> {
  const existing = await SecureStore.getItemAsync(keyName(name));
  if (existing && /^[0-9a-f]{64}$/.test(existing)) return existing;
  const bytes = Crypto.getRandomBytes(32);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(keyName(name), hex, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
  return hex;
}

/**
 * Opens (and migrates) the on-device database. With the SQLCipher build (development and
 * production builds) the file is encrypted; the key never leaves the secure keystore.
 */
export async function openLocalDatabase(name: string): Promise<SqlDatabase> {
  const db = await SQLite.openDatabaseAsync(fileName(name));
  const key = await databaseKey(name);
  // Must be the first statement on the connection. A no-op on builds without SQLCipher.
  await db.execAsync(`PRAGMA key = "x'${key}'";`);
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const database = createDatabase(createExpoSqliteDriver(db));
  await migrateLocalDatabase(database);
  return database;
}

/** Permanently removes a database and its key from this device. */
export async function deleteLocalDatabase(name: string): Promise<void> {
  await SQLite.deleteDatabaseAsync(fileName(name)).catch(() => undefined);
  await SecureStore.deleteItemAsync(keyName(name)).catch(() => undefined);
}
