import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { sessionUser } from './auth/routes.js';
import { withUserContext } from './db/index.js';

const uuid = { type: 'string', pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' };
const params = { type: 'object', required: ['schoolId', 'sectionId'], properties: { schoolId: uuid, sectionId: uuid } };
type Scope = { schoolId: string; sectionId: string };
type Seat = { row: number; column: number; enrollmentId: string };
type Layout = { rows: number; columns: number; seats: Seat[]; revision: number };
const endpoint = '/api/schools/:schoolId/classrooms/:sectionId';
const layoutFields = 'row_count AS rows, column_count AS columns, seats, revision';

async function loadRoster(client: PoolClient, { schoolId, sectionId }: Scope) {
  return (await client.query<{ id: string; name: string; attendance: string | null; attendanceDate: string | null }>(
    `SELECT e.id, concat_ws(' ', p.first_name, p.last_name) AS name,
       last_mark.status AS attendance, last_mark.attendance_date::text AS "attendanceDate"
     FROM public.enrollments e
     JOIN public.students p ON p.school_id = e.school_id AND p.id = e.student_id
     LEFT JOIN LATERAL (
       SELECT status, attendance_date FROM public.attendance_records a
       WHERE a.school_id = e.school_id AND a.enrollment_id = e.id
       ORDER BY a.attendance_date DESC LIMIT 1
     ) last_mark ON true
     WHERE e.school_id = $1 AND e.class_section_id = $2 AND e.status = 'active'
     ORDER BY p.last_name, p.first_name, e.id`,
    [schoolId, sectionId],
  )).rows;
}

export function registerClassroomRoutes(app: FastifyInstance, pool: Pool) {
  void app.register(async (api) => {
    async function run(request: FastifyRequest<{ Params: Scope }>, reply: FastifyReply, handle: (client: PoolClient) => Promise<unknown>) {
      reply.header('Cache-Control', 'private, no-store');
      if (request.headers['sec-fetch-site'] === 'cross-site') return reply.code(403).send({ message: 'Cross-site request rejected.' });
      const userId = await sessionUser(pool, request);
      if (!userId) return reply.code(401).send({ message: 'Please sign in again.' });
      return withUserContext(pool, userId, async (client) => {
        const { rows } = await client.query<{ allowed: boolean }>(
          'SELECT public.can_open_classroom_map($1, $2) AS allowed',
          [request.params.schoolId, request.params.sectionId],
        );
        if (!rows[0].allowed) return reply.code(403).send({ message: 'You do not have access to this classroom.' });
        return handle(client);
      });
    }

    api.setErrorHandler((error, request, reply) => {
      const failure = error as { statusCode?: number; code?: string };
      if (failure.statusCode === 400) return reply.code(400).send({ message: 'The classroom request is invalid.' });
      if (failure.code === '42501') return reply.code(403).send({ message: 'You do not have access to this classroom.' });
      request.log.error({ code: failure.code }, 'Classroom request failed');
      return reply.code(503).send({ message: 'Classroom data is temporarily unavailable.' });
    });

    api.get<{ Params: Scope }>(endpoint, { schema: { params } }, (request, reply) => run(request, reply, async (client) => {
      const scope = request.params;
      const ids = [scope.schoolId, scope.sectionId];
      const title = await client.query<{ name: string; room: string | null }>(
        `SELECT concat_ws(' · ', c.name, s.name) AS name, s.classroom AS room
         FROM public.class_sections s JOIN public.classes c ON c.school_id = s.school_id AND c.id = s.class_id
         WHERE s.school_id = $1 AND s.id = $2`, ids,
      );
      if (!title.rowCount) return reply.code(404).send({ message: 'Class section unavailable.' });
      const roster = await loadRoster(client, scope);
      const saved = (await client.query<Layout>(
        `SELECT ${layoutFields} FROM public.classroom_maps WHERE school_id = $1 AND class_section_id = $2`, ids,
      )).rows[0];
      const active = new Set(roster.map((pupil) => pupil.id));
      const columns = roster.length > 48 ? 10 : roster.length > 24 ? 6 : 4;
      const layout = saved
        ? { ...saved, seats: saved.seats.filter((seat) => active.has(seat.enrollmentId)) }
        : { rows: Math.min(12, Math.max(3, Math.ceil(roster.length / columns))), columns, seats: [], revision: 0 };
      return { classroom: title.rows[0], roster, layout };
    }));

    api.get<{ Params: Scope & { enrollmentId: string } }>(
      endpoint + '/pupils/:enrollmentId',
      { schema: { params: { ...params, required: [...params.required, 'enrollmentId'], properties: { ...params.properties, enrollmentId: uuid } } } },
      (request, reply) => run(request, reply, async (client) => {
        const { schoolId, sectionId, enrollmentId } = request.params;
        const result = await client.query(
          `SELECT b.name AS subject, t.name AS term, r.grade, r.weighted_score::float AS score, r.status
           FROM public.enrollments e
           JOIN public.term_results r ON r.school_id = e.school_id AND r.student_id = e.student_id
             AND r.class_section_id = e.class_section_id AND r.academic_session_id = e.academic_session_id
           JOIN public.subjects b ON b.school_id = r.school_id AND b.id = r.subject_id
           JOIN public.academic_terms t ON t.school_id = r.school_id AND t.id = r.term_id
           WHERE e.school_id = $1 AND e.class_section_id = $2 AND e.id = $3 AND e.status = 'active'
             AND r.status IN ('approved', 'published') AND public.can_manage_assessment(r.school_id, r.class_section_id, r.subject_id)
           ORDER BY t.starts_on DESC, r.updated_at DESC, b.name LIMIT 6`,
          [schoolId, sectionId, enrollmentId],
        );
        const attendance = await client.query(
          `SELECT a.attendance_date::text AS date, a.status
           FROM public.enrollments e JOIN public.attendance_records a
             ON a.school_id = e.school_id AND a.enrollment_id = e.id
           WHERE e.school_id = $1 AND e.class_section_id = $2 AND e.id = $3 AND e.status = 'active'
           ORDER BY a.attendance_date DESC LIMIT 5`,
          [schoolId, sectionId, enrollmentId],
        );
        return { results: result.rows, attendance: attendance.rows };
      }),
    );

    api.post<{ Params: Scope; Body: Layout }>(
      endpoint + '/layout',
      { schema: { params, body: {
        type: 'object', required: ['rows', 'columns', 'revision', 'seats'],
        properties: {
          rows: { type: 'integer', minimum: 1, maximum: 12 },
          columns: { type: 'integer', minimum: 1, maximum: 10 },
          revision: { type: 'integer', minimum: 0, maximum: 2147483646 },
          seats: { type: 'array', maxItems: 120, items: {
            type: 'object', required: ['row', 'column', 'enrollmentId'],
            properties: {
              row: { type: 'integer', minimum: 0, maximum: 11 },
              column: { type: 'integer', minimum: 0, maximum: 9 },
              enrollmentId: uuid,
            },
          } },
        },
      } } },
      (request, reply) => run(request, reply, async (client) => {
        const { schoolId, sectionId } = request.params;
        const { rows, columns, revision } = request.body;
        const seats = request.body.seats.map(({ row, column, enrollmentId }) => ({ row, column, enrollmentId: enrollmentId.toLowerCase() }));
        const active = new Set((await loadRoster(client, request.params)).map((pupil) => pupil.id));
        if (seats.some((seat) => seat.row >= rows || seat.column >= columns || !active.has(seat.enrollmentId))
          || new Set(seats.map((seat) => seat.enrollmentId)).size !== seats.length
          || new Set(seats.map((seat) => seat.row + ':' + seat.column)).size !== seats.length) {
          return reply.code(422).send({ message: 'Each seat needs a different pupil from the active roster. Reload if the roster changed.' });
        }
        const values = [schoolId, sectionId, rows, columns, JSON.stringify(seats)];
        const saved = revision === 0
          ? await client.query<Layout>(
            `INSERT INTO public.classroom_maps (school_id, class_section_id, row_count, column_count, seats, revision)
             VALUES ($1, $2, $3, $4, $5, 1) ON CONFLICT DO NOTHING RETURNING ${layoutFields}`, values,
          )
          : await client.query<Layout>(
            `UPDATE public.classroom_maps SET row_count = $3, column_count = $4, seats = $5,
               revision = revision + 1, updated_at = now()
             WHERE school_id = $1 AND class_section_id = $2 AND revision = $6 RETURNING ${layoutFields}`,
            [...values, revision],
          );
        return saved.rows[0] ?? reply.code(409).send({ message: 'Someone saved a newer layout. Reload the map before editing again.' });
      }),
    );
  });
}
