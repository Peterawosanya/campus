import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { sessionUser } from '../auth/routes.js';
import { withUserContext } from '../db/index.js';
import { actions, jsonArguments, resources } from './resources.js';

type Value = string | number | boolean | null;
type RecordValues = Record<string, Value>;
interface Filter { column: string; operator: 'eq' | 'gte' | 'lte' | 'in'; value: Value | Value[] }
interface Selection {
  schoolId: string;
  columns: string[];
  filters: Filter[];
  order: { column: string; ascending: boolean }[];
  limit?: number;
  students?: boolean;
}
interface Change {
  schoolId: string;
  operation: 'insert' | 'upsert' | 'delete' | 'update';
  record?: RecordValues;
  id?: string;
}
type Params = { resource: string };
type Action = { Params: { action: string }; Body: Record<string, unknown> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const words = (value: string) => value ? value.split(' ') : [];
const scalar = (value: unknown): value is Value =>
  value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));

class RequestError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message);
  }
}

function resourceConfig(name: string) {
  if (!Object.hasOwn(resources, name)) throw new RequestError('Unknown academic resource.', 404);
  return resources[name];
}

async function schoolAccess(client: PoolClient, schoolId: unknown) {
  if (typeof schoolId !== 'string' || !uuid.test(schoolId)) throw new RequestError('Select a valid school.');
  const result = await client.query('SELECT 1 FROM public.schools WHERE id = $1 AND is_active AND public.is_school_member(id)', [schoolId]);
  if (!result.rowCount) throw new RequestError('You do not have access to this school.', 403);
}

async function canManageSchool(client: PoolClient, schoolId: string) {
  const result = await client.query<{ allowed: boolean }>('SELECT public.can_manage_school($1) AS allowed', [schoolId]);
  return result.rows[0]?.allowed === true;
}

async function selectRows(client: PoolClient, name: string, request: Selection) {
  const resource = resourceConfig(name);
  const fields = new Set(words(resource.fields));
  if (resource.managerFields && await canManageSchool(client, request.schoolId)) {
    for (const field of words(resource.managerFields)) fields.add(field);
  }
  if (!Array.isArray(request.columns) || !request.columns.length || !request.columns.every((field) => fields.has(field))
    || !Array.isArray(request.filters) || request.filters.length > 12
    || !Array.isArray(request.order) || request.order.length > 4
    || (request.students && !resource.studentJoin)
    || (request.limit !== undefined && (!Number.isInteger(request.limit) || request.limit < 1 || request.limit > 10000))) {
    throw new RequestError('Invalid academic selection.');
  }

  const values: (Value | Value[])[] = [request.schoolId];
  const conditions = [name === 'user_profiles'
    ? 'EXISTS (SELECT 1 FROM public.school_memberships m WHERE m.school_id = $1 AND m.user_id = r.id AND m.is_active)'
    : 'r.school_id = $1'];
  for (const filter of request.filters) {
    if (!object(filter) || !fields.has(filter.column)) throw new RequestError('Invalid academic filter.');
    if (filter.operator === 'in' && Array.isArray(filter.value) && filter.value.length <= 10000 && filter.value.every(scalar)) {
      values.push(filter.value);
      conditions.push(`r.${filter.column} = ANY($${values.length})`);
    } else if (scalar(filter.value) && (filter.operator === 'eq' || filter.operator === 'gte' || filter.operator === 'lte')) {
      const operators = { eq: '=', gte: '>=', lte: '<=' };
      values.push(filter.value);
      conditions.push(`r.${filter.column} ${operators[filter.operator]} $${values.length}`);
    } else {
      throw new RequestError('Invalid academic filter.');
    }
  }
  const order = request.order.map((entry) => {
    if (!object(entry) || !fields.has(entry.column) || typeof entry.ascending !== 'boolean') throw new RequestError('Invalid academic sort.');
    return `r.${entry.column} ${entry.ascending ? 'ASC' : 'DESC'}`;
  });

  const columns = request.columns.map((field) => 'r.' + field);
  let join = '';
  if (request.students) {
    columns.push("jsonb_build_object('id', s.id, 'student_id', s.student_id, 'first_name', s.first_name, 'last_name', s.last_name) AS students");
    join = 'JOIN public.students s ON s.school_id = r.school_id AND s.id = r.student_id';
  }

  const sort = order.length ? ' ORDER BY ' + order.join(', ') : '';
  const limit = request.limit === undefined ? '' : ' LIMIT ' + request.limit;
  return client.query(
    `SELECT to_jsonb(row) AS data FROM (SELECT ${columns.join(', ')} FROM public.${name} r ${join}
     WHERE ${conditions.join(' AND ')}${sort}${limit}) row`,
    values,
  );
}

async function changeRows(client: PoolClient, name: string, request: Change, userId: string) {
  const resource = resourceConfig(name);
  if (request.operation === 'delete' && resource.deletable) {
    if (typeof request.id !== 'string' || !uuid.test(request.id)) throw new RequestError('Select an item to remove.');
    const result = await client.query(`DELETE FROM public.${name} WHERE school_id = $1 AND id = $2`, [request.schoolId, request.id]);
    if (!result.rowCount) throw new RequestError('Item not found or you cannot remove it.', 404);
    return;
  }

  if (!resource.insert || (request.operation !== 'insert' && request.operation !== 'upsert' && !(request.operation === 'update' && resource.editable)) ||
      (request.operation === 'upsert' && !resource.conflict) || !object(request.record)) {
    throw new RequestError('This academic operation is unavailable.');
  }
  const columns = ['school_id'];
  const values: Value[] = [request.schoolId];
  const allowed = new Set(words(resource.insert));
  for (const [key, value] of Object.entries(request.record)) {
    if (!allowed.has(key) || !scalar(value)) throw new RequestError('Invalid field in academic change.');
    columns.push(key);
    values.push(key === 'author_user_id' ? userId : value);
  }
  if (name === 'report_card_comments' && !columns.includes('author_user_id')) {
    columns.push('author_user_id');
    values.push(userId);
  }
  if (request.operation === 'update') {
    if (typeof request.id !== 'string' || !uuid.test(request.id) || columns.length === 1) {
      throw new RequestError('Select a record and fields to update.');
    }
    const assignments = columns.slice(1).map((column, index) => column + ' = $' + (index + 2));
    const result = await client.query(
      'UPDATE public.' + name + ' SET ' + assignments.join(', ') + ' WHERE school_id = $1 AND id = $' + (values.length + 1),
      [...values, request.id],
    );
    if (!result.rowCount) throw new RequestError('Record not found or you cannot change it.', 404);
    return;
  }
  const placeholders = columns.map((_, index) => '$' + (index + 1));
  const keys = words(resource.conflict ?? '');
  const updates = columns.filter((column) => !keys.includes(column));
  if (request.operation === 'upsert' && !updates.length) throw new RequestError('Include a field to update.');
  const conflict = request.operation === 'upsert'
    ? ` ON CONFLICT (${keys.join(', ')}) DO UPDATE SET ${updates.map((column) => `${column} = excluded.${column}`).join(', ')}`
    : '';
  await client.query(
    `INSERT INTO public.${name} (${columns.join(', ')}) VALUES (${placeholders.join(', ')})${conflict}`,
    values,
  );
}

export function registerAcademicRoutes(app: FastifyInstance, pool: Pool) {
  void app.register(async (api) => {
    const run = async (request: FastifyRequest, reply: FastifyReply, handle: (client: PoolClient, userId: string) => Promise<unknown>) => {
      reply.header('Cache-Control', 'no-store');
      if (request.headers['sec-fetch-site'] === 'cross-site') return reply.code(403).send({ message: 'Cross-site request rejected.' });
      const userId = await sessionUser(pool, request);
      if (!userId) return reply.code(401).send({ message: 'Please sign in again.' });
      if (!object(request.body)) throw new RequestError('Provide a request body.');
      return withUserContext(pool, userId, (client) => handle(client, userId));
    };

    api.setErrorHandler((error, request, reply) => {
      if (error instanceof RequestError) return reply.code(error.statusCode).send({ message: error.message });
      const failure = error as { code?: string; message?: string; statusCode?: number };
      if (failure.code === 'P0001') return reply.code(422).send({ message: failure.message });
      if (failure.code === '42501') return reply.code(403).send({ message: 'You do not have permission for this academic operation.' });
      if (failure.code?.startsWith('22') || failure.code?.startsWith('23')) {
        return reply.code(422).send({ message: 'The record is invalid, conflicts with an existing record, or references missing information.' });
      }
      if (failure.statusCode && failure.statusCode < 500) {
        return reply.code(failure.statusCode).send({ message: 'The academic request was invalid.' });
      }
      request.log.error({ code: failure.code }, 'Academic request failed');
      return reply.code(503).send({ message: 'Academic data is temporarily unavailable.' });
    });

    api.post<{ Params: Params; Body: Selection }>('/read/:resource', (request, reply) => run(request, reply, async (client) => {
      await schoolAccess(client, request.body.schoolId);
      const result = await selectRows(client, request.params.resource, request.body);
      return { data: result.rows.map((row) => row.data) };
    }));

    api.post<{ Params: Params; Body: Change }>('/change/:resource', (request, reply) => run(request, reply, async (client, userId) => {
      await schoolAccess(client, request.body.schoolId);
      if (request.params.resource === 'staff_profiles') throw new RequestError('Use staff registration to save staff profiles.');
      await changeRows(client, request.params.resource, request.body, userId);
      return { data: null };
    }));

    api.post<{ Body: { schoolId: string; id?: string; record: RecordValues; assignTeacher?: boolean } }>(
      '/staff', (request, reply) => run(request, reply, async (client, userId) => {
        const { schoolId, id, record, assignTeacher } = request.body;
        await schoolAccess(client, schoolId);
        if (!await canManageSchool(client, schoolId)) throw new RequestError('You cannot manage staff for this school.', 403);
        await changeRows(client, 'staff_profiles', { schoolId, id, operation: id ? 'update' : 'insert', record }, userId);
        if (assignTeacher === true && typeof record.user_id === 'string') {
          const membership = await client.query(
            'SELECT role, is_active FROM public.school_memberships WHERE school_id = $1 AND user_id = $2',
            [schoolId, record.user_id],
          );
          if (!membership.rows.some((row) => row.is_active)) throw new RequestError('The linked account must be an active school member.');
          const teacher = membership.rows.find((row) => row.role === 'teacher');
          if (!teacher) {
            await client.query(
              "INSERT INTO public.school_memberships (school_id, user_id, role) VALUES ($1, $2, 'teacher') ON CONFLICT DO NOTHING",
              [schoolId, record.user_id],
            );
          } else if (!teacher.is_active) {
            const updated = await client.query(
              "UPDATE public.school_memberships SET is_active = true WHERE school_id = $1 AND user_id = $2 AND role = 'teacher'",
              [schoolId, record.user_id],
            );
            if (!updated.rowCount) throw new RequestError('An owner must reactivate the teacher role.', 403);
          }
        }
        return { data: null };
      }),
    );

    api.post<Action>('/action/:action', (request, reply) => run(request, reply, async (client) => {
      const { action } = request.params;
      if (!Object.hasOwn(actions, action)) throw new RequestError('Unknown academic action.', 404);
      const allowed = words(actions[action]);
      const entries = Object.entries(request.body);
      if (!entries.length || entries.some(([key]) => !allowed.includes(key))) throw new RequestError('Invalid academic action arguments.');
      if (allowed.includes('p_school_id')) await schoolAccess(client, request.body.p_school_id);
      const args = entries.map(([key], index) => `${key} => $${index + 1}`).join(', ');
      const values = entries.map(([key, value]) => jsonArguments.has(key) && value !== null ? JSON.stringify(value) : value);
      const result = await client.query(`SELECT public.${action}(${args}) AS data`, values);
      return { data: result.rows[0]?.data ?? null };
    }));
  }, { prefix: '/api/academics' });
}
