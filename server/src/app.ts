import Fastify, { LogController } from 'fastify';
import { sql } from 'drizzle-orm';
import { createDatabase } from './db/index.js';

export function createApp(databaseUrl: string, logger = true) {
  const app = Fastify({ logger, logController: new LogController({ disableRequestLogging: true }) });
  const { db, pool } = createDatabase(databaseUrl);
  pool.on('error', () => app.log.warn('An idle database connection was lost.'));
  app.addHook('onClose', async () => { await pool.end(); });

  app.get('/api/health/live', async () => ({ status: 'ok' }));

  app.get('/api/health', async (_request, reply) => {
    const started = Date.now();
    reply.header('Cache-Control', 'no-store');
    try {
      await db.execute(sql`SELECT 1`);
      return { status: 'ok', database: 'connected', latency_ms: Date.now() - started };
    } catch {
      return reply.code(503).send({ status: 'unavailable', database: 'unavailable' });
    }
  });
  return app;
}
