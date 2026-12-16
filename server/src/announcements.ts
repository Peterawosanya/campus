import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { sessionUser } from './auth/routes.js';
import { withUserContext } from './db/index.js';

const params = {
  type: 'object',
  required: ['schoolId'],
  properties: { schoolId: { type: 'string', format: 'uuid' } },
};

export async function schoolAccess(client: PoolClient, schoolId: string, userId: string) {
  const { rows } = await client.query<{ can_publish: boolean }>(
    `SELECT bool_or(m.role IN ('platform_admin', 'school_owner', 'school_admin')) AS can_publish
       FROM public.school_memberships m JOIN public.schools s ON s.id = m.school_id
      WHERE m.school_id = $1 AND m.user_id = $2 AND m.is_active AND s.is_active
      GROUP BY m.school_id`,
    [schoolId, userId],
  );
  return rows[0];
}

export function registerAnnouncementRoutes(app: FastifyInstance, pool: Pool) {
  const path = '/api/schools/:schoolId/announcements';
  app.get<{ Params: { schoolId: string }; Querystring: { before?: string; beforeId?: string } }>(path, {
    schema: {
      params,
      querystring: { type: 'object', properties: {
        before: { type: 'string', format: 'date-time' },
        beforeId: { type: 'string', format: 'uuid' },
      } },
    },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const userId = await sessionUser(pool, request);
    if (!userId) return reply.code(401).send({ message: 'Please sign in again.' });
    const { schoolId } = request.params;
    const { before, beforeId } = request.query;
    if (Boolean(before) !== Boolean(beforeId)) return reply.code(400).send({ message: 'Invalid announcement cursor.' });
    const feed = await withUserContext(pool, userId, async (client) => {
      const access = await schoolAccess(client, schoolId, userId);
      if (!access) return null;
      const { rows } = await client.query(
        `SELECT a.id, a.title, a.body, to_char(a.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at,
                p.first_name, p.last_name
           FROM public.school_announcements a
           LEFT JOIN public.user_profiles p ON p.id = a.author_user_id
          WHERE a.school_id = $1 AND ($2::timestamptz IS NULL OR (a.published_at, a.id) < ($2, $3::uuid))
          ORDER BY a.published_at DESC, a.id DESC LIMIT 21`,
        [schoolId, before ?? null, beforeId ?? null],
      );
      const items = rows.slice(0, 20).map((row) => ({
        id: row.id, title: row.title, body: row.body,
        publishedAt: row.published_at,
        author: [row.first_name, row.last_name].filter(Boolean).join(' ') || null,
      }));
      const last = items.at(-1);
      return { items, canPublish: access.can_publish, next: rows.length > 20 && last ? { before: last.publishedAt, beforeId: last.id } : null };
    });
    return feed ?? reply.code(403).send({ message: 'You do not have access to this school?s announcements.' });
  });

  app.post<{ Params: { schoolId: string }; Body: { title: string; body: string } }>(path, {
    schema: {
      params,
      body: { type: 'object', required: ['title', 'body'], additionalProperties: false, properties: {
        title: { type: 'string', maxLength: 120, pattern: '\\S' },
        body: { type: 'string', maxLength: 4000, pattern: '\\S' },
      } },
    },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (request.headers['sec-fetch-site'] === 'cross-site') return reply.code(403).send({ message: 'Cross-site request rejected.' });
    const userId = await sessionUser(pool, request);
    if (!userId) return reply.code(401).send({ message: 'Please sign in again.' });
    const { schoolId } = request.params;
    const published = await withUserContext(pool, userId, async (client) => {
      const access = await schoolAccess(client, schoolId, userId);
      if (!access?.can_publish) return false;
      await client.query('INSERT INTO public.school_announcements (school_id, title, body) VALUES ($1, $2, $3)',
        [schoolId, request.body.title.trim(), request.body.body.trim()]);
      return true;
    });
    if (!published) return reply.code(403).send({ message: 'Only school administrators can publish announcements.' });
    return reply.code(201).send({ published });
  });
}
