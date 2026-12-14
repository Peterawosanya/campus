import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { readDatabaseUrl } from '../config.js';

const migrationsFolder = fileURLToPath(new URL('../../migrations/', import.meta.url));
const lockId = 49162308;

async function main() {
  const pool = new Pool({ connectionString: readDatabaseUrl(), max: 1, connectionTimeoutMillis: 3000, statement_timeout: 60_000 });
  try {
    const client = await pool.connect();
    try {
      // Use the same connection for the lock, the ledger check, and migration.
      await client.query('SELECT pg_advisory_lock($1)', [lockId]);
      const { rows } = await client.query<{ legacy: boolean }>(
        "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS legacy",
      );
      if (rows[0].legacy) {
        console.error('Legacy migration ledger found. Use a fresh database or reconcile the ledger before migrating.');
        process.exitCode = 1;
        return;
      }
      await migrate(drizzle(client), { migrationsFolder });
      console.log('Drizzle migrations are up to date.');
    } finally {
      // Closing the only connection also clears its session lock, including on failure.
      client.release(true);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const cause = (error as { cause?: { code?: string }; code?: string } | null);
  const code = cause?.cause?.code ?? cause?.code;
  const detail = code && /^[A-Z0-9_]+$/.test(code) ? ` (${code})` : '';
  console.error(`Database migration failed${detail}. Check database configuration and migration files.`);
  process.exitCode = 1;
});
