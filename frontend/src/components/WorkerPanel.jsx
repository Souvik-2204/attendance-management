import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  IndianRupee,
  LogIn,
  LogOut,
  LogOut as LogoutIcon,
} from 'lucide-react';
import { apiRequest, downloadPdf } from '../api/client';

function formatMoney(val) {
  return Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function StatusBadge({ status }) {
  if (status === 'COMPLETE') {
    return <span className="badge badge-success">Complete</span>;
  }
  if (status === 'INCOMPLETE') {
    return <span className="badge badge-warning">Incomplete</span>;
  }
  return <span className="badge badge-neutral">{status || 'Pending'}</span>;
}

export default function WorkerPanel({ user, onLogout }) {
  const [tab, setTab] = useState('attendance');
  const [dashboard, setDashboard] = useState(null);
  const [month, setMonth] = useState('');
  const [history, setHistory] = useState(null);
  const [salaryInfo, setSalaryInfo] = useState(null);
  const [slips, setSlips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadDashboard = useCallback(async () => {
    const data = await apiRequest('/api/worker/dashboard');
    setDashboard(data);
    if (!month && data.serverTime?.month) {
      setMonth(data.serverTime.month);
    }
    return data;
  }, [month]);

  const loadMonthlyDetails = useCallback(async (targetMonth) => {
    if (!targetMonth) return;
    const [att, sal, slipList] = await Promise.all([
      apiRequest(`/api/worker/attendance?month=${encodeURIComponent(targetMonth)}`),
      apiRequest(`/api/worker/salary?month=${encodeURIComponent(targetMonth)}`),
      apiRequest('/api/worker/salary-slips'),
    ]);
    setHistory(att);
    setSalaryInfo(sal);
    setSlips(slipList.slips || []);
  }, []);

  const refreshAll = useCallback(async () => {
    setError('');
    try {
      const dash = await loadDashboard();
      const activeMonth = month || dash.serverTime?.month;
      if (activeMonth) {
        await loadMonthlyDetails(activeMonth);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [loadDashboard, loadMonthlyDetails, month]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  async function handlePunch(type) {
    setError('');
    setMessage('');
    setActionBusy(true);
    try {
      const path =
        type === 'in' ? '/api/worker/attendance/punch-in' : '/api/worker/attendance/punch-out';
      const data = await apiRequest(path, { method: 'POST' });
      setMessage(`${data.message} (Server time: ${data.serverTime.dateTime})`);
      await refreshAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDownloadSlip(slip) {
    setError('');
    try {
      await downloadPdf(`/api/worker/salary-slips/${slip.id}/pdf`, `${slip.slipNumber}.pdf`);
    } catch (err) {
      setError(err.message);
    }
  }

  const today = dashboard?.todayAttendance;
  const serverTime = dashboard?.serverTime;
  const canPunchIn = !today;
  const canPunchOut = Boolean(today && !today.punchOut);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-icon">
              <Clock size={20} />
            </div>
            <div>
              <h1 className="brand-title">{user.name}</h1>
              <p className="brand-subtitle">Worker ID: {user.workerCode}</p>
            </div>
          </div>

          <div className="topbar-actions">
            {serverTime && (
              <div className="server-pill" title="Authoritative Backend Server Time">
                <Clock size={14} />
                <span>Server: {serverTime.dateTime}</span>
              </div>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
              <LogoutIcon size={15} /> Logout
            </button>
          </div>
        </div>
      </header>

      <nav className="nav-bar">
        <div className="nav-inner">
          <button
            type="button"
            className={`nav-tab ${tab === 'attendance' ? 'active' : ''}`}
            onClick={() => setTab('attendance')}
          >
            <Calendar size={16} /> Attendance
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'salary' ? 'active' : ''}`}
            onClick={() => setTab('salary')}
          >
            <IndianRupee size={16} /> Salary &amp; Slips
          </button>
        </div>
      </nav>

      <main className="main-content">
        {error && (
          <div className="alert alert-error">
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div className="alert alert-success">
            <span>{message}</span>
          </div>
        )}

        {loading ? (
          <div className="card empty-state">Loading your dashboard...</div>
        ) : tab === 'attendance' ? (
          <>
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="punch-box">
                <div>
                  <h2 className="card-title">Today&apos;s Attendance ({serverTime?.workDate})</h2>
                  <p className="card-subtitle">
                    Punch times are recorded automatically using backend server time.
                  </p>
                  <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                    <div>
                      <span className="stat-label">Punch In: </span>
                      <strong>{today?.punchIn || 'Not yet'}</strong>
                    </div>
                    <div>
                      <span className="stat-label">Punch Out: </span>
                      <strong>{today?.punchOut || 'Not yet'}</strong>
                    </div>
                    <div>
                      <span className="stat-label">Working Hours: </span>
                      <strong>
                        {today?.totalHours !== null && today?.totalHours !== undefined
                          ? `${today.totalHours.toFixed(2)} hrs`
                          : '—'}
                      </strong>
                    </div>
                    <div>
                      <StatusBadge
                        status={
                          !today ? 'Not Punched In' : today.punchOut ? 'COMPLETE' : 'INCOMPLETE'
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="punch-buttons">
                  <button
                    type="button"
                    className="btn btn-success btn-lg"
                    disabled={!canPunchIn || actionBusy}
                    onClick={() => handlePunch('in')}
                  >
                    <LogIn size={18} /> Punch In
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-lg"
                    disabled={!canPunchOut || actionBusy}
                    onClick={() => handlePunch('out')}
                  >
                    <LogOut size={18} /> Punch Out
                  </button>
                </div>
              </div>
            </div>

            {history && (
              <>
                <div className="stats-grid">
                  <div className="stat-card">
                    <div className="stat-label">Present Days ({history.month})</div>
                    <div className="stat-value success">{history.presentDays}</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Absent Days ({history.month})</div>
                    <div className="stat-value danger">{history.absentDays}</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Total Working Hours</div>
                    <div className="stat-value primary">{history.totalHours.toFixed(2)} hrs</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Incomplete Records</div>
                    <div className="stat-value warning">{history.incompleteDays}</div>
                  </div>
                </div>

                <div className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Monthly Attendance History</h2>
                      <p className="card-subtitle">Your exact punch-in and punch-out timestamps</p>
                    </div>
                    <div className="toolbar">
                      <label htmlFor="worker-month" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                        Month:
                      </label>
                      <input
                        id="worker-month"
                        type="month"
                        className="input"
                        style={{ width: 'auto' }}
                        value={month}
                        onChange={(e) => {
                          setMonth(e.target.value);
                          loadMonthlyDetails(e.target.value);
                        }}
                      />
                    </div>
                  </div>

                  {history.records.length === 0 ? (
                    <div className="empty-state">No attendance records found for {history.month}.</div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Punch In</th>
                            <th>Punch Out</th>
                            <th>Working Hours</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {history.records.map((rec) => (
                            <tr key={rec.id}>
                              <td>{rec.workDate}</td>
                              <td>{rec.punchIn}</td>
                              <td>{rec.punchOut || '—'}</td>
                              <td>
                                {rec.totalHours !== null ? `${rec.totalHours.toFixed(2)} hrs` : '—'}
                              </td>
                              <td>
                                <StatusBadge status={rec.status} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <div className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Monthly Salary Details</h2>
                  <p className="card-subtitle">View your salary breakdown and attendance stats</p>
                </div>
                <div className="toolbar">
                  <label htmlFor="worker-sal-month" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                    Month:
                  </label>
                  <input
                    id="worker-sal-month"
                    type="month"
                    className="input"
                    style={{ width: 'auto' }}
                    value={month}
                    onChange={(e) => {
                      setMonth(e.target.value);
                      loadMonthlyDetails(e.target.value);
                    }}
                  />
                </div>
              </div>

              {salaryInfo && (
                <div className="stats-grid" style={{ marginBottom: 0 }}>
                  <div className="stat-card">
                    <div className="stat-label">Base Salary</div>
                    <div className="stat-value">₹{formatMoney(salaryInfo.salary.baseSalary)}</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Bonus</div>
                    <div className="stat-value success">+₹{formatMoney(salaryInfo.salary.bonus)}</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Deductions</div>
                    <div className="stat-value danger">
                      -₹{formatMoney(salaryInfo.salary.deductions)}
                    </div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Net Salary</div>
                    <div className="stat-value primary">₹{formatMoney(salaryInfo.salary.netSalary)}</div>
                  </div>
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Published Salary Slips (PDF)</h2>
                  <p className="card-subtitle">
                    Download official monthly salary slips published by the owner
                  </p>
                </div>
              </div>

              {slips.length === 0 ? (
                <div className="empty-state">
                  <FileText size={28} style={{ opacity: 0.5, marginBottom: 6 }} />
                  <div>No salary slips have been published for your account yet.</div>
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Month</th>
                        <th>Slip Number</th>
                        <th>Present / Absent</th>
                        <th>Total Hours</th>
                        <th>Net Salary</th>
                        <th>Published</th>
                        <th>PDF</th>
                      </tr>
                    </thead>
                    <tbody>
                      {slips.map((slip) => (
                        <tr key={slip.id}>
                          <td>{slip.month}</td>
                          <td>{slip.slipNumber}</td>
                          <td>
                            {slip.presentDays} present / {slip.absentDays} absent
                          </td>
                          <td>{slip.totalHours.toFixed(2)} hrs</td>
                          <td>
                            <strong>₹{formatMoney(slip.netSalary)}</strong>
                          </td>
                          <td>
                            <span className="badge badge-success">
                              <CheckCircle2 size={12} /> Published
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handleDownloadSlip(slip)}
                            >
                              <Download size={14} /> Download PDF
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
