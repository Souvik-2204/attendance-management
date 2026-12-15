import dotenv from 'dotenv';

dotenv.config();

const parseBoolean = (value, defaultValue = false) => {
  if (value === undefined || value === null || value === '') return defaultValue;
  return String(value).toLowerCase() === 'true' || String(value) === '1';
};

export const config = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  appTimezone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
  companyName: process.env.COMPANY_NAME || 'Attendance & Payroll Co.',
  frontendUrls: (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean),
  jwtSecret: process.env.JWT_SECRET || 'dev-insecure-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  owner: {
    username: process.env.OWNER_USERNAME || 'owner',
    name: process.env.OWNER_NAME || 'Business Owner',
    password: process.env.OWNER_PASSWORD || 'ChangeMe123!',
  },
  db: {
    url: process.env.DATABASE_URL || '',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 4000),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'attendance_payroll',
    ssl: parseBoolean(process.env.DB_SSL, true),
    sslRejectUnauthorized: parseBoolean(process.env.DB_SSL_REJECT_UNAUTHORIZED, true),
    sslCa: process.env.DB_SSL_CA || '',
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  },
};
