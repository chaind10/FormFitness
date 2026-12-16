// The inline build embeds the WebAssembly binary, so no extra asset needs to be served.
import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';

import { createDatabase } from '@/services/database/database';
import { migrateLocalDatabase } from '@/services/database/migrations';
import { createSqlJsDriver } from '@/services/database/sqljs-driver';
import type { SqlDatabase } from '@/services/database/types';

const NAME_RE = /^[a-z0-9-]{1,64}$/;
const IDB_NAME = 'form';
const IDB_STORE = 'databases';
const PERSIST_DELAY_MS = 400;

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(IDB_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB unavailable'));
  });
}

async function idbRequest<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await idb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, mode);
      const request = fn(tx.objectStore(IDB_STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB error'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB aborted'));
    });
  } finally {
    db.close();
  }
}

/**
 * Web: SQLite runs in memory via sql.js and is saved to IndexedDB shortly after each change and
 * when the page is hidden. Browser storage is not encrypted, so the app removes it on sign-out.
 */
export async function openLocalDatabase(name: string): Promise<SqlDatabase> {
  if (!NAME_RE.test(name)) throw new Error('Invalid database name.');
  const SQL = await initSqlJs();
  const saved = await idbRequest<unknown>('readonly', (s) => s.get(name)).catch(() => undefined);

  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  const persist = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (closed) return;
    const data = driver.export();
    void idbRequest('readwrite', (s) => s.put(data, name)).catch(() => undefined);
  };
  const driver = createSqlJsDriver(SQL, {
    data: saved instanceof Uint8Array ? saved : null,
    onChange: () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(persist, PERSIST_DELAY_MS);
    },
  });
  const onHide = () => {
    if (document.visibilityState === 'hidden' && timer) persist();
  };
  document.addEventListener('visibilitychange', onHide);

  const database = createDatabase({
    ...driver,
    async close() {
      document.removeEventListener('visibilitychange', onHide);
      if (timer) persist();
      closed = true;
      await driver.close();
    },
  });
  await migrateLocalDatabase(database);
  return database;
}

export async function deleteLocalDatabase(name: string): Promise<void> {
  await idbRequest('readwrite', (s) => s.delete(name)).catch(() => undefined);
}
