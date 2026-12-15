import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/pool.js';
import { requireAuth, requireOwner, signToken } from '../middleware/auth.js';
import { HttpError, asyncHandler } from '../middleware/errorHandler.js';

const router = express.Router();

router.post(
  '/owner/login',
  asyncHandler(async (req, res) => {
    const username = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      throw new HttpError(400, 'Username and password are required');
    }

    const rows = await query(
      'SELECT id, username, name, password_hash FROM owners WHERE username = ? LIMIT 1',
      [username]
    );

    if (!rows.length) {
      throw new HttpError(401, 'Invalid owner username or password');
    }

    const owner = rows[0];
    const valid = await bcrypt.compare(password, owner.password_hash);
    if (!valid) {
      throw new HttpError(401, 'Invalid owner username or password');
    }

    const user = {
      id: owner.id,
      role: 'owner',
      username: owner.username,
      name: owner.name,
    };

    const token = signToken(user);
    res.json({ token, user });
  })
);

router.post(
  '/worker/login',
  asyncHandler(async (req, res) => {
    const workerCode = String(req.body?.workerId || '').trim().toUpperCase();
    const password = String(req.body?.password || '');

    if (!workerCode || !password) {
      throw new HttpError(400, 'Worker ID and password are required');
    }

    const rows = await query(
      'SELECT id, worker_code, name, password_hash, monthly_salary, is_active FROM workers WHERE worker_code = ? LIMIT 1',
      [workerCode]
    );

    if (!rows.length) {
      throw new HttpError(401, 'Invalid Worker ID or password');
    }

    const worker = rows[0];
    const valid = await bcrypt.compare(password, worker.password_hash);
    if (!valid) {
      throw new HttpError(401, 'Invalid Worker ID or password');
    }

    if (!worker.is_active) {
      throw new HttpError(403, 'Your account has been deactivated. Contact the owner.');
    }

    const user = {
      id: worker.id,
      role: 'worker',
      workerCode: worker.worker_code,
      name: worker.name,
      monthlySalary: Number(worker.monthly_salary),
    };

    const token = signToken(user);
    res.json({ token, user });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  })
);

router.post(
  '/owner/change-password',
  requireAuth,
  requireOwner,
  asyncHandler(async (req, res) => {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword || newPassword.length < 6) {
      throw new HttpError(
        400,
        'Current password and a new password of at least 6 characters are required'
      );
    }

    const rows = await query('SELECT id, password_hash FROM owners WHERE id = ? LIMIT 1', [
      req.user.id,
    ]);
    if (!rows.length) {
      throw new HttpError(404, 'Owner account not found');
    }

    const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!valid) {
      throw new HttpError(401, 'Current password is incorrect');
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await query('UPDATE owners SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);

    res.json({ message: 'Owner password updated successfully' });
  })
);

export default router;
