import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { config } from '../config/env.js';
import { buildPoolOptions, getPool } from './pool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function ensureDatabaseExists() {
  if (String(process.env.USE_LOCAL_DB || '').toLowerCase() === 'true') {
    return;
  }

  const opts = buildPoolOptions();
  const dbName = opts.database;
  if (!dbName || !/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error('Invalid DB_NAME: use only letters, numbers, and underscores');
  }

  const { database: _omit, ...bootstrapOpts } = opts;
  const conn = await mysql.createConnection(bootstrapOpts);
  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
  } finally {
    await conn.end();
  }
}

/**
 * Ensures database and all tables exist and seeds the single Owner account if none exists.
 */
export async function initializeDatabase() {
  await ensureDatabaseExists();
  const pool = getPool();
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = await fs.readFile(schemaPath, 'utf8');

  const cleanedSql = schemaSql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  const statements = cleanedSql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const stmt of statements) {
    await pool.query(stmt);
  }

  // Ensure single owner account exists
  const [owners] = await pool.query('SELECT id, username FROM owners LIMIT 1');
  if (!owners || owners.length === 0) {
    const passwordHash = await bcrypt.hash(config.owner.password, 10);
    await pool.query(
      'INSERT INTO owners (username, name, password_hash) VALUES (?, ?, ?)',
      [config.owner.username.trim().toLowerCase(), config.owner.name.trim(), passwordHash]
    );
    console.log(`[db] Seeded single owner account: ${config.owner.username}`);
  }
}

// Allow running directly via `npm run init-db`
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  initializeDatabase()
    .then(() => {
      console.log('[db] Database initialization complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[db] Database initialization failed:', err.message);
      process.exit(1);
    });
}
