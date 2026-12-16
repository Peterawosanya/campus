import 'dotenv/config';

export function readDatabaseUrl(env = process.env) {
  try {
    const url = new URL(env.DATABASE_URL ?? '');
    if (['postgres:', 'postgresql:'].includes(url.protocol) && url.hostname && url.pathname.length > 1) {
      return url.href;
    }
  } catch {
    // Report the setting name without echoing credentials.
  }
  throw new Error('DATABASE_URL must be a PostgreSQL URL with a host and database name.');
}

export function readServerConfig(env = process.env) {
  const rawPort = env.PORT ?? '3001';
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535.');
  }
  const host = env.HOST ?? '127.0.0.1';
  if (!host.trim() || /\s/.test(host)) {
    throw new Error('HOST must be a hostname or IP address.');
  }
  if (demoOnly(env) && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw new Error('The Cedarfield demo must bind to a loopback host.');
  }
  return { port, host, databaseUrl: readDatabaseUrl(env) };
}

export function demoOnly(env = process.env) {
  return env.NODE_ENV !== 'production' && env.CAMPUS_DEMO_ONLY === 'true';
}
