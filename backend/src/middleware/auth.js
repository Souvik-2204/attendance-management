import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { query } from '../db/pool.js';
import { HttpError, asyncHandler } from './errorHandler.js';

export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!token) {
    throw new HttpError(401, 'Authentication required');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new HttpError(401, 'Invalid or expired session token');
  }

  if (decoded.role === 'owner') {
    const owners = await query(
      'SELECT id, username, name FROM owners WHERE id = ? LIMIT 1',
      [decoded.sub]
    );
    if (!owners.length) {
      throw new HttpError(401, 'Owner account not found');
    }
    req.user = {
      id: owners[0].id,
      role: 'owner',
      username: owners[0].username,
      name: owners[0].name,
    };
    return next();
  }

  if (decoded.role === 'worker') {
    const workers = await query(
      'SELECT id, worker_code, name, monthly_salary, is_active FROM workers WHERE id = ? LIMIT 1',
      [decoded.sub]
    );
    if (!workers.length || !workers[0].is_active) {
      throw new HttpError(401, 'Worker account is inactive or does not exist');
    }
    req.user = {
      id: workers[0].id,
      role: 'worker',
      workerCode: workers[0].worker_code,
      name: workers[0].name,
      monthlySalary: Number(workers[0].monthly_salary),
    };
    return next();
  }

  throw new HttpError(403, 'Unsupported role');
});

export function requireOwner(req, _res, next) {
  if (!req.user || req.user.role !== 'owner') {
    return next(new HttpError(403, 'Owner access required'));
  }
  return next();
}

export function requireWorker(req, _res, next) {
  if (!req.user || req.user.role !== 'worker') {
    return next(new HttpError(403, 'Worker access required'));
  }
  return next();
}
