import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/pool.js';
import { requireAuth, requireOwner } from '../middleware/auth.js';
import { HttpError, asyncHandler } from '../middleware/errorHandler.js';
import { getWorkerMonthlySummary } from '../services/salaryService.js';
import { generateSalarySlipPdf } from '../services/pdfService.js';
import { computeHoursBetween, getServerNowParts } from '../utils/time.js';

const router = express.Router();
router.use(requireAuth, requireOwner);

function validateMonth(month) {
  if (!/^\d{4}-\d{2}$/.test(month)) {
    throw new HttpError(400, 'Invalid month format. Expected YYYY-MM');
  }
  const m = Number(month.split('-')[1]);
  if (m < 1 || m > 12) {
    throw new HttpError(400, 'Invalid month value');
  }
}

function validateDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new HttpError(400, 'Invalid date format. Expected YYYY-MM-DD');
  }
}

function formatWorkerRow(w) {
  return {
    id: w.id,
    workerCode: w.worker_code,
    name: w.name,
    monthlySalary: Number(w.monthly_salary),
    isActive: Boolean(w.is_active),
    createdAt: w.created_at,
    updatedAt: w.updated_at,
  };
}

function formatAttendanceRow(r) {
  return {
    id: r.id,
    workerId: r.worker_id,
    workerCode: r.worker_code,
    workerName: r.worker_name,
    isActive: Boolean(r.is_active),
    workDate: r.work_date,
    punchIn: r.punch_in,
    punchOut: r.punch_out,
    totalHours: r.total_hours !== null ? Number(r.total_hours) : null,
    status: r.status,
    notes: r.notes || '',
  };
}

async function publishSlipForWorker(worker, monthStr, serverNow) {
  const summary = await getWorkerMonthlySummary(worker, monthStr, serverNow);
  const slipNumber = `SLIP-${monthStr.replace('-', '')}-${worker.worker_code}`;

  await query(
    `INSERT INTO salary_slips
       (worker_id, month, slip_number, base_salary, bonus, deductions, net_salary, present_days, absent_days, total_hours, notes, status, published_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PUBLISHED', ?)
     ON DUPLICATE KEY UPDATE
       base_salary = VALUES(base_salary),
       bonus = VALUES(bonus),
       deductions = VALUES(deductions),
       net_salary = VALUES(net_salary),
       present_days = VALUES(present_days),
       absent_days = VALUES(absent_days),
       total_hours = VALUES(total_hours),
       notes = VALUES(notes),
       status = 'PUBLISHED',
       published_at = VALUES(published_at)`,
    [
      worker.id,
      monthStr,
      slipNumber,
      summary.salary.baseSalary,
      summary.salary.bonus,
      summary.salary.deductions,
      summary.salary.netSalary,
      summary.presentDays,
      summary.absentDays,
      summary.totalHours,
      summary.salary.notes || null,
      serverNow.dateTime,
    ]
  );

  const [slip] = await query('SELECT * FROM salary_slips WHERE worker_id = ? AND month = ? LIMIT 1', [
    worker.id,
    monthStr,
  ]);
  return slip;
}

router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const serverNow = getServerNowParts();

    const [workerStats] = await query(
      `SELECT
         COUNT(*) AS total_workers,
         SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_workers
       FROM workers`
    );

    const [todayStats] = await query(
      `SELECT
         COUNT(*) AS punched_in_today,
         SUM(CASE WHEN status = 'COMPLETE' THEN 1 ELSE 0 END) AS completed_today,
         SUM(CASE WHEN status = 'INCOMPLETE' THEN 1 ELSE 0 END) AS active_shift_today
       FROM attendance
       WHERE work_date = ?`,
      [serverNow.workDate]
    );

    const [incompleteStats] = await query(
      `SELECT COUNT(*) AS incomplete_total
       FROM attendance
       WHERE status = 'INCOMPLETE' OR punch_out IS NULL`
    );

    const activeWorkers = Number(workerStats?.active_workers || 0);
    const punchedInToday = Number(todayStats?.punched_in_today || 0);

    res.json({
      serverTime: serverNow,
      stats: {
        totalWorkers: Number(workerStats?.total_workers || 0),
        activeWorkers,
        punchedInToday,
        completedToday: Number(todayStats?.completed_today || 0),
        activeShiftToday: Number(todayStats?.active_shift_today || 0),
        absentToday: Math.max(0, activeWorkers - punchedInToday),
        incompleteRecords: Number(incompleteStats?.incomplete_total || 0),
      },
    });
  })
);

router.get(
  '/workers',
  asyncHandler(async (req, res) => {
    const activeFilter = String(req.query.active || 'all').toLowerCase();
    const search = String(req.query.search || '').trim();

    const conditions = [];
    const params = [];

    if (activeFilter === 'true' || activeFilter === '1') {
      conditions.push('is_active = 1');
    } else if (activeFilter === 'false' || activeFilter === '0') {
      conditions.push('is_active = 0');
    }

    if (search) {
      conditions.push('(worker_code LIKE ? OR name LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }

    const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await query(
      `SELECT id, worker_code, name, monthly_salary, is_active, created_at, updated_at
       FROM workers
       ${whereSql}
       ORDER BY is_active DESC, name ASC`,
      params
    );

    res.json({ workers: rows.map(formatWorkerRow) });
  })
);

router.post(
  '/workers',
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const workerCode = String(req.body?.workerId || '').trim().toUpperCase();
    const password = String(req.body?.password || '');
    const monthlySalary = Number(req.body?.monthlySalary);

    if (!name || !workerCode) {
      throw new HttpError(400, 'Worker name and unique Worker ID are required');
    }
    if (!/^[A-Z0-9_-]{2,50}$/.test(workerCode)) {
      throw new HttpError(
        400,
        'Worker ID must be 2-50 characters using letters, numbers, hyphens, or underscores'
      );
    }
    if (password.length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters');
    }
    if (!Number.isFinite(monthlySalary) || monthlySalary < 0) {
      throw new HttpError(400, 'Monthly salary must be a valid non-negative number');
    }

    const existing = await query('SELECT id FROM workers WHERE worker_code = ? LIMIT 1', [workerCode]);
    if (existing.length) {
      throw new HttpError(409, `Worker ID "${workerCode}" already exists`);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await query(
      'INSERT INTO workers (worker_code, name, password_hash, monthly_salary, is_active) VALUES (?, ?, ?, ?, 1)',
      [workerCode, name, passwordHash, monthlySalary.toFixed(2)]
    );

    const [created] = await query(
      'SELECT id, worker_code, name, monthly_salary, is_active, created_at, updated_at FROM workers WHERE id = ? LIMIT 1',
      [result.insertId]
    );

    res.status(201).json({ worker: formatWorkerRow(created) });
  })
);

router.patch(
  '/workers/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new HttpError(400, 'Invalid worker ID');
    }

    const existingRows = await query('SELECT * FROM workers WHERE id = ? LIMIT 1', [id]);
    if (!existingRows.length) {
      throw new HttpError(404, 'Worker not found');
    }
    const existing = existingRows[0];

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const workerCode =
      req.body?.workerId !== undefined
        ? String(req.body.workerId).trim().toUpperCase()
        : existing.worker_code;
    const monthlySalary =
      req.body?.monthlySalary !== undefined
        ? Number(req.body.monthlySalary)
        : Number(existing.monthly_salary);
    const isActive =
      req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active;

    if (!name || !/^[A-Z0-9_-]{2,50}$/.test(workerCode)) {
      throw new HttpError(400, 'Valid worker name and Worker ID are required');
    }
    if (!Number.isFinite(monthlySalary) || monthlySalary < 0) {
      throw new HttpError(400, 'Monthly salary must be a valid non-negative number');
    }

    if (workerCode !== existing.worker_code) {
      const dup = await query('SELECT id FROM workers WHERE worker_code = ? AND id != ? LIMIT 1', [
        workerCode,
        id,
      ]);
      if (dup.length) {
        throw new HttpError(409, `Worker ID "${workerCode}" is already in use`);
      }
    }

    await query(
      'UPDATE workers SET worker_code = ?, name = ?, monthly_salary = ?, is_active = ? WHERE id = ?',
      [workerCode, name, monthlySalary.toFixed(2), isActive, id]
    );

    const [updated] = await query(
      'SELECT id, worker_code, name, monthly_salary, is_active, created_at, updated_at FROM workers WHERE id = ? LIMIT 1',
      [id]
    );
    res.json({ worker: formatWorkerRow(updated) });
  })
);

router.post(
  '/workers/:id/reset-password',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const newPassword = String(req.body?.newPassword || '');

    if (!Number.isInteger(id) || id <= 0) {
      throw new HttpError(400, 'Invalid worker ID');
    }
    if (newPassword.length < 6) {
      throw new HttpError(400, 'New password must be at least 6 characters');
    }

    const existing = await query('SELECT id, worker_code FROM workers WHERE id = ? LIMIT 1', [id]);
    if (!existing.length) {
      throw new HttpError(404, 'Worker not found');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await query('UPDATE workers SET password_hash = ? WHERE id = ?', [passwordHash, id]);

    res.json({ message: `Password reset for ${existing[0].worker_code}` });
  })
);

router.get(
  '/attendance',
  asyncHandler(async (req, res) => {
    const { date, month, workerId, status } = req.query;
    const conditions = [];
    const params = [];

    if (date) {
      validateDate(String(date));
      conditions.push('a.work_date = ?');
      params.push(String(date));
    }
    if (month) {
      validateMonth(String(month));
      conditions.push('a.work_date >= ? AND a.work_date <= ?');
      params.push(`${month}-01`, `${month}-31`);
    }
    if (workerId) {
      conditions.push('a.worker_id = ?');
      params.push(Number(workerId));
    }
    if (status && ['COMPLETE', 'INCOMPLETE'].includes(String(status).toUpperCase())) {
      conditions.push('a.status = ?');
      params.push(String(status).toUpperCase());
    }

    const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await query(
      `SELECT a.*, w.worker_code, w.name AS worker_name, w.is_active
       FROM attendance a
       JOIN workers w ON w.id = a.worker_id
       ${whereSql}
       ORDER BY a.work_date DESC, a.punch_in DESC
       LIMIT 500`,
      params
    );

    res.json({ records: rows.map(formatAttendanceRow) });
  })
);

router.get(
  '/attendance/incomplete',
  asyncHandler(async (_req, res) => {
    const rows = await query(
      `SELECT a.*, w.worker_code, w.name AS worker_name, w.is_active
       FROM attendance a
       JOIN workers w ON w.id = a.worker_id
       WHERE a.status = 'INCOMPLETE' OR a.punch_out IS NULL
       ORDER BY a.work_date DESC, a.punch_in DESC`
    );

    res.json({ records: rows.map(formatAttendanceRow) });
  })
);

router.patch(
  '/attendance/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new HttpError(400, 'Invalid attendance record ID');
    }

    const existingRows = await query('SELECT * FROM attendance WHERE id = ? LIMIT 1', [id]);
    if (!existingRows.length) {
      throw new HttpError(404, 'Attendance record not found');
    }
    const existing = existingRows[0];

    let punchOut = existing.punch_out;
    if (req.body?.punchOut !== undefined) {
      const raw = String(req.body.punchOut).trim();
      if (/^\d{2}:\d{2}(:\d{2})?$/.test(raw)) {
        const hhmmss = raw.length === 5 ? `${raw}:00` : raw;
        punchOut = `${existing.work_date} ${hhmmss}`;
      } else if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(raw)) {
        const normalized = raw.replace('T', ' ');
        punchOut = normalized.length === 16 ? `${normalized}:00` : normalized;
      } else {
        throw new HttpError(
          400,
          'Invalid punchOut format. Use HH:mm or YYYY-MM-DD HH:mm:ss'
        );
      }
    }

    const notes = req.body?.notes !== undefined ? String(req.body.notes).trim() : existing.notes;
    let totalHours = existing.total_hours;
    let status = existing.status;

    if (punchOut) {
      const computed = computeHoursBetween(existing.punch_in, punchOut);
      if (computed === null) {
        throw new HttpError(400, 'Punch-out time cannot be earlier than punch-in time');
      }
      totalHours = computed;
      status = 'COMPLETE';
    }

    await query(
      'UPDATE attendance SET punch_out = ?, total_hours = ?, status = ?, notes = ? WHERE id = ?',
      [punchOut, totalHours, status, notes || null, id]
    );

    const [updated] = await query(
      `SELECT a.*, w.worker_code, w.name AS worker_name, w.is_active
       FROM attendance a
       JOIN workers w ON w.id = a.worker_id
       WHERE a.id = ? LIMIT 1`,
      [id]
    );

    res.json({ record: formatAttendanceRow(updated) });
  })
);

router.get(
  '/reports/daily',
  asyncHandler(async (req, res) => {
    const serverNow = getServerNowParts();
    const date = String(req.query.date || serverNow.workDate);
    validateDate(date);

    const workers = await query(
      'SELECT id, worker_code, name, monthly_salary, is_active FROM workers WHERE is_active = 1 ORDER BY name ASC'
    );
    const records = await query(
      `SELECT a.*, w.worker_code, w.name AS worker_name, w.is_active
       FROM attendance a
       JOIN workers w ON w.id = a.worker_id
       WHERE a.work_date = ?`,
      [date]
    );

    const byWorkerId = new Map(records.map((r) => [r.worker_id, r]));
    const rows = workers.map((w) => {
      const rec = byWorkerId.get(w.id);
      return {
        workerId: w.id,
        workerCode: w.worker_code,
        workerName: w.name,
        attendanceId: rec?.id || null,
        workDate: date,
        punchIn: rec?.punch_in || null,
        punchOut: rec?.punch_out || null,
        totalHours: rec?.total_hours !== null && rec?.total_hours !== undefined ? Number(rec.total_hours) : null,
        status: rec ? rec.status : 'ABSENT',
      };
    });

    // Include inactive workers who still punched in on that historical date
    for (const rec of records) {
      if (!workers.some((w) => w.id === rec.worker_id)) {
        rows.push({
          workerId: rec.worker_id,
          workerCode: rec.worker_code,
          workerName: `${rec.worker_name} (Inactive)`,
          attendanceId: rec.id,
          workDate: date,
          punchIn: rec.punch_in,
          punchOut: rec.punch_out,
          totalHours: rec.total_hours !== null ? Number(rec.total_hours) : null,
          status: rec.status,
        });
      }
    }

    const summary = {
      date,
      totalWorkers: rows.length,
      presentCount: rows.filter((r) => r.status !== 'ABSENT').length,
      completeCount: rows.filter((r) => r.status === 'COMPLETE').length,
      incompleteCount: rows.filter((r) => r.status === 'INCOMPLETE').length,
      absentCount: rows.filter((r) => r.status === 'ABSENT').length,
      totalHours: Number(rows.reduce((sum, r) => sum + (r.totalHours || 0), 0).toFixed(2)),
    };

    res.json({ summary, rows });
  })
);

router.get(
  '/reports/monthly',
  asyncHandler(async (req, res) => {
    const serverNow = getServerNowParts();
    const month = String(req.query.month || serverNow.month);
    validateMonth(month);

    const workers = await query(
      'SELECT id, worker_code, name, monthly_salary, is_active FROM workers ORDER BY is_active DESC, name ASC'
    );

    const rows = [];
    for (const w of workers) {
      const summary = await getWorkerMonthlySummary(w, month, serverNow);
      rows.push({
        workerId: w.id,
        workerCode: w.worker_code,
        workerName: w.name,
        isActive: Boolean(w.is_active),
        presentDays: summary.presentDays,
        completeDays: summary.completeDays,
        incompleteDays: summary.incompleteDays,
        absentDays: summary.absentDays,
        evaluatedDays: summary.evaluatedDays,
        totalHours: summary.totalHours,
        baseSalary: summary.salary.baseSalary,
        netSalary: summary.salary.netSalary,
      });
    }

    res.json({
      month,
      serverNow,
      rows,
    });
  })
);

router.get(
  '/salaries',
  asyncHandler(async (req, res) => {
    const serverNow = getServerNowParts();
    const month = String(req.query.month || serverNow.month);
    validateMonth(month);

    const workers = await query(
      'SELECT id, worker_code, name, monthly_salary, is_active FROM workers ORDER BY is_active DESC, name ASC'
    );

    const items = [];
    for (const w of workers) {
      const summary = await getWorkerMonthlySummary(w, month, serverNow);
      items.push({
        workerId: w.id,
        workerCode: w.worker_code,
        workerName: w.name,
        isActive: Boolean(w.is_active),
        defaultMonthlySalary: Number(w.monthly_salary),
        month,
        presentDays: summary.presentDays,
        absentDays: summary.absentDays,
        incompleteDays: summary.incompleteDays,
        totalHours: summary.totalHours,
        salary: summary.salary,
        slip: summary.slip,
      });
    }

    res.json({ month, items });
  })
);

router.put(
  '/salaries/:workerId',
  asyncHandler(async (req, res) => {
    const workerId = Number(req.params.workerId);
    const serverNow = getServerNowParts();
    const month = String(req.body?.month || serverNow.month);
    validateMonth(month);

    const workers = await query('SELECT * FROM workers WHERE id = ? LIMIT 1', [workerId]);
    if (!workers.length) {
      throw new HttpError(404, 'Worker not found');
    }
    const worker = workers[0];

    const baseSalary = Number(req.body?.baseSalary ?? worker.monthly_salary);
    const bonus = Number(req.body?.bonus ?? 0);
    const deductions = Number(req.body?.deductions ?? 0);
    const notes = String(req.body?.notes || '').trim();
    const updateDefaultSalary = Boolean(req.body?.updateDefaultSalary);

    if (
      !Number.isFinite(baseSalary) ||
      baseSalary < 0 ||
      !Number.isFinite(bonus) ||
      bonus < 0 ||
      !Number.isFinite(deductions) ||
      deductions < 0
    ) {
      throw new HttpError(400, 'Salary, bonus, and deductions must be non-negative numbers');
    }

    if (updateDefaultSalary) {
      await query('UPDATE workers SET monthly_salary = ? WHERE id = ?', [
        baseSalary.toFixed(2),
        workerId,
      ]);
      worker.monthly_salary = baseSalary;
    }

    const summary = await getWorkerMonthlySummary(worker, month, serverNow);
    const netSalary = Number(Math.max(0, baseSalary + bonus - deductions).toFixed(2));

    await query(
      `INSERT INTO monthly_salaries
         (worker_id, month, base_salary, bonus, deductions, net_salary, present_days, absent_days, total_hours, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         base_salary = VALUES(base_salary),
         bonus = VALUES(bonus),
         deductions = VALUES(deductions),
         net_salary = VALUES(net_salary),
         present_days = VALUES(present_days),
         absent_days = VALUES(absent_days),
         total_hours = VALUES(total_hours),
         notes = VALUES(notes)`,
      [
        workerId,
        month,
        baseSalary.toFixed(2),
        bonus.toFixed(2),
        deductions.toFixed(2),
        netSalary.toFixed(2),
        summary.presentDays,
        summary.absentDays,
        summary.totalHours,
        notes || null,
      ]
    );

    const updatedSummary = await getWorkerMonthlySummary(worker, month, serverNow);
    res.json({
      message: `Salary updated for ${worker.worker_code} (${month})`,
      summary: updatedSummary,
    });
  })
);

router.post(
  '/salary-slips/publish',
  asyncHandler(async (req, res) => {
    const serverNow = getServerNowParts();
    const month = String(req.body?.month || serverNow.month);
    validateMonth(month);

    const workerId = req.body?.workerId ? Number(req.body.workerId) : null;
    const publishAll = Boolean(req.body?.publishAll);

    if (!workerId && !publishAll) {
      throw new HttpError(400, 'Provide workerId or set publishAll: true');
    }

    let targets;
    if (workerId) {
      targets = await query('SELECT * FROM workers WHERE id = ? LIMIT 1', [workerId]);
      if (!targets.length) {
        throw new HttpError(404, 'Worker not found');
      }
    } else {
      targets = await query('SELECT * FROM workers WHERE is_active = 1 ORDER BY name ASC');
    }

    const published = [];
    for (const worker of targets) {
      const slip = await publishSlipForWorker(worker, month, serverNow);
      published.push(slip);
    }

    res.status(201).json({
      message: `Published ${published.length} salary slip(s) for ${month}`,
      count: published.length,
    });
  })
);

router.get(
  '/salary-slips',
  asyncHandler(async (req, res) => {
    const month = req.query.month ? String(req.query.month) : null;
    if (month) validateMonth(month);

    const rows = await query(
      `SELECT s.*, w.worker_code, w.name AS worker_name
       FROM salary_slips s
       JOIN workers w ON w.id = s.worker_id
       ${month ? 'WHERE s.month = ?' : ''}
       ORDER BY s.month DESC, w.name ASC`,
      month ? [month] : []
    );

    res.json({ slips: rows });
  })
);

router.get(
  '/salary-slips/:id/pdf',
  asyncHandler(async (req, res) => {
    const slipId = Number(req.params.id);
    if (!Number.isInteger(slipId) || slipId <= 0) {
      throw new HttpError(400, 'Invalid salary slip ID');
    }

    const rows = await query(
      `SELECT s.*, w.worker_code, w.name AS worker_name
       FROM salary_slips s
       JOIN workers w ON w.id = s.worker_id
       WHERE s.id = ? LIMIT 1`,
      [slipId]
    );

    if (!rows.length) {
      throw new HttpError(404, 'Salary slip not found');
    }

    const slip = rows[0];
    const pdfBuffer = await generateSalarySlipPdf({
      slip,
      worker: { worker_code: slip.worker_code, name: slip.worker_name },
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${slip.slip_number}.pdf"`
    );
    res.send(pdfBuffer);
  })
);

export default router;
