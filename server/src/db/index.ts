import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolClient } from 'pg';

export function createDatabase(connectionString: string) {
  const max = Number(process.env.DATABASE_POOL_MAX ?? 10);
  if (!Number.isInteger(max) || max < 1 || max > 100) {
    throw new Error('DATABASE_POOL_MAX must be an integer from 1 to 100.');
  }
  const pool = new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 1500,
    statement_timeout: 3000,
    query_timeout: 4000,
  });
  return { pool, db: drizzle(pool) };
}

export async function inTransaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}

export async function setUserContext(client: PoolClient, userId: string | null) {
  await client.query("SELECT set_config('app.current_user_id', $1, true)", [userId ?? '']);
  await client.query('SET LOCAL ROLE authenticated');
}

// The identity and RLS role expire with the transaction.
export function withUserContext<T>(pool: Pool, userId: string | null, fn: (client: PoolClient) => Promise<T>) {
  return inTransaction(pool, async (client) => {
    await setUserContext(client, userId);
    return fn(client);
  });
}
