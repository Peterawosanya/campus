import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { sessionUser } from './auth/routes.js';
import { withUserContext } from './db/index.js';

const params = {
  type: 'object',
  required: ['schoolId'],
  properties: { schoolId: { type: 'string', pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' } },
};

export function registerDashboardRoutes(app: FastifyInstance, pool: Pool) {
  app.get<{ Params: { schoolId: string } }>(
    '/api/schools/:schoolId/dashboard',
    { schema: { params } },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const userId = await sessionUser(pool, request);
      if (!userId) return reply.code(401).send({ message: 'Please sign in again.' });
      const schoolId = request.params.schoolId;
      const dashboard = await withUserContext(pool, userId, async (client) => {
        const access = await client.query(
          'SELECT 1 FROM public.schools WHERE id = $1 AND is_active AND public.can_manage_school(id)',
          [schoolId],
        );
        if (!access.rowCount) return null;
        const stats = await client.query(
          `SELECT
            (SELECT count(*)::int FROM public.students WHERE school_id = $1) AS "totalStudents",
            (SELECT count(*)::int FROM public.classes WHERE school_id = $1) AS "classCount",
            (SELECT count(*)::int FROM public.admissions WHERE school_id = $1 AND status = 'pending') AS "pendingAdmissions",
            (SELECT count(*)::int FROM public.school_memberships WHERE school_id = $1 AND is_active) AS "staffCount",
            (SELECT count(*)::int FROM public.school_memberships m
              WHERE m.school_id = $1 AND m.is_active AND m.role = 'teacher'
                AND EXISTS (SELECT 1 FROM public.staff_profiles s WHERE s.school_id = $1 AND s.user_id = m.user_id AND s.status = 'active')
            ) AS "activeTeachers"`,
          [schoolId],
        );
        const activities = await client.query(
          `SELECT a.id, a.action, a.entity_type, a.created_at, a.actor_user_id,
             CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name) END AS profiles
           FROM public.audit_logs a LEFT JOIN public.user_profiles p ON p.id = a.actor_user_id
           WHERE a.school_id = $1 ORDER BY a.created_at DESC LIMIT 8`,
          [schoolId],
        );
        const staff = await client.query(
          `SELECT id, user_id, full_name, designation, created_at FROM public.staff_profiles
           WHERE school_id = $1 AND status = 'active' ORDER BY created_at DESC LIMIT 5`,
          [schoolId],
        );
        return { stats: stats.rows[0], activities: activities.rows, staff: staff.rows };
      });
      return dashboard ?? reply.code(403).send({ message: 'You do not have access to this dashboard.' });
    },
  );

  app.get<{ Params: { schoolId: string } }>(
    '/api/schools/:schoolId/teacher-assignments',
    { schema: { params } },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const userId = await sessionUser(pool, request);
      if (!userId) return reply.code(401).send({ message: 'Please sign in again.' });
      const assignments = await withUserContext(pool, userId, (client) => client.query(
        `SELECT t.id, t.class_section_id AS "sectionId", coalesce(c.name, 'Class') AS "className", coalesce(s.name, '') AS "sectionName",
           CASE WHEN t.subject_id IS NULL THEN 'Class teacher' ELSE coalesce(b.name, 'Subject') END AS "subjectName"
         FROM public.teacher_assignments t
         LEFT JOIN public.class_sections s ON s.school_id = t.school_id AND s.id = t.class_section_id
         LEFT JOIN public.classes c ON c.school_id = t.school_id AND c.id = s.class_id
         LEFT JOIN public.subjects b ON b.school_id = t.school_id AND b.id = t.subject_id
         JOIN public.staff_profiles p ON p.school_id = t.school_id AND p.id = t.staff_profile_id
         WHERE t.school_id = $1 AND p.user_id = $2 ORDER BY c.name, s.name, b.name`,
        [request.params.schoolId, userId],
      ));
      return assignments.rows;
    },
  );
}
