import Fastify, { LogController } from 'fastify';
import { sql } from 'drizzle-orm';
import { registerAnnouncementDraftRoutes } from './announcement-drafts.js';
import { registerAcademicRoutes } from './academics/routes.js';
import { registerAnnouncementRoutes } from './announcements.js';
import { registerAuthRoutes } from './auth/routes.js';
import { registerDashboardRoutes } from './dashboard.js';
import { registerPlatformRoutes } from './platform.js';
import { registerFeeRoutes } from './fees.js';
import { registerClassroomRoutes } from './classroom.js';
import { demoOnly } from './config.js';
import { createDatabase } from './db/index.js';

export function createApp(databaseUrl: string, logger = true) {
  const app = Fastify({ logger, logController: new LogController({ disableRequestLogging: true }) });
  const { db, pool } = createDatabase(databaseUrl);
  pool.on('error', () => app.log.warn('An idle database connection was lost.'));
  if (demoOnly()) {
    app.addHook('onReady', async () => {
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(databaseUrl).hostname)) {
        throw new Error('Use a local database for the Cedarfield demo.');
      }
      const accounts = await pool.query('SELECT 1 FROM public.users WHERE NOT is_demo LIMIT 1');
      if (accounts.rowCount) throw new Error('Use a separate database for the Cedarfield demo.');
    });
  }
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
  registerAuthRoutes(app, pool);
  registerAnnouncementRoutes(app, pool);
  registerAnnouncementDraftRoutes(app, pool);
  registerAcademicRoutes(app, pool);
  registerDashboardRoutes(app, pool);
  registerClassroomRoutes(app, pool);
  registerFeeRoutes(app, pool);
  registerPlatformRoutes(app, pool);
  return app;
}
