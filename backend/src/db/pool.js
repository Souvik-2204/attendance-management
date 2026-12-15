import fs from 'node:fs';
import mysql from 'mysql2/promise';
import { config } from '../config/env.js';
import { createLocalJsonPool } from './localJsonPool.js';

let poolInstance = null;

export function buildPoolOptions() {
  const sslConfig = config.db.ssl
    ? {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: config.db.sslRejectUnauthorized,
        ...(config.db.sslCa ? { ca: fs.readFileSync(config.db.sslCa, 'utf8') } : {}),
      }
    : undefined;

  if (config.db.url) {
    const parsed = new URL(config.db.url);
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 4000),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\//, '') || config.db.database,
      waitForConnections: true,
      connectionLimit: config.db.connectionLimit,
      queueLimit: 0,
      dateStrings: true,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
      ...(sslConfig ? { ssl: sslConfig } : {}),
    };
  }

  return {
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    waitForConnections: true,
    connectionLimit: config.db.connectionLimit,
    queueLimit: 0,
    dateStrings: true,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    ...(sslConfig ? { ssl: sslConfig } : {}),
  };
}

export function getPool() {
  if (!poolInstance) {
    if (String(process.env.USE_LOCAL_DB || '').toLowerCase() === 'true') {
      console.warn('[db] USE_LOCAL_DB=true — using local JSON database (.local-db.json)');
      poolInstance = createLocalJsonPool();
    } else {
      poolInstance = mysql.createPool(buildPoolOptions());
    }
  }
  return poolInstance;
}

export function setPool(customPool) {
  poolInstance = customPool;
}

export async function query(sql, params = []) {
  const pool = getPool();
  const [rows] = await pool.execute(sql, params);
  return rows;
}

export async function testDatabaseConnection() {
  const pool = getPool();
  const [rows] = await pool.query('SELECT 1 AS ok');
  return rows?.[0]?.ok === 1;
}
