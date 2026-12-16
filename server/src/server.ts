import { createApp } from './app.js';
import { readServerConfig } from './config.js';

async function start() {
  let config: ReturnType<typeof readServerConfig>;
  try {
    config = readServerConfig();
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
    return;
  }

  const app = createApp(config.databaseUrl);
  try {
    await app.listen({ port: config.port, host: config.host });
  } catch {
    app.log.error('CampusOS API failed to listen. Check HOST and PORT.');
    process.exitCode = 1;
    await app.close();
    return;
  }

  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    try {
      await app.close();
    } catch {
      app.log.error('CampusOS API could not shut down cleanly.');
      process.exitCode = 1;
    }
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

void start();
