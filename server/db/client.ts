import pg from 'pg';
import { runMigrations } from './migrate.ts';

export interface QueryResultLike<T> {
  rows: T[];
}

export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: readonly unknown[]): Promise<QueryResultLike<T>>;
}

export type DbExecutor = Queryable;

export interface TestDbHandle extends Queryable {
  exec?(sql: string): Promise<unknown>;
  transaction?<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close?(): Promise<void>;
}

let pool: pg.Pool | null = null;
let injected: TestDbHandle | null = null;
let initPromise: Promise<void> | null = null;

/** App-wide advisory lock: concurrent cold starts must not run migrations in parallel. */
const MIGRATION_LOCK_KEY = 814220351;

function resolvePgConnectionString(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const host = process.env.SUPABASE_DB_HOST;
  const user = process.env.SUPABASE_DB_USER;
  const password = process.env.SUPABASE_DB_PASSWORD;
  if (host && user && password) {
    const port = process.env.SUPABASE_DB_PORT || '5432';
    const database = process.env.SUPABASE_DB_NAME || 'postgres';
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
  }
  return null;
}

/** Test-only: inject an in-memory database handle (e.g. PGlite). */
export function injectDbForTests(handle: TestDbHandle | null): void {
  injected = handle;
}

export async function initDb(): Promise<void> {
  if (injected) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const connectionString = resolvePgConnectionString();
    if (!connectionString) {
      throw new Error(
        'No database configured. Set DATABASE_URL or SUPABASE_DB_HOST / SUPABASE_DB_USER / SUPABASE_DB_PASSWORD in .env.'
      );
    }
    pool = new pg.Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      // Serverless cold starts each open their own pool; keep it small on Vercel
      // so a burst of instances can't exhaust the Supabase free-tier pooler.
      max: process.env.VERCEL ? 3 : 10,
      connectionTimeoutMillis: 15000,
      // Supabase pooler closes idle connections; recycle locally before that happens
      idleTimeoutMillis: 30000,
      keepAlive: true,
    });
    pool.on('error', (err) => {
      console.error('[db] idle client error (evicted):', err.message);
    });
    const client = await pool.connect();
    try {
      await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
      try {
        const ran = await runMigrations(client);
        if (ran.length > 0) {
          console.log(`[db] migrations applied: ${ran.join(', ')}`);
        }
      } finally {
        await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
      }
    } finally {
      client.release();
    }
    console.log('[db] Connected to PostgreSQL (cloud)');
  })();

  return initPromise;
}

export async function getDb(): Promise<Queryable> {
  if (injected) return injected;
  await initDb();
  return pool as unknown as Queryable;
}

export async function closeDb(): Promise<void> {
  if (injected) {
    await injected.close?.();
    injected = null;
    return;
  }
  if (pool) {
    await pool.end();
    pool = null;
  }
  initPromise = null;
}

export async function withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  if (injected) {
    if (injected.transaction) {
      return injected.transaction(fn);
    }
    return fn(injected);
  }

  await initDb();
  const client = await pool!.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client as unknown as DbExecutor);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  } finally {
    client.release();
  }
}
