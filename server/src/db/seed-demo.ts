import { demoOnly, readDatabaseUrl } from '../config.js';
import { seedDemoClassroom } from './seed-demo-classroom.js';
import { hashPassword } from '../auth/password.js';
import { createDatabase, inTransaction, setUserContext } from './index.js';

const demoUsers = [
  ['platform', 'Platform', 'platform_admin'],
  ['owner', 'Owner', 'school_owner'],
  ['admin', 'Admin', 'school_admin'],
  ['academic', 'Academic', 'academic_admin'],
  ['bursar', 'Bursar', 'bursar'],
  ['teacher', 'Teacher', 'teacher'],
  ['parent', 'Parent', 'parent'],
  ['student', 'Student', 'student'],
] as const;
const schoolId = 'c0000000-0000-4000-8000-000000000001';
const userId = (index: number) => 'c0000000-0000-4000-8001-' + String(index + 1).padStart(12, '0');

async function seedDemo() {
  const databaseUrl = readDatabaseUrl();
  if (!demoOnly() || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(databaseUrl).hostname)) {
    throw new Error('Demo accounts can only be seeded into a local development database.');
  }
  const { pool } = createDatabase(databaseUrl);
  try {
    const password = await hashPassword('cedarfield2026');
    await inTransaction(pool, async (client) => {
      const existingAccounts = await client.query('SELECT 1 FROM public.users WHERE NOT is_demo LIMIT 1');
      if (existingAccounts.rowCount) throw new Error('Use a separate database for the Cedarfield demo.');
      for (const [index, [name, firstName]] of demoUsers.entries()) {
        const id = userId(index);
        const email = name + '@cedarfield.edu.ng';
        const row = await client.query(
          `INSERT INTO public.users (id, email, password_hash, is_demo) VALUES ($1, $2, $3, true)
           ON CONFLICT (id) DO UPDATE SET password_hash = EXCLUDED.password_hash
           WHERE users.is_demo AND users.email = EXCLUDED.email RETURNING id`,
          [id, email, password],
        );
        if (!row.rowCount) throw new Error('Existing accounts conflict with the demo accounts.');
        await client.query(
          'INSERT INTO public.user_profiles (id, first_name, last_name, email) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
          [id, firstName, 'Cedarfield', email],
        );
      }
      const school = await client.query(
        `INSERT INTO public.schools (id, name, short_name, created_by) VALUES ($1, 'Cedarfield Academy', 'CFA', $2)
         ON CONFLICT (id) DO NOTHING RETURNING id`,
        [schoolId, userId(1)],
      );
      if (!school.rowCount) {
        const existing = await client.query('SELECT 1 FROM public.schools WHERE id = $1 AND created_by = $2', [schoolId, userId(1)]);
        if (!existing.rowCount) throw new Error('An existing school conflicts with the demo school.');
      }
      for (const [index, [, , role]] of demoUsers.entries()) {
        await client.query(
          `INSERT INTO public.school_memberships (school_id, user_id, role) VALUES ($1, $2, $3)
           ON CONFLICT (school_id, user_id, role) DO NOTHING`,
          [schoolId, userId(index), role],
        );
      }
      if (school.rowCount) {
        await setUserContext(client, userId(1));
        await client.query('SELECT public.complete_school_onboarding($1)', [schoolId]);
        await client.query('RESET ROLE');
      }
      await client.query('INSERT INTO public.platform_operators (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId(0)]);
      await seedDemoClassroom(client, schoolId, userId(1), userId(5));
    });
    console.log('Cedarfield demo accounts are ready.');
  } finally {
    await pool.end();
  }
}

seedDemo().catch((error: unknown) => {
  console.error('Demo setup failed. Check the local database, its migrations, and existing demo accounts.');
  if (error && typeof error === 'object' && 'code' in error) console.error('Database error code:', error.code);
  process.exitCode = 1;
});
