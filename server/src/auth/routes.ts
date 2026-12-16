import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { inTransaction, setUserContext, withUserContext } from '../db/index.js';
import { demoOnly } from '../config.js';
import { hashPassword, verifyPassword } from './password.js';

const cookieName = () => demoOnly() ? 'campusos_demo_session' : 'campusos_session';
const sessionSeconds = 8 * 60 * 60;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function readToken(request: FastifyRequest) {
  for (const entry of request.headers.cookie?.split(';') ?? []) {
    const [name, value] = entry.trim().split('=', 2);
    if (name === cookieName() && value && /^[a-f0-9]{64}$/.test(value)) return value;
  }
  return null;
}

export async function sessionUser(pool: Pool, request: FastifyRequest) {
  const token = readToken(request);
  if (!token) return null;
  const { rows } = await pool.query<{ user_id: string }>(
    `SELECT s.user_id FROM public.auth_sessions s
     JOIN public.users u ON u.id = s.user_id AND u.is_active AND u.is_demo = $2
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token), demoOnly()],
  );
  return rows[0]?.user_id ?? null;
}

async function getAccount(client: PoolClient, userId: string) {
  const profile = await client.query('SELECT * FROM public.user_profiles WHERE id = $1', [userId]);
  const memberships = await client.query(
    `SELECT m.*, to_jsonb(s) AS schools FROM public.school_memberships m
     JOIN public.schools s ON s.id = m.school_id AND s.is_active
     WHERE m.user_id = $1 AND m.is_active ORDER BY m.joined_at, m.id`,
    [userId],
  );
  const operator = await client.query<{ allowed: boolean }>('SELECT public.can_open_platform_console() AS allowed');
  return { user: { id: userId }, profile: profile.rows[0] ?? null, memberships: memberships.rows, platformAccess: operator.rows[0]?.allowed === true };
}

async function startSession(client: Pool | PoolClient, userId: string, previousToken: string | null) {
  const token = randomBytes(32).toString('hex');
  await client.query(
    `WITH removed AS (
       DELETE FROM public.auth_sessions WHERE token_hash = $3 OR expires_at <= now()
     )
     INSERT INTO public.auth_sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + $4 * interval '1 second')`,
    [hashToken(token), userId, previousToken && hashToken(previousToken), sessionSeconds],
  );
  return token;
}

const email = { type: 'string', minLength: 3, maxLength: 254, pattern: '^\\S+@[^\\s@]+\\.[^\\s@]+$' };
const password = { type: 'string', minLength: 1, maxLength: 256 };
const credentials = { type: 'object', required: ['email', 'password'], properties: { email, password } };
const registration = {
  type: 'object',
  required: ['email', 'password', 'firstName', 'lastName', 'schoolName', 'schoolType'],
  properties: {
    email,
    password: { ...password, minLength: 12 },
    firstName: { type: 'string', minLength: 1, maxLength: 100, pattern: '\\S' },
    lastName: { type: 'string', minLength: 1, maxLength: 100, pattern: '\\S' },
    schoolName: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' },
    schoolType: { type: 'string', enum: ['primary', 'secondary', 'both'] },
    shortName: { type: 'string', maxLength: 50 },
    address: { type: 'string', maxLength: 500 },
  },
};

type Credentials = { email: string; password: string };
type Registration = Credentials & {
  firstName: string; lastName: string; schoolName: string; schoolType: string;
  shortName?: string; address?: string;
};

export function registerAuthRoutes(app: FastifyInstance, pool: Pool) {
  const attempts = new Map<string, number>();
  const windowMs = 60_000;
  let resetAt = 0;
  let active = 0;
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  const sendCookie = (reply: FastifyReply, token: string, age: number) => reply.header(
    'Set-Cookie', `${cookieName()}=${token}; Max-Age=${age}; Path=/api; HttpOnly; SameSite=Strict${secure}`,
  );

  void app.register(async (auth) => {
    auth.addHook('onRequest', async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      if (request.method === 'POST' && request.headers['sec-fetch-site'] === 'cross-site') {
        return reply.code(403).send({ message: 'Cross-site request rejected.' });
      }
    });

    const limit = async (request: FastifyRequest, reply: FastifyReply) => {
      const now = Date.now();
      if (now >= resetAt) {
        attempts.clear();
        resetAt = now + windowMs;
      }
      const count = attempts.get(request.ip) ?? 0;
      if (count >= 24 || (!count && attempts.size >= 10000)) {
        return reply.header('Retry-After', '60').code(429).send({ message: 'Too many attempts. Try again in a minute.' });
      }
      attempts.set(request.ip, count + 1);
    };

    auth.setErrorHandler((error, request, reply) => {
      const failure = error as { statusCode?: number; code?: string };
      if (failure.statusCode && failure.statusCode < 500) {
        return reply.code(failure.statusCode).send({ message: 'Check the details you entered and try again.' });
      }
      request.log.error({ code: failure.code }, 'CampusOS authentication unavailable');
      return reply.code(503).send({ message: 'CampusOS could not reach its database. Check that PostgreSQL is running and migrations have been applied.' });
    });

    auth.get('/session', async (request) => {
      const userId = await sessionUser(pool, request);
      return { account: userId ? await withUserContext(pool, userId, (client) => getAccount(client, userId)) : null };
    });

    auth.post<{ Body: Credentials }>('/login', { schema: { body: credentials }, preHandler: limit }, async (request, reply) => {
      if (active >= 8) return reply.header('Retry-After', '1').code(429).send({ message: 'Sign-in is busy. Try again shortly.' });
      active++;
      try {
        const { rows } = await pool.query<{ id: string; password_hash: string | null }>(
          'SELECT id, password_hash FROM public.users WHERE lower(email) = $1 AND is_active AND is_demo = $2',
          [request.body.email.trim().toLowerCase(), demoOnly()],
        );
        const user = rows[0];
        if (!await verifyPassword(request.body.password, user?.password_hash) || !user) {
          return reply.code(401).send({ message: 'Email or password is incorrect.' });
        }
        const account = await withUserContext(pool, user.id, (client) => getAccount(client, user.id));
        sendCookie(reply, await startSession(pool, user.id, readToken(request)), sessionSeconds);
        return account;
      } finally {
        active--;
      }
    });

    auth.post<{ Body: Registration }>('/register', { schema: { body: registration }, preHandler: limit }, async (request, reply) => {
      if (demoOnly()) return reply.code(403).send({ message: 'Register your school in the CampusOS workspace.' });
      if (active >= 8) return reply.header('Retry-After', '1').code(429).send({ message: 'Sign-in is busy. Try again shortly.' });
      active++;
      try {
        const details = request.body;
        const userId = randomUUID();
        const schoolId = randomUUID();
        const passwordHash = await hashPassword(details.password);
        const created = await inTransaction(pool, async (client) => {
          const user = await client.query(
            `INSERT INTO public.users (id, email, password_hash) VALUES ($1, $2, $3)
             ON CONFLICT DO NOTHING RETURNING id`,
            [userId, details.email.trim().toLowerCase(), passwordHash],
          );
          if (!user.rowCount) return null;
          await client.query(
            'INSERT INTO public.user_profiles (id, first_name, last_name, email) VALUES ($1, $2, $3, $4)',
            [userId, details.firstName.trim(), details.lastName.trim(), details.email.trim().toLowerCase()],
          );
          const token = await startSession(client, userId, readToken(request));
          await setUserContext(client, userId);
          await client.query(
            'INSERT INTO public.schools (id, name, short_name, type, address, created_by) VALUES ($1, $2, $3, $4, $5, $6)',
            [schoolId, details.schoolName.trim(), details.shortName?.trim() || null, details.schoolType, details.address?.trim() || null, userId],
          );
          await client.query('SELECT public.complete_school_onboarding($1)', [schoolId]);
          return { token, account: await getAccount(client, userId) };
        });
        if (!created) return reply.code(409).send({ message: 'An account already uses this email. Sign in instead.' });
        sendCookie(reply, created.token, sessionSeconds);
        return reply.code(201).send(created.account);
      } finally {
        active--;
      }
    });

    auth.post('/logout', async (request, reply) => {
      const token = readToken(request);
      if (token) await pool.query('DELETE FROM public.auth_sessions WHERE token_hash = $1', [hashToken(token)]);
      sendCookie(reply, '', 0);
      return reply.code(204).send();
    });
  }, { prefix: '/api/auth' });
}
