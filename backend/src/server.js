import { config } from './config/env.js';
import { initializeDatabase } from './db/init.js';
import { createApp } from './app.js';

async function startServer() {
  try {
    await initializeDatabase();
    console.log('[db] Connected and schema verified.');
  } catch (err) {
    console.error('[db] Startup database initialization failed:', err.message);
    process.exit(1);
  }

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`[server] Listening on port ${config.port} (${config.nodeEnv})`);
  });
}

startServer();
