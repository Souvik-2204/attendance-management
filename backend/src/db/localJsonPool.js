import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE = path.resolve(__dirname, '../../.local-db.json');

const defaultState = () => ({
  owners: [],
  workers: [],
  attendance: [],
  monthly_salaries: [],
  salary_slips: [],
  seq: { owners: 1, workers: 1, attendance: 1, monthly_salaries: 1, salary_slips: 1 },
});

/**
 * File-persisted MySQL-compatible local pool for localhost preview without TiDB Cloud.
 * Only activated when USE_LOCAL_DB=true.
 */
export function createLocalJsonPool() {
  let state = null;
  let writeChain = Promise.resolve();

  async function ensureLoaded() {
    if (state) return state;
    try {
      const raw = await fs.readFile(DB_FILE, 'utf8');
      state = JSON.parse(raw);
    } catch {
      state = defaultState();
      await persist();
    }
    return state;
  }

  async function persist() {
    const snapshot = JSON.stringify(state, null, 2);
    writeChain = writeChain.then(() => fs.writeFile(DB_FILE, snapshot, 'utf8'));
    return writeChain;
  }

  async function execute(sql, params = []) {
    await ensureLoaded();
    const q = sql.replace(/\s+/g, ' ').trim();

    if (q === 'SELECT 1 AS ok') {
      return [[{ ok: 1 }], []];
    }

    if (q.startsWith('CREATE TABLE IF NOT EXISTS')) {
      return [{ affectedRows: 0 }, []];
    }

    // Owners
    if (q.startsWith('SELECT id, username FROM owners LIMIT 1')) {
      return [state.owners.slice(0, 1), []];
    }
    if (q.startsWith('INSERT INTO owners')) {
      const id = state.seq.owners++;
      state.owners.push({
        id,
        username: params[0],
        name: params[1],
        password_hash: params[2],
      });
      await persist();
      return [{ insertId: id }, []];
    }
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
      await persist();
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
      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const id = state.seq.workers++;
      state.workers.push({
        id,
        worker_code: params[0],
        name: params[1],
        password_hash: params[2],
        monthly_salary: params[3],
        is_active: 1,
        created_at: nowStr,
        updated_at: nowStr,
      });
      await persist();
      return [{ insertId: id }, []];
    }
    if (q.startsWith('SELECT id, worker_code, name, monthly_salary, is_active, created_at, updated_at FROM workers WHERE id = ?')) {
      return [state.workers.filter((w) => w.id === Number(params[0])), []];
    }
    if (q.startsWith('SELECT id, worker_code, name, monthly_salary, is_active, created_at, updated_at FROM workers')) {
      let rows = [...state.workers];
      let idx = 0;
      if (q.includes('is_active = 1')) rows = rows.filter((w) => w.is_active === 1);
      if (q.includes('is_active = 0')) rows = rows.filter((w) => w.is_active === 0);
      if (q.includes('worker_code LIKE ?')) {
        const needle = String(params[idx] || '').replace(/%/g, '').toLowerCase();
        rows = rows.filter(
          (w) =>
            w.worker_code.toLowerCase().includes(needle) ||
            w.name.toLowerCase().includes(needle)
        );
      }
      rows.sort((a, b) => b.is_active - a.is_active || a.name.localeCompare(b.name));
      return [rows, []];
    }
    if (q.startsWith('SELECT id, worker_code, name, monthly_salary, is_active FROM workers WHERE is_active = 1')) {
      return [
        state.workers.filter((w) => w.is_active === 1).sort((a, b) => a.name.localeCompare(b.name)),
        [],
      ];
    }
    if (q.startsWith('SELECT id, worker_code, name, monthly_salary, is_active FROM workers ORDER BY')) {
      return [
        [...state.workers].sort((a, b) => b.is_active - a.is_active || a.name.localeCompare(b.name)),
        [],
      ];
    }
    if (q.startsWith('SELECT * FROM workers WHERE is_active = 1')) {
      return [
        state.workers.filter((w) => w.is_active === 1).sort((a, b) => a.name.localeCompare(b.name)),
        [],
      ];
    }
    if (q.startsWith('UPDATE workers SET worker_code = ?, name = ?, monthly_salary = ?, is_active = ? WHERE id = ?')) {
      const w = state.workers.find((item) => item.id === Number(params[4]));
      if (w) {
        w.worker_code = params[0];
        w.name = params[1];
        w.monthly_salary = params[2];
        w.is_active = params[3];
      }
      await persist();
      return [{ affectedRows: w ? 1 : 0 }, []];
    }
    if (q.startsWith('UPDATE workers SET password_hash = ? WHERE id = ?')) {
      const w = state.workers.find((item) => item.id === Number(params[1]));
      if (w) w.password_hash = params[0];
      await persist();
      return [{ affectedRows: w ? 1 : 0 }, []];
    }
    if (q.startsWith('UPDATE workers SET monthly_salary = ? WHERE id = ?')) {
      const w = state.workers.find((item) => item.id === Number(params[1]));
      if (w) w.monthly_salary = params[0];
      await persist();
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
      await persist();
      return [{ insertId: id }, []];
    }
    if (q.startsWith('SELECT * FROM attendance WHERE id = ?')) {
      return [state.attendance.filter((a) => a.id === Number(params[0])), []];
    }
    if (q.startsWith("UPDATE attendance SET punch_out = ?, total_hours = ?, status = 'COMPLETE' WHERE id = ? AND worker_id = ?")) {
      const rec = state.attendance.find(
        (a) => a.id === Number(params[2]) && a.worker_id === Number(params[3])
      );
      if (rec) {
        rec.punch_out = params[0];
        rec.total_hours = params[1];
        rec.status = 'COMPLETE';
      }
      await persist();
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
      await persist();
      return [{ affectedRows: rec ? 1 : 0 }, []];
    }
    if (q.includes('FROM attendance WHERE worker_id = ? AND work_date >= ? AND work_date <= ?')) {
      const rows = state.attendance
        .filter(
          (a) =>
            a.worker_id === Number(params[0]) &&
            a.work_date >= params[1] &&
            a.work_date <= params[2]
        )
        .sort((a, b) => b.work_date.localeCompare(a.work_date));
      return [rows, []];
    }
    if (q.includes('FROM attendance a JOIN workers w ON w.id = a.worker_id')) {
      let joined = state.attendance.map((a) => {
        const w = state.workers.find((item) => item.id === a.worker_id);
        return {
          ...a,
          worker_code: w?.worker_code,
          worker_name: w?.name,
          is_active: w?.is_active,
        };
      });

      if (q.includes("WHERE a.status = 'INCOMPLETE'")) {
        joined = joined.filter((r) => r.status === 'INCOMPLETE' || r.punch_out === null);
      } else if (q.includes('WHERE a.id = ?')) {
        joined = joined.filter((r) => r.id === Number(params[0]));
      } else {
        let pIdx = 0;
        if (q.includes('a.work_date = ?')) {
          const d = params[pIdx++];
          joined = joined.filter((r) => r.work_date === d);
        }
        if (q.includes('a.work_date >= ? AND a.work_date <= ?')) {
          const start = params[pIdx++];
          const end = params[pIdx++];
          joined = joined.filter((r) => r.work_date >= start && r.work_date <= end);
        }
        if (q.includes('a.worker_id = ?')) {
          const wid = Number(params[pIdx++]);
          joined = joined.filter((r) => r.worker_id === wid);
        }
        if (q.includes('a.status = ?')) {
          const st = params[pIdx++];
          joined = joined.filter((r) => r.status === st);
        }
      }

      joined.sort(
        (a, b) =>
          b.work_date.localeCompare(a.work_date) || b.punch_in.localeCompare(a.punch_in)
      );
      return [joined.slice(0, 500), []];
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
      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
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
        existing.updated_at = nowStr;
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
          updated_at: nowStr,
        });
      }
      await persist();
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
      await persist();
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
    if (q.includes("FROM salary_slips WHERE worker_id = ? AND status = 'PUBLISHED'")) {
      return [
        state.salary_slips
          .filter((s) => s.worker_id === Number(params[0]) && s.status === 'PUBLISHED')
          .sort((a, b) => b.month.localeCompare(a.month)),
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
    if (q.includes('FROM salary_slips s JOIN workers w ON w.id = s.worker_id')) {
      let rows = state.salary_slips.map((s) => {
        const w = state.workers.find((item) => item.id === s.worker_id);
        return { ...s, worker_code: w?.worker_code, worker_name: w?.name };
      });
      if (q.includes('WHERE s.month = ?')) {
        rows = rows.filter((r) => r.month === params[0]);
      }
      return [rows, []];
    }

    throw new Error(`Unhandled SQL in localJsonPool: ${q}`);
  }

  return {
    execute,
    query: execute,
  };
}
