import { config } from './config/env.js';
import { initializeDatabase } from './db/init.js';
import { createApp } from './app.js';

function formatStartupError(err) {
  if (!err) return 'Unknown error';
  const nested = Array.isArray(err.errors)
    ? err.errors.map((e) => e?.message || e?.code || String(e)).join('; ')
    : '';
  return [err.code, err.message, nested].filter(Boolean).join(' - ') || String(err);
}

async function startServer() {
  try {
    await initializeDatabase();
    console.log('[db] Connected and schema verified.');
  } catch (err) {
    console.error(
      `[db] Startup database initialization failed (host=${config.db.url ? 'DATABASE_URL' : config.db.host}, port=${config.db.port}, db=${config.db.database}):`,
      formatStartupError(err)
    );
    process.exit(1);
  }

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`[server] Listening on port ${config.port} (${config.nodeEnv})`);
  });
}

startServer();
