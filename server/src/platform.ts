import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { sessionUser } from './auth/routes.js';
import { withUserContext } from './db/index.js';

export function registerPlatformRoutes(app: FastifyInstance, pool: Pool) {
  app.get<{ Querystring: { search?: string; page?: number } }>('/api/platform/schools', {
    schema: { querystring: { type: 'object', properties: {
      search: { type: 'string', maxLength: 100 },
      page: { type: 'integer', minimum: 1, maximum: 100000 },
    } } },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const userId = await sessionUser(pool, request);
    if (!userId) return reply.code(401).send({ message: 'Sign in with your CampusOS platform account.' });
    const page = request.query.page ?? 1;
    const result = await withUserContext(pool, userId, async (client) => {
      const access = await client.query<{ allowed: boolean }>('SELECT public.can_open_platform_console() AS allowed');
      if (!access.rows[0]?.allowed) return null;
      const { rows } = await client.query(
        'SELECT * FROM public.platform_school_directory($1, $2, $3)',
        [request.query.search?.trim() ?? '', (page - 1) * 25, 25],
      );
      return {
        schools: rows.map(({ id, name, school_type, active, registered_at }) => ({ id, name, type: school_type, active, registeredAt: registered_at })),
        hasNext: rows.length > 0 && Number(rows[0].total) > page * 25,
      };
    });
    return result ?? reply.code(403).send({ message: 'This account does not have CampusOS platform access.' });
  });
}
