import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Queryable } from './client.ts';

type SqlRunner = Queryable & { exec?: (sql: string) => Promise<unknown> };

/**
 * Locally this is `<cwd>/migrations`. Inside a Vercel function the cwd and the
 * module location can both differ from the project root, so try each plausible
 * location before giving up (vercel.json ships `migrations/*.sql` with the function).
 */
function resolveMigrationsDir(): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'migrations'),
    path.resolve(process.cwd(), '..', 'migrations'),
    path.resolve(here, '..', '..', 'migrations'),
    path.resolve(here, '..', 'migrations'),
  ];
  for (const dir of candidates) {
    try {
      if (fs.readdirSync(dir).some((f) => f.endsWith('.sql'))) return dir;
    } catch {
      // keep looking
    }
  }
  return null;
}

/** Run raw SQL that may contain multiple statements (PGlite needs exec, pg query works). */
async function runSql(db: SqlRunner, sql: string): Promise<void> {
  if (typeof db.exec === 'function') {
    await db.exec(sql);
  } else {
    await db.query(sql);
  }
}

export async function runMigrations(db: Queryable): Promise<string[]> {
  const runner = db as SqlRunner;
  await runner.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`
  );

  const dir = resolveMigrationsDir();
  if (!dir) {
    console.warn('[db] migrations directory not found — run `npm run migrate` against this database.');
    return [];
  }

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const appliedRes = await runner.query<{ name: string }>(`SELECT name FROM schema_migrations`);
  const applied = new Set(appliedRes.rows.map((r) => r.name));
  const ran: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    await runSql(runner, sql);
    await runner.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [file]);
    ran.push(file);
  }
  return ran;
}
