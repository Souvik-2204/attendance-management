import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import bcrypt from 'bcryptjs';
import { setPool } from '../src/db/pool.js';
import { createApp } from '../src/app.js';
import { getServerNowParts } from '../src/utils/time.js';

/**
 * Lightweight MySQL-compatible in-memory test pool exercising the exact Express routes,
 * auth middleware, bcrypt hashing, attendance state machine, salary calculation, and PDF output.
 */
function createInMemoryPool(seedOwnerHash) {
  const state = {
    owners: [
      {
        id: 1,
        username: 'owner',
        name: 'Business Owner',
        password_hash: seedOwnerHash,
      },
    ],
    workers: [],
    attendance: [],
    monthly_salaries: [],
    salary_slips: [],
    seq: { workers: 1, attendance: 1, monthly_salaries: 1, salary_slips: 1 },
  };

  async function execute(sql, params = []) {
    const q = sql.replace(/\s+/g, ' ').trim();

    if (q === 'SELECT 1 AS ok') {
      return [[{ ok: 1 }], []];
    }

    // Owners
    if (q.startsWith('SELECT id, username, name, password_hash FROM owners WHERE username = ?')) {
      return [state.owners.filter((o) => o.username === params[0]), []];
    }
    if (q.startsWith('SELECT id, username, name FROM owners WHERE id = ?')) {
      return [state.owners.filter((o) => o.id === Number(params[0])), []];
    }
    if (q.startsWith('SELECT id, password_hash FROM owners WHERE id = ?')) {
      return [state.owners.filter((o) => o.id === Number(params[0])), []];
    }
    if (q.startsWith('UPDATE owners SET password_hash = ? WHERE id = ?')) {
      const owner = state.owners.find((o) => o.id === Number(params[1]));
      if (owner) owner.password_hash = params[0];
      return [{ affectedRows: owner ? 1 : 0 }, []];
    }

    // Workers
    if (q.startsWith('SELECT id, worker_code, name, password_hash, monthly_salary, is_active FROM workers WHERE worker_code = ?')) {
      return [state.workers.filter((w) => w.worker_code === params[0]), []];
    }
    if (q.startsWith('SELECT id, worker_code, name, monthly_salary, is_active FROM workers WHERE id = ?')) {
      return [state.workers.filter((w) => w.id === Number(params[0])), []];
    }
    if (q.startsWith('SELECT id FROM workers WHERE worker_code = ? AND id != ?')) {
      return [
        state.workers.filter((w) => w.worker_code === params[0] && w.id !== Number(params[1])),
        [],
      ];
    }
    if (q.startsWith('SELECT id FROM workers WHERE worker_code = ?')) {
      return [state.workers.filter((w) => w.worker_code === params[0]), []];
    }
    if (q.startsWith('SELECT id, worker_code FROM workers WHERE id = ?')) {
      return [state.workers.filter((w) => w.id === Number(params[0])), []];
    }
    if (q.startsWith('SELECT * FROM workers WHERE id = ?')) {
      return [state.workers.filter((w) => w.id === Number(params[0])), []];
    }
    if (q.startsWith('INSERT INTO workers')) {
      const id = state.seq.workers++;
      state.workers.push({
        id,
        worker_code: params[0],
        name: params[1],
        password_hash: params[2],
        monthly_salary: params[3],
        is_active: 1,
        created_at: '2026-12-15 10:00:00',
        updated_at: '2026-12-15 10:00:00',
      });
      return [{ insertId: id }, []];
    }
    if (q.startsWith('SELECT id, worker_code, name, monthly_salary, is_active, created_at, updated_at FROM workers WHERE id = ?')) {
      return [state.workers.filter((w) => w.id === Number(params[0])), []];
    }
    if (q.includes('FROM workers') && q.includes('ORDER BY is_active DESC')) {
      return [[...state.workers], []];
    }
    if (q.startsWith('SELECT id, worker_code, name, monthly_salary, is_active FROM workers WHERE is_active = 1')) {
      return [state.workers.filter((w) => w.is_active === 1), []];
    }
    if (q.startsWith('SELECT * FROM workers WHERE is_active = 1')) {
      return [state.workers.filter((w) => w.is_active === 1), []];
    }
    if (q.startsWith('UPDATE workers SET worker_code = ?, name = ?, monthly_salary = ?, is_active = ? WHERE id = ?')) {
      const w = state.workers.find((item) => item.id === Number(params[4]));
      if (w) {
        w.worker_code = params[0];
        w.name = params[1];
        w.monthly_salary = params[2];
        w.is_active = params[3];
      }
      return [{ affectedRows: w ? 1 : 0 }, []];
    }
    if (q.startsWith('UPDATE workers SET password_hash = ? WHERE id = ?')) {
      const w = state.workers.find((item) => item.id === Number(params[1]));
      if (w) w.password_hash = params[0];
      return [{ affectedRows: w ? 1 : 0 }, []];
    }
    if (q.startsWith('UPDATE workers SET monthly_salary = ? WHERE id = ?')) {
      const w = state.workers.find((item) => item.id === Number(params[1]));
      if (w) w.monthly_salary = params[0];
      return [{ affectedRows: w ? 1 : 0 }, []];
    }
    if (q.includes('AS total_workers')) {
      return [
        [
          {
            total_workers: state.workers.length,
            active_workers: state.workers.filter((w) => w.is_active === 1).length,
          },
        ],
        [],
      ];
    }

    // Attendance
    if (q.includes('AS punched_in_today')) {
      const rows = state.attendance.filter((a) => a.work_date === params[0]);
      return [
        [
          {
            punched_in_today: rows.length,
            completed_today: rows.filter((r) => r.status === 'COMPLETE').length,
            active_shift_today: rows.filter((r) => r.status === 'INCOMPLETE').length,
          },
        ],
        [],
      ];
    }
    if (q.includes('AS incomplete_total')) {
      return [
        [
          {
            incomplete_total: state.attendance.filter(
              (a) => a.status === 'INCOMPLETE' || a.punch_out === null
            ).length,
          },
        ],
        [],
      ];
    }
    if (q.startsWith('SELECT id, punch_in, punch_out, status FROM attendance WHERE worker_id = ? AND work_date = ?')) {
      return [
        state.attendance.filter(
          (a) => a.worker_id === Number(params[0]) && a.work_date === params[1]
        ),
        [],
      ];
    }
    if (q.startsWith('SELECT * FROM attendance WHERE worker_id = ? AND work_date = ?')) {
      return [
        state.attendance.filter(
          (a) => a.worker_id === Number(params[0]) && a.work_date === params[1]
        ),
        [],
      ];
    }
    if (q.startsWith('INSERT INTO attendance')) {
      const id = state.seq.attendance++;
      state.attendance.push({
        id,
        worker_id: Number(params[0]),
        work_date: params[1],
        punch_in: params[2],
        punch_out: null,
        total_hours: null,
        status: 'INCOMPLETE',
        notes: null,
      });
      return [{ insertId: id }, []];
    }
    if (q.startsWith('SELECT * FROM attendance WHERE id = ?')) {
      return [state.attendance.filter((a) => a.id === Number(params[0])), []];
    }
    if (q.startsWith('UPDATE attendance SET punch_out = ?, total_hours = ?, status = \'COMPLETE\' WHERE id = ? AND worker_id = ?')) {
      const rec = state.attendance.find(
        (a) => a.id === Number(params[2]) && a.worker_id === Number(params[3])
      );
      if (rec) {
        rec.punch_out = params[0];
        rec.total_hours = params[1];
        rec.status = 'COMPLETE';
      }
      return [{ affectedRows: rec ? 1 : 0 }, []];
    }
    if (q.startsWith('UPDATE attendance SET punch_out = ?, total_hours = ?, status = ?, notes = ? WHERE id = ?')) {
      const rec = state.attendance.find((a) => a.id === Number(params[4]));
      if (rec) {
        rec.punch_out = params[0];
        rec.total_hours = params[1];
        rec.status = params[2];
        rec.notes = params[3];
      }
      return [{ affectedRows: rec ? 1 : 0 }, []];
    }
    if (q.includes('FROM attendance WHERE worker_id = ? AND work_date >= ? AND work_date <= ?')) {
      return [
        state.attendance.filter(
          (a) =>
            a.worker_id === Number(params[0]) &&
            a.work_date >= params[1] &&
            a.work_date <= params[2]
        ),
        [],
      ];
    }
    if (q.includes('FROM attendance a JOIN workers w ON w.id = a.worker_id')) {
      const joined = state.attendance.map((a) => {
        const w = state.workers.find((item) => item.id === a.worker_id);
        return {
          ...a,
          worker_code: w?.worker_code,
          worker_name: w?.name,
          is_active: w?.is_active,
        };
      });
      if (q.includes("WHERE a.status = 'INCOMPLETE'")) {
        return [joined.filter((r) => r.status === 'INCOMPLETE' || r.punch_out === null), []];
      }
      if (q.includes('WHERE a.id = ?')) {
        return [joined.filter((r) => r.id === Number(params[0])), []];
      }
      if (q.includes('WHERE a.work_date = ?')) {
        return [joined.filter((r) => r.work_date === params[0]), []];
      }
      return [joined, []];
    }

    // Monthly salaries
    if (q.includes('FROM monthly_salaries WHERE worker_id = ? AND month = ?')) {
      return [
        state.monthly_salaries.filter(
          (s) => s.worker_id === Number(params[0]) && s.month === params[1]
        ),
        [],
      ];
    }
    if (q.startsWith('INSERT INTO monthly_salaries')) {
      const existing = state.monthly_salaries.find(
        (s) => s.worker_id === Number(params[0]) && s.month === params[1]
      );
      if (existing) {
        existing.base_salary = params[2];
        existing.bonus = params[3];
        existing.deductions = params[4];
        existing.net_salary = params[5];
        existing.present_days = params[6];
        existing.absent_days = params[7];
        existing.total_hours = params[8];
        existing.notes = params[9];
      } else {
        state.monthly_salaries.push({
          id: state.seq.monthly_salaries++,
          worker_id: Number(params[0]),
          month: params[1],
          base_salary: params[2],
          bonus: params[3],
          deductions: params[4],
          net_salary: params[5],
          present_days: params[6],
          absent_days: params[7],
          total_hours: params[8],
          notes: params[9],
          updated_at: '2026-12-15 10:00:00',
        });
      }
      return [{ affectedRows: 1 }, []];
    }

    // Salary slips
    if (q.startsWith('SELECT id, slip_number, base_salary')) {
      return [
        state.salary_slips.filter(
          (s) => s.worker_id === Number(params[0]) && s.month === params[1]
        ),
        [],
      ];
    }
    if (q.startsWith('INSERT INTO salary_slips')) {
      const existing = state.salary_slips.find(
        (s) => s.worker_id === Number(params[0]) && s.month === params[1]
      );
      if (existing) {
        existing.base_salary = params[3];
        existing.bonus = params[4];
        existing.deductions = params[5];
        existing.net_salary = params[6];
        existing.present_days = params[7];
        existing.absent_days = params[8];
        existing.total_hours = params[9];
        existing.notes = params[10];
        existing.status = 'PUBLISHED';
        existing.published_at = params[11];
      } else {
        state.salary_slips.push({
          id: state.seq.salary_slips++,
          worker_id: Number(params[0]),
          month: params[1],
          slip_number: params[2],
          base_salary: params[3],
          bonus: params[4],
          deductions: params[5],
          net_salary: params[6],
          present_days: params[7],
          absent_days: params[8],
          total_hours: params[9],
          notes: params[10],
          status: 'PUBLISHED',
          published_at: params[11],
        });
      }
      return [{ affectedRows: 1 }, []];
    }
    if (q.startsWith('SELECT * FROM salary_slips WHERE worker_id = ? AND month = ?')) {
      return [
        state.salary_slips.filter(
          (s) => s.worker_id === Number(params[0]) && s.month === params[1]
        ),
        [],
      ];
    }
    if (q.includes('FROM salary_slips WHERE worker_id = ? AND status = \'PUBLISHED\'')) {
      return [
        state.salary_slips.filter(
          (s) => s.worker_id === Number(params[0]) && s.status === 'PUBLISHED'
        ),
        [],
      ];
    }
    if (q.includes('FROM salary_slips s JOIN workers w ON w.id = s.worker_id WHERE s.id = ? AND s.worker_id = ?')) {
      const slip = state.salary_slips.find(
        (s) =>
          s.id === Number(params[0]) &&
          s.worker_id === Number(params[1]) &&
          s.status === 'PUBLISHED'
      );
      if (!slip) return [[], []];
      const w = state.workers.find((item) => item.id === slip.worker_id);
      return [[{ ...slip, worker_code: w.worker_code, worker_name: w.name }], []];
    }
    if (q.includes('FROM salary_slips s JOIN workers w ON w.id = s.worker_id WHERE s.id = ?')) {
      const slip = state.salary_slips.find((s) => s.id === Number(params[0]));
      if (!slip) return [[], []];
      const w = state.workers.find((item) => item.id === slip.worker_id);
      return [[{ ...slip, worker_code: w.worker_code, worker_name: w.name }], []];
    }

    throw new Error(`Unhandled SQL in test mock: ${q}`);
  }

  return {
    state,
    execute,
    query: execute,
  };
}

test('End-to-end Owner & Worker API flows, attendance guards, isolation, and PDF generation', async () => {
  const ownerHash = await bcrypt.hash('OwnerPass123!', 10);
  const mockPool = createInMemoryPool(ownerHash);
  setPool(mockPool);

  const app = createApp();

  function req(path, { method = 'GET', token, body } = {}) {
    return new Promise((resolve, reject) => {
      const payload = body ? JSON.stringify(body) : null;
      const socket = new PassThrough();
      const incoming = new http.IncomingMessage(socket);
      incoming.method = method;
      incoming.url = path;
      incoming.headers = {
        host: 'localhost',
        ...(payload
          ? {
              'content-type': 'application/json',
              'content-length': String(Buffer.byteLength(payload)),
            }
          : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      };

      const res = new http.ServerResponse(incoming);
      const chunks = [];
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);

      res.write = (chunk, encoding, cb) => {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
        return origWrite(chunk, encoding, cb);
      };

      res.end = (chunk, encoding, cb) => {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
        origEnd(chunk, encoding, cb);
        const buf = Buffer.concat(chunks);
        const contentType = String(res.getHeader('content-type') || '');
        let data = buf;
        if (contentType.includes('application/json')) {
          data = JSON.parse(buf.toString('utf8'));
        }
        resolve({
          status: res.statusCode,
          headers: {
            get: (name) => {
              const val = res.getHeader(name);
              return Array.isArray(val) ? val.join(', ') : val ? String(val) : null;
            },
          },
          data,
        });
      };

      res.on('error', reject);
      app(incoming, res);

      if (payload) {
        incoming.push(payload);
      }
      incoming.push(null);
    });
  }

  try {
    // 1. Health endpoint
    const health = await req('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.database, 'connected');

    // 2. Owner login
    const ownerLogin = await req('/api/auth/owner/login', {
      method: 'POST',
      body: { username: 'owner', password: 'OwnerPass123!' },
    });
    assert.equal(ownerLogin.status, 200);
    assert.equal(ownerLogin.data.user.role, 'owner');
    const ownerToken = ownerLogin.data.token;

    // 3. Owner creates two workers (no self-registration)
    const w1Res = await req('/api/owner/workers', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Alice Worker',
        workerId: 'emp001',
        password: 'WorkerPass1!',
        monthlySalary: 25000,
      },
    });
    assert.equal(w1Res.status, 201);
    assert.equal(w1Res.data.worker.workerCode, 'EMP001');

    const w2Res = await req('/api/owner/workers', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Bob Worker',
        workerId: 'EMP002',
        password: 'WorkerPass2!',
        monthlySalary: 20000,
      },
    });
    assert.equal(w2Res.status, 201);

    // Duplicate Worker ID rejected
    const dupRes = await req('/api/owner/workers', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Duplicate',
        workerId: 'EMP001',
        password: 'WorkerPass1!',
        monthlySalary: 10000,
      },
    });
    assert.equal(dupRes.status, 409);

    // 4. Worker 1 logs in
    const w1Login = await req('/api/auth/worker/login', {
      method: 'POST',
      body: { workerId: 'EMP001', password: 'WorkerPass1!' },
    });
    assert.equal(w1Login.status, 200);
    assert.equal(w1Login.data.user.role, 'worker');
    const w1Token = w1Login.data.token;

    // Worker cannot access owner endpoints
    const forbiddenOwner = await req('/api/owner/workers', { token: w1Token });
    assert.equal(forbiddenOwner.status, 403);

    // 5. Invalid punch-out before punch-in is blocked
    const invalidOut = await req('/api/worker/attendance/punch-out', {
      method: 'POST',
      token: w1Token,
    });
    assert.equal(invalidOut.status, 400);

    // 6. Valid punch-in uses backend server time
    const punchIn = await req('/api/worker/attendance/punch-in', {
      method: 'POST',
      token: w1Token,
    });
    assert.equal(punchIn.status, 201);
    assert.equal(punchIn.data.attendance.status, 'INCOMPLETE');

    // Duplicate punch-in is blocked
    const dupIn = await req('/api/worker/attendance/punch-in', {
      method: 'POST',
      token: w1Token,
    });
    assert.equal(dupIn.status, 409);

    // 7. Owner sees incomplete record
    const incList = await req('/api/owner/attendance/incomplete', { token: ownerToken });
    assert.equal(incList.status, 200);
    assert.equal(incList.data.records.length, 1);

    // 8. Worker punches out -> COMPLETE and hours computed
    const punchOut = await req('/api/worker/attendance/punch-out', {
      method: 'POST',
      token: w1Token,
    });
    assert.equal(punchOut.status, 200);
    assert.equal(punchOut.data.attendance.status, 'COMPLETE');
    assert.ok(punchOut.data.attendance.totalHours >= 0);

    // Duplicate punch-out is blocked
    const dupOut = await req('/api/worker/attendance/punch-out', {
      method: 'POST',
      token: w1Token,
    });
    assert.equal(dupOut.status, 409);

    // 9. Owner updates salary and publishes slip for current month
    const now = getServerNowParts();
    const salUpd = await req(`/api/owner/salaries/${w1Res.data.worker.id}`, {
      method: 'PUT',
      token: ownerToken,
      body: {
        month: now.month,
        baseSalary: 26000,
        bonus: 2000,
        deductions: 500,
        notes: 'Good attendance',
        updateDefaultSalary: true,
      },
    });
    assert.equal(salUpd.status, 200);
    assert.equal(salUpd.data.summary.salary.netSalary, 27500);

    const pubSlip = await req('/api/owner/salary-slips/publish', {
      method: 'POST',
      token: ownerToken,
      body: { month: now.month, workerId: w1Res.data.worker.id },
    });
    assert.equal(pubSlip.status, 201);

    // 10. Worker 1 downloads own PDF slip
    const w1Slips = await req('/api/worker/salary-slips', { token: w1Token });
    assert.equal(w1Slips.status, 200);
    assert.equal(w1Slips.data.slips.length, 1);

    const slipId = w1Slips.data.slips[0].id;
    const pdfRes = await req(`/api/worker/salary-slips/${slipId}/pdf`, { token: w1Token });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    assert.equal(pdfRes.data.subarray(0, 4).toString(), '%PDF');

    // 11. Worker 2 CANNOT download Worker 1's PDF slip
    const w2Login = await req('/api/auth/worker/login', {
      method: 'POST',
      body: { workerId: 'EMP002', password: 'WorkerPass2!' },
    });
    const w2Token = w2Login.data.token;
    const crossDownload = await req(`/api/worker/salary-slips/${slipId}/pdf`, {
      token: w2Token,
    });
    assert.equal(crossDownload.status, 404);

    // 12. Owner deactivates Worker 2 -> Worker 2 login & API calls blocked
    const deact = await req(`/api/owner/workers/${w2Res.data.worker.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { isActive: false },
    });
    assert.equal(deact.status, 200);
    assert.equal(deact.data.worker.isActive, false);

    const w2Blocked = await req('/api/worker/dashboard', { token: w2Token });
    assert.equal(w2Blocked.status, 401);

    const w2BlockedLogin = await req('/api/auth/worker/login', {
      method: 'POST',
      body: { workerId: 'EMP002', password: 'WorkerPass2!' },
    });
    assert.equal(w2BlockedLogin.status, 403);

    // 13. Owner resets Worker 1 password -> Worker 1 logs in with new password
    const resetRes = await req(`/api/owner/workers/${w1Res.data.worker.id}/reset-password`, {
      method: 'POST',
      token: ownerToken,
      body: { newPassword: 'NewWorkerPass99!' },
    });
    assert.equal(resetRes.status, 200);

    const w1NewLogin = await req('/api/auth/worker/login', {
      method: 'POST',
      body: { workerId: 'EMP001', password: 'NewWorkerPass99!' },
    });
    assert.equal(w1NewLogin.status, 200);

    // 14. Daily & Monthly reports + Worker dashboard & attendance
    const dailyRep = await req(`/api/owner/reports/daily?date=${now.workDate}`, {
      token: ownerToken,
    });
    assert.equal(dailyRep.status, 200);
    assert.equal(dailyRep.data.summary.presentCount, 1);

    const monthlyRep = await req(`/api/owner/reports/monthly?month=${now.month}`, {
      token: ownerToken,
    });
    assert.equal(monthlyRep.status, 200);
    assert.ok(monthlyRep.data.rows.length >= 1);

    const w1Dash = await req('/api/worker/dashboard', { token: w1NewLogin.data.token });
    assert.equal(w1Dash.status, 200);
    assert.equal(w1Dash.data.todayAttendance.status, 'COMPLETE');

    const w1Att = await req(`/api/worker/attendance?month=${now.month}`, {
      token: w1NewLogin.data.token,
    });
    assert.equal(w1Att.status, 200);
    assert.equal(w1Att.data.presentDays, 1);

    // 15. Owner completes an incomplete record via PATCH /api/owner/attendance/:id
    mockPool.state.attendance.push({
      id: 99,
      worker_id: w1Res.data.worker.id,
      work_date: '2026-12-10',
      punch_in: '2026-12-10 09:00:00',
      punch_out: null,
      total_hours: null,
      status: 'INCOMPLETE',
      notes: null,
    });

    const fixRec = await req('/api/owner/attendance/99', {
      method: 'PATCH',
      token: ownerToken,
      body: { punchOut: '17:30', notes: 'Verified manually' },
    });
    assert.equal(fixRec.status, 200);
    assert.equal(fixRec.data.record.status, 'COMPLETE');
    assert.equal(fixRec.data.record.totalHours, 8.5);
  } finally {
    // in-process app dispatch; nothing to close
  }
});
