import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { test } from 'node:test';
import pg from 'pg';
import { createApp } from '../dist/app.js';
import { readServerConfig } from '../dist/config.js';
import { withUserContext } from '../dist/db/index.js';

test('configuration requires a PostgreSQL URL and validates the listen port', () => {
  assert.throws(() => readServerConfig({}), /DATABASE_URL/);
  const badUrl = 'https://user:fixture-password@example.invalid/db';
  assert.throws(() => readServerConfig({ DATABASE_URL: badUrl }), (error) => {
    assert.match(error.message, /DATABASE_URL/);
    assert.doesNotMatch(error.message, /fixture-password/);
    return true;
  });
  assert.throws(() => readServerConfig({ PORT: '65536' }), /PORT/);
  assert.equal(readServerConfig({ DATABASE_URL: 'postgres://localhost/campusos' }).port, 3001);
});

test('API stays live and readiness returns a bounded 503 during a database outage', async (t) => {
  // Accept TCP but never complete the Postgres handshake to exercise the timeout.
  const sockets = new Set();
  const endpoint = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise((resolve) => endpoint.listen(0, '127.0.0.1', resolve));
  const { port } = endpoint.address();
  const app = createApp(`postgres://api:fixture-password@127.0.0.1:${port}/campusos`, false);
  t.after(async () => {
    await app.close();
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => endpoint.close(resolve));
  });
  const address = await app.listen({ port: 0, host: '127.0.0.1' });
  const ready = await fetch(address + '/api/health', { signal: AbortSignal.timeout(5000) });
  assert.equal(ready.status, 503);
  assert.deepEqual(await ready.json(), { status: 'unavailable', database: 'unavailable' });
  const live = await fetch(address + '/api/health/live');
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), { status: 'ok' });
});

const testUrl = process.env.TEST_DATABASE_URL;

test('PostgreSQL is ready and has exactly the expected migration history and tables', { skip: !testUrl }, async (t) => {
  const app = createApp(testUrl, false);
  const pool = new pg.Pool({ connectionString: testUrl, connectionTimeoutMillis: 3000, max: 1 });
  t.after(async () => { await Promise.all([app.close(), pool.end()]); });
  const response = await app.inject('/api/health');
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().database, 'connected');

  const folder = new URL('../migrations/', import.meta.url);
  const { entries } = JSON.parse(await readFile(new URL('meta/_journal.json', folder), 'utf8'));
  const expected = await Promise.all(entries.map(async ({ tag, when }) => {
    const sql = await readFile(new URL(tag + '.sql', folder), 'utf8');
    return { hash: createHash('sha256').update(sql).digest('hex'), created_at: String(when) };
  }));
  const { rows } = await pool.query('SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at');
  assert.deepEqual(rows, expected);

  const userId = '11111111-1111-4111-8111-111111111111';
  const actor = await withUserContext(pool, userId, (client) =>
    client.query('SELECT public.current_user_id() AS id'));
  assert.equal(actor.rows[0].id, userId);
  const reused = await pool.query('SELECT public.current_user_id() AS id');
  assert.equal(reused.rows[0].id, null);

  const names = ['schools', 'school_memberships', 'classes', 'students', 'assessments', 'assessment_scores', 'term_results', 'result_history'];
  const tables = await pool.query(
    "SELECT c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = ANY($1)",
    [names],
  );
  assert.equal(tables.rowCount, names.length);
  for (const table of tables.rows) assert.equal(table.relrowsecurity, true, table.relname);
});
