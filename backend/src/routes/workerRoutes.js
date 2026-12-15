import express from 'express';
import { query } from '../db/pool.js';
import { requireAuth, requireWorker } from '../middleware/auth.js';
import { HttpError, asyncHandler } from '../middleware/errorHandler.js';
import { getWorkerMonthlySummary } from '../services/salaryService.js';
import { generateSalarySlipPdf } from '../services/pdfService.js';
import { computeHoursBetween, getServerNowParts } from '../utils/time.js';

const router = express.Router();
router.use(requireAuth, requireWorker);

function formatAttendance(r) {
  if (!r) return null;
  return {
    id: r.id,
    workDate: r.work_date,
    punchIn: r.punch_in,
    punchOut: r.punch_out,
    totalHours: r.total_hours !== null ? Number(r.total_hours) : null,
    status: r.status,
    notes: r.notes || '',
  };
}

router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const serverNow = getServerNowParts();

    const todayRows = await query(
      'SELECT * FROM attendance WHERE worker_id = ? AND work_date = ? LIMIT 1',
      [req.user.id, serverNow.workDate]
    );

    const summary = await getWorkerMonthlySummary(
      { id: req.user.id, monthly_salary: req.user.monthlySalary },
      serverNow.month,
      serverNow
    );

    res.json({
      serverTime: serverNow,
      worker: req.user,
      todayAttendance: formatAttendance(todayRows[0] || null),
      monthSummary: {
        month: summary.month,
        presentDays: summary.presentDays,
        absentDays: summary.absentDays,
        incompleteDays: summary.incompleteDays,
        totalHours: summary.totalHours,
        salary: summary.salary,
        slip: summary.slip,
      },
    });
  })
);

router.post(
  '/attendance/punch-in',
  asyncHandler(async (req, res) => {
    // Always use backend server clock, never client device time
    const serverNow = getServerNowParts();

    const existing = await query(
      'SELECT id, punch_in, punch_out, status FROM attendance WHERE worker_id = ? AND work_date = ? LIMIT 1',
      [req.user.id, serverNow.workDate]
    );

    if (existing.length) {
      throw new HttpError(409, 'Duplicate punch-in blocked: you have already punched in today');
    }

    const result = await query(
      `INSERT INTO attendance (worker_id, work_date, punch_in, status)
       VALUES (?, ?, ?, 'INCOMPLETE')`,
      [req.user.id, serverNow.workDate, serverNow.dateTime]
    );

    const [created] = await query('SELECT * FROM attendance WHERE id = ? LIMIT 1', [
      result.insertId,
    ]);

    res.status(201).json({
      message: 'Punched in successfully',
      serverTime: serverNow,
      attendance: formatAttendance(created),
    });
  })
);

router.post(
  '/attendance/punch-out',
  asyncHandler(async (req, res) => {
    // Always use backend server clock, never client device time
    const serverNow = getServerNowParts();

    const rows = await query(
      'SELECT * FROM attendance WHERE worker_id = ? AND work_date = ? LIMIT 1',
      [req.user.id, serverNow.workDate]
    );

    if (!rows.length) {
      throw new HttpError(400, 'Invalid punch-out: you have not punched in today');
    }

    const record = rows[0];
    if (record.punch_out !== null) {
      throw new HttpError(409, 'Invalid punch-out: you have already punched out today');
    }

    const totalHours = computeHoursBetween(record.punch_in, serverNow.dateTime);
    if (totalHours === null) {
      throw new HttpError(400, 'Invalid punch-out timestamp relative to punch-in');
    }

    await query(
      `UPDATE attendance
       SET punch_out = ?, total_hours = ?, status = 'COMPLETE'
       WHERE id = ? AND worker_id = ?`,
      [serverNow.dateTime, totalHours, record.id, req.user.id]
    );

    const [updated] = await query('SELECT * FROM attendance WHERE id = ? LIMIT 1', [record.id]);

    res.json({
      message: 'Punched out successfully',
      serverTime: serverNow,
      attendance: formatAttendance(updated),
    });
  })
);

router.get(
  '/attendance',
  asyncHandler(async (req, res) => {
    const serverNow = getServerNowParts();
    const month = String(req.query.month || serverNow.month);
    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw new HttpError(400, 'Invalid month format. Expected YYYY-MM');
    }

    const summary = await getWorkerMonthlySummary(
      { id: req.user.id, monthly_salary: req.user.monthlySalary },
      month,
      serverNow
    );

    res.json({
      serverTime: serverNow,
      month: summary.month,
      presentDays: summary.presentDays,
      absentDays: summary.absentDays,
      completeDays: summary.completeDays,
      incompleteDays: summary.incompleteDays,
      evaluatedDays: summary.evaluatedDays,
      totalHours: summary.totalHours,
      records: summary.records,
    });
  })
);

router.get(
  '/salary',
  asyncHandler(async (req, res) => {
    const serverNow = getServerNowParts();
    const month = String(req.query.month || serverNow.month);
    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw new HttpError(400, 'Invalid month format. Expected YYYY-MM');
    }

    const summary = await getWorkerMonthlySummary(
      { id: req.user.id, monthly_salary: req.user.monthlySalary },
      month,
      serverNow
    );

    res.json({
      month: summary.month,
      presentDays: summary.presentDays,
      absentDays: summary.absentDays,
      totalHours: summary.totalHours,
      salary: summary.salary,
      slip: summary.slip && summary.slip.status === 'PUBLISHED' ? summary.slip : null,
    });
  })
);

router.get(
  '/salary-slips',
  asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT id, month, slip_number, base_salary, bonus, deductions, net_salary,
              present_days, absent_days, total_hours, notes, status, published_at
       FROM salary_slips
       WHERE worker_id = ? AND status = 'PUBLISHED'
       ORDER BY month DESC`,
      [req.user.id]
    );

    res.json({
      slips: rows.map((s) => ({
        id: s.id,
        month: s.month,
        slipNumber: s.slip_number,
        baseSalary: Number(s.base_salary),
        bonus: Number(s.bonus),
        deductions: Number(s.deductions),
        netSalary: Number(s.net_salary),
        presentDays: Number(s.present_days),
        absentDays: Number(s.absent_days),
        totalHours: Number(s.total_hours),
        notes: s.notes || '',
        status: s.status,
        publishedAt: s.published_at,
      })),
    });
  })
);

router.get(
  '/salary-slips/:id/pdf',
  asyncHandler(async (req, res) => {
    const slipId = Number(req.params.id);
    if (!Number.isInteger(slipId) || slipId <= 0) {
      throw new HttpError(400, 'Invalid salary slip ID');
    }

    // Strict ownership & published-only enforcement
    const rows = await query(
      `SELECT s.*, w.worker_code, w.name AS worker_name
       FROM salary_slips s
       JOIN workers w ON w.id = s.worker_id
       WHERE s.id = ? AND s.worker_id = ? AND s.status = 'PUBLISHED'
       LIMIT 1`,
      [slipId, req.user.id]
    );

    if (!rows.length) {
      throw new HttpError(404, 'Published salary slip not found');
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
