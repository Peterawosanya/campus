import { demoOnly, readDatabaseUrl } from '../config.js';
import { createDatabase } from './index.js';

async function grantPlatformAccess() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !email.includes('@')) throw new Error('Provide the email of an existing CampusOS account.');
  if (demoOnly()) throw new Error('The separate demo already includes a sample platform operator.');
  const { pool } = createDatabase(readDatabaseUrl());
  try {
    const { rowCount } = await pool.query(
      `INSERT INTO public.platform_operators (user_id)
       SELECT id FROM public.users WHERE lower(email) = $1 AND is_active AND NOT is_demo
       ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id`,
      [email],
    );
    if (!rowCount) throw new Error('No active school workspace account matches that email.');
    console.log('CampusOS platform access is ready for this account.');
  } finally {
    await pool.end();
  }
}

grantPlatformAccess().catch((error: unknown) => {
  console.error(error instanceof Error && !('code' in error) ? error.message : 'Platform access could not be granted. Check database configuration and migrations.');
  process.exitCode = 1;
});
