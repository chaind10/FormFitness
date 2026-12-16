/** A value that can be bound to a SQL parameter. Booleans are stored as 0/1. */
export type SqlParam = string | number | null;

export interface RunResult {
  changes: number;
}

/** Runs statements. Inside a transaction, the executor is bound to that transaction. */
export interface SqlExecutor {
  run(sql: string, params?: readonly SqlParam[]): Promise<RunResult>;
  all<T>(sql: string, params?: readonly SqlParam[]): Promise<T[]>;
  get<T>(sql: string, params?: readonly SqlParam[]): Promise<T | null>;
}

export interface SqlDatabase extends SqlExecutor {
  /** Executes one or more statements without parameters (schema changes). */
  exec(sql: string): Promise<void>;
  /**
   * Runs `fn` in a transaction. Statements are serialised, so no other query can interleave with
   * the transaction. If `fn` throws, every change is rolled back.
   */
  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** The minimal operations a platform driver provides. Not safe for concurrent use on its own. */
export interface RawSqlDriver {
  exec(sql: string): Promise<void>;
  run(sql: string, params: readonly SqlParam[]): Promise<RunResult>;
  all<T>(sql: string, params: readonly SqlParam[]): Promise<T[]>;
  close(): Promise<void>;
  /** Called after each committed write (web uses it to persist the in-memory database). */
  afterWrite?(): void;
}
