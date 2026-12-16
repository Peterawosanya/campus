import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { sessionUser } from './auth/routes.js';
import { withUserContext } from './db/index.js';

type Scope = { schoolId: string };
const params = { type: 'object', required: ['schoolId'], properties: { schoolId: { type: 'string', format: 'uuid' } } };

export function registerFeeRoutes(app: FastifyInstance, pool: Pool) {
  const endpoint = '/api/schools/:schoolId/fees';
  const run = async (request: FastifyRequest<{ Params: Scope }>, reply: FastifyReply, execute: (client: PoolClient, schoolId: string) => Promise<unknown>) => {
    reply.header('Cache-Control', 'private, no-store');
    if (request.headers['sec-fetch-site'] === 'cross-site') return reply.code(403).send({ message: 'Cross-site request rejected.' });
    const userId = await sessionUser(pool, request);
    if (!userId) return reply.code(401).send({ message: 'Please sign in again.' });
    const schoolId = request.params.schoolId;
    return withUserContext(pool, userId, async (client) => {
      const { rows } = await client.query('SELECT public.can_manage_fee_catalogue($1) AS allowed', [schoolId]);
      if (!rows[0]?.allowed) return reply.code(403).send({ message: 'You do not have access to this school?s fee catalogue.' });
      return execute(client, schoolId);
    });
  };

  app.get<{ Params: Scope }>(endpoint, { schema: { params } }, (request, reply) => run(request, reply, async (client, schoolId) => {
    const { rows } = await client.query(
      'SELECT id, name, amount::text, currency FROM public.fee_catalogue WHERE school_id = $1 ORDER BY lower(name), id',
      [schoolId],
    );
    return { fees: rows };
  }));

  app.post<{ Params: Scope; Body: { name: string; amount: string } }>(endpoint, {
    schema: { params, body: { type: 'object', required: ['name', 'amount'], properties: {
      name: { type: 'string', maxLength: 120, pattern: '\\S' },
      amount: { type: 'string', pattern: '^\\d{1,10}(\\.\\d{1,2})?$' },
    } } },
  }, (request, reply) => run(request, reply, async (client, schoolId) => {
    const { name, amount } = request.body;
    if (Number(amount) <= 0) return reply.code(422).send({ message: 'Enter an amount greater than zero.' });
    const result = await client.query(
      `INSERT INTO public.fee_catalogue (school_id, name, amount, currency) VALUES ($1, $2, $3, 'NGN')
       ON CONFLICT (school_id, lower(name)) DO NOTHING RETURNING id, name, amount::text, currency`,
      [schoolId, name.trim(), amount],
    );
    if (!result.rowCount) return reply.code(409).send({ message: 'A fee with that name already exists.' });
    return reply.code(201).send(result.rows[0]);
  }));
}
