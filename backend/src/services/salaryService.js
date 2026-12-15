import { query } from '../db/pool.js';
import { getEvaluatedDaysInMonth, getServerNowParts } from '../utils/time.js';

export function getMonthDateBounds(monthStr) {
  if (!/^\d{4}-\d{2}$/.test(monthStr)) {
    throw new Error('Invalid month format. Expected YYYY-MM');
  }
  const [yStr, mStr] = monthStr.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (month < 1 || month > 12) {
    throw new Error('Invalid month value');
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${monthStr}-01`,
    endDate: `${monthStr}-${String(lastDay).padStart(2, '0')}`,
  };
}

/**
 * Computes attendance and salary summary for one worker in a given YYYY-MM month.
 */
export async function getWorkerMonthlySummary(worker, monthStr, serverNow = getServerNowParts()) {
  const { startDate, endDate } = getMonthDateBounds(monthStr);
  const { totalDaysInMonth, evaluatedDays } = getEvaluatedDaysInMonth(monthStr, serverNow);

  const attendanceRows = await query(
    `SELECT id, work_date, punch_in, punch_out, total_hours, status, notes
     FROM attendance
     WHERE worker_id = ? AND work_date >= ? AND work_date <= ?
     ORDER BY work_date DESC`,
    [worker.id, startDate, endDate]
  );

  let presentDays = 0;
  let completeDays = 0;
  let incompleteDays = 0;
  let totalHours = 0;

  for (const row of attendanceRows) {
    presentDays += 1;
    if (row.status === 'COMPLETE') {
      completeDays += 1;
    } else {
      incompleteDays += 1;
    }
    if (row.total_hours !== null && row.total_hours !== undefined) {
      totalHours += Number(row.total_hours);
    }
  }

  totalHours = Number(totalHours.toFixed(2));
  const absentDays = Math.max(0, evaluatedDays - presentDays);

  const salaryRows = await query(
    `SELECT id, base_salary, bonus, deductions, net_salary, notes, updated_at
     FROM monthly_salaries
     WHERE worker_id = ? AND month = ?
     LIMIT 1`,
    [worker.id, monthStr]
  );

  const slipRows = await query(
    `SELECT id, slip_number, base_salary, bonus, deductions, net_salary, present_days, absent_days, total_hours, status, published_at, notes
     FROM salary_slips
     WHERE worker_id = ? AND month = ?
     LIMIT 1`,
    [worker.id, monthStr]
  );

  const baseSalary = salaryRows.length
    ? Number(salaryRows[0].base_salary)
    : Number(worker.monthly_salary ?? worker.monthlySalary ?? 0);
  const bonus = salaryRows.length ? Number(salaryRows[0].bonus) : 0;
  const deductions = salaryRows.length ? Number(salaryRows[0].deductions) : 0;
  const netSalary = Number(Math.max(0, baseSalary + bonus - deductions).toFixed(2));

  return {
    month: monthStr,
    totalDaysInMonth,
    evaluatedDays,
    presentDays,
    completeDays,
    incompleteDays,
    absentDays,
    totalHours,
    salary: {
      baseSalary,
      bonus,
      deductions,
      netSalary,
      notes: salaryRows[0]?.notes || '',
      isCustomized: salaryRows.length > 0,
      updatedAt: salaryRows[0]?.updated_at || null,
    },
    slip: slipRows.length
      ? {
          id: slipRows[0].id,
          slipNumber: slipRows[0].slip_number,
          status: slipRows[0].status,
          publishedAt: slipRows[0].published_at,
          baseSalary: Number(slipRows[0].base_salary),
          bonus: Number(slipRows[0].bonus),
          deductions: Number(slipRows[0].deductions),
          netSalary: Number(slipRows[0].net_salary),
          presentDays: Number(slipRows[0].present_days),
          absentDays: Number(slipRows[0].absent_days),
          totalHours: Number(slipRows[0].total_hours),
          notes: slipRows[0].notes || '',
        }
      : null,
    records: attendanceRows.map((r) => ({
      id: r.id,
      workDate: r.work_date,
      punchIn: r.punch_in,
      punchOut: r.punch_out,
      totalHours: r.total_hours !== null ? Number(r.total_hours) : null,
      status: r.status,
      notes: r.notes || '',
    })),
  };
}
