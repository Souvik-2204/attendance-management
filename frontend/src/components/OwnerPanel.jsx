import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileText,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Plus,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { apiRequest, downloadPdf } from '../api/client';

function formatMoney(val) {
  return Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function StatusBadge({ status }) {
  if (status === 'COMPLETE') return <span className="badge badge-success">Complete</span>;
  if (status === 'INCOMPLETE') return <span className="badge badge-warning">Incomplete</span>;
  if (status === 'ABSENT') return <span className="badge badge-danger">Absent</span>;
  return <span className="badge badge-neutral">{status}</span>;
}

function Modal({ title, onClose, children }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal">
        <div className="modal-header">
          <h3>{title}</h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function OwnerPanel({ user, onLogout }) {
  const [tab, setTab] = useState('overview');
  const [reportSubTab, setReportSubTab] = useState('daily');
  const [dashboard, setDashboard] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [incompleteRecords, setIncompleteRecords] = useState([]);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [dailyReport, setDailyReport] = useState(null);
  const [monthlyReport, setMonthlyReport] = useState(null);
  const [salaries, setSalaries] = useState([]);

  const [selectedDate, setSelectedDate] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [workerSearch, setWorkerSearch] = useState('');
  const [workerActiveFilter, setWorkerActiveFilter] = useState('all');
  const [attFilterWorker, setAttFilterWorker] = useState('');
  const [attFilterStatus, setAttFilterStatus] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Modals
  const [showAddWorker, setShowAddWorker] = useState(false);
  const [addForm, setAddForm] = useState({
    name: '',
    workerId: '',
    password: '',
    monthlySalary: '',
  });

  const [editWorker, setEditWorker] = useState(null);
  const [resetPwdWorker, setResetPwdWorker] = useState(null);
  const [resetPwdValue, setResetPwdValue] = useState('');

  const [reviewRecord, setReviewRecord] = useState(null);
  const [reviewPunchOut, setReviewPunchOut] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');

  const [editSalaryItem, setEditSalaryItem] = useState(null);
  const [salaryForm, setSalaryForm] = useState({
    baseSalary: '',
    bonus: '0',
    deductions: '0',
    notes: '',
    updateDefaultSalary: true,
  });

  const [showOwnerPwdModal, setShowOwnerPwdModal] = useState(false);
  const [ownerPwdForm, setOwnerPwdForm] = useState({ currentPassword: '', newPassword: '' });

  const loadCore = useCallback(async () => {
    const [dash, workerData, incData] = await Promise.all([
      apiRequest('/api/owner/dashboard'),
      apiRequest('/api/owner/workers?active=all'),
      apiRequest('/api/owner/attendance/incomplete'),
    ]);
    setDashboard(dash);
    setWorkers(workerData.workers || []);
    setIncompleteRecords(incData.records || []);

    const defDate = selectedDate || dash.serverTime?.workDate;
    const defMonth = selectedMonth || dash.serverTime?.month;
    if (!selectedDate && defDate) setSelectedDate(defDate);
    if (!selectedMonth && defMonth) setSelectedMonth(defMonth);

    return { defDate, defMonth };
  }, [selectedDate, selectedMonth]);

  const loadReportsAndSalaries = useCallback(
    async (dateVal, monthVal) => {
      const targetDate = dateVal || selectedDate;
      const targetMonth = monthVal || selectedMonth;

      const requests = [];
      if (targetDate) {
        requests.push(
          apiRequest(`/api/owner/reports/daily?date=${encodeURIComponent(targetDate)}`).then(
            setDailyReport
          )
        );
      }
      if (targetMonth) {
        requests.push(
          apiRequest(`/api/owner/reports/monthly?month=${encodeURIComponent(targetMonth)}`).then(
            setMonthlyReport
          )
        );
        requests.push(
          apiRequest(`/api/owner/salaries?month=${encodeURIComponent(targetMonth)}`).then((d) =>
            setSalaries(d.items || [])
          )
        );
      }

      const params = new URLSearchParams();
      if (targetMonth) params.set('month', targetMonth);
      if (attFilterWorker) params.set('workerId', attFilterWorker);
      if (attFilterStatus) params.set('status', attFilterStatus);
      requests.push(
        apiRequest(`/api/owner/attendance?${params.toString()}`).then((d) =>
          setAttendanceRecords(d.records || [])
        )
      );

      await Promise.all(requests);
    },
    [selectedDate, selectedMonth, attFilterWorker, attFilterStatus]
  );

  const refreshAll = useCallback(async () => {
    setError('');
    try {
      const { defDate, defMonth } = await loadCore();
      await loadReportsAndSalaries(defDate, defMonth);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [loadCore, loadReportsAndSalaries]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  async function handleAddWorker(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest('/api/owner/workers', {
        method: 'POST',
        body: JSON.stringify({
          name: addForm.name,
          workerId: addForm.workerId,
          password: addForm.password,
          monthlySalary: Number(addForm.monthlySalary),
        }),
      });
      setNotice(`Worker ${addForm.workerId.toUpperCase()} added successfully.`);
      setShowAddWorker(false);
      setAddForm({ name: '', workerId: '', password: '', monthlySalary: '' });
      await refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleEditWorker(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/owner/workers/${editWorker.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editWorker.name,
          workerId: editWorker.workerCode,
          monthlySalary: Number(editWorker.monthlySalary),
        }),
      });
      setNotice(`Updated worker ${editWorker.workerCode}.`);
      setEditWorker(null);
      await refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleToggleActive(w) {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/owner/workers/${w.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !w.isActive }),
      });
      setNotice(`${w.name} (${w.workerCode}) ${w.isActive ? 'deactivated' : 'activated'}.`);
      await refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const data = await apiRequest(`/api/owner/workers/${resetPwdWorker.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPwdValue }),
      });
      setNotice(data.message);
      setResetPwdWorker(null);
      setResetPwdValue('');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCompleteIncomplete(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/owner/attendance/${reviewRecord.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          punchOut: reviewPunchOut,
          notes: reviewNotes,
        }),
      });
      setNotice(`Attendance record for ${reviewRecord.workerCode} updated.`);
      setReviewRecord(null);
      setReviewPunchOut('');
      setReviewNotes('');
      await refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSaveSalary(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const data = await apiRequest(`/api/owner/salaries/${editSalaryItem.workerId}`, {
        method: 'PUT',
        body: JSON.stringify({
          month: selectedMonth,
          baseSalary: Number(salaryForm.baseSalary),
          bonus: Number(salaryForm.bonus),
          deductions: Number(salaryForm.deductions),
          notes: salaryForm.notes,
          updateDefaultSalary: salaryForm.updateDefaultSalary,
        }),
      });
      setNotice(data.message);
      setEditSalaryItem(null);
      await refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePublishSlip(payload) {
    setError('');
    setNotice('');
    try {
      const data = await apiRequest('/api/owner/salary-slips/publish', {
        method: 'POST',
        body: JSON.stringify({ month: selectedMonth, ...payload }),
      });
      setNotice(data.message);
      await refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDownloadSlipPdf(slip) {
    setError('');
    try {
      await downloadPdf(`/api/owner/salary-slips/${slip.id}/pdf`, `${slip.slipNumber}.pdf`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleOwnerPasswordChange(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const data = await apiRequest('/api/auth/owner/change-password', {
        method: 'POST',
        body: JSON.stringify(ownerPwdForm),
      });
      setNotice(data.message);
      setShowOwnerPwdModal(false);
      setOwnerPwdForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      setError(err.message);
    }
  }

  const filteredWorkers = workers.filter((w) => {
    if (workerActiveFilter === 'active' && !w.isActive) return false;
    if (workerActiveFilter === 'inactive' && w.isActive) return false;
    if (workerSearch) {
      const q = workerSearch.toLowerCase();
      return w.name.toLowerCase().includes(q) || w.workerCode.toLowerCase().includes(q);
    }
    return true;
  });

  const stats = dashboard?.stats;
  const serverTime = dashboard?.serverTime;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-icon">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h1 className="brand-title">Owner Control Panel</h1>
              <p className="brand-subtitle">Signed in as {user.name}</p>
            </div>
          </div>

          <div className="topbar-actions">
            {serverTime && (
              <div className="server-pill">
                <Clock size={14} />
                <span>Server: {serverTime.dateTime}</span>
              </div>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowOwnerPwdModal(true)}
            >
              <KeyRound size={14} /> Password
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
              <LogOut size={14} /> Logout
            </button>
          </div>
        </div>
      </header>

      <nav className="nav-bar">
        <div className="nav-inner">
          <button
            type="button"
            className={`nav-tab ${tab === 'overview' ? 'active' : ''}`}
            onClick={() => setTab('overview')}
          >
            <LayoutDashboard size={16} /> Overview
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'workers' ? 'active' : ''}`}
            onClick={() => setTab('workers')}
          >
            <Users size={16} /> Workers ({workers.length})
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'attendance' ? 'active' : ''}`}
            onClick={() => setTab('attendance')}
          >
            <Calendar size={16} /> Attendance &amp; Reports
            {incompleteRecords.length > 0 && (
              <span className="badge badge-warning">{incompleteRecords.length}</span>
            )}
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'salaries' ? 'active' : ''}`}
            onClick={() => setTab('salaries')}
          >
            <IndianRupee size={16} /> Salaries &amp; PDF Slips
          </button>
        </div>
      </nav>

      <main className="main-content">
        {error && <div className="alert alert-error">{error}</div>}
        {notice && <div className="alert alert-success">{notice}</div>}

        {loading ? (
          <div className="card empty-state">Loading Owner Dashboard...</div>
        ) : tab === 'overview' ? (
          <>
            {stats && (
              <div className="stats-grid">
                <div className="stat-card">
                  <div className="stat-label">Active Workers</div>
                  <div className="stat-value primary">{stats.activeWorkers}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Punched In Today</div>
                  <div className="stat-value success">{stats.punchedInToday}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Completed Today</div>
                  <div className="stat-value">{stats.completedToday}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Absent Today</div>
                  <div className="stat-value danger">{stats.absentToday}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Incomplete Records</div>
                  <div className="stat-value warning">{stats.incompleteRecords}</div>
                </div>
              </div>
            )}

            <div className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Incomplete Attendance Review</h2>
                  <p className="card-subtitle">
                    Records where a worker punched in without punching out
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setTab('workers');
                    setShowAddWorker(true);
                  }}
                >
                  <UserPlus size={15} /> Add New Worker
                </button>
              </div>

              {incompleteRecords.length === 0 ? (
                <div className="empty-state">No incomplete attendance records pending review.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Worker ID</th>
                        <th>Name</th>
                        <th>Punch In</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {incompleteRecords.map((rec) => (
                        <tr key={rec.id}>
                          <td>{rec.workDate}</td>
                          <td>{rec.workerCode}</td>
                          <td>{rec.workerName}</td>
                          <td>{rec.punchIn}</td>
                          <td>
                            <StatusBadge status={rec.status} />
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setReviewRecord(rec);
                                setReviewPunchOut('18:00');
                                setReviewNotes(rec.notes || '');
                              }}
                            >
                              <Edit3 size={14} /> Review / Complete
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
        ) : tab === 'workers' ? (
          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Manage Workers</h2>
                <p className="card-subtitle">
                  Add workers, update details, reset passwords, or deactivate access
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setShowAddWorker(true)}
              >
                <Plus size={16} /> Add Worker
              </button>
            </div>

            <div className="toolbar" style={{ marginBottom: 14 }}>
              <input
                type="text"
                className="input"
                style={{ maxWidth: 260 }}
                placeholder="Search by name or Worker ID..."
                value={workerSearch}
                onChange={(e) => setWorkerSearch(e.target.value)}
              />
              <select
                className="select"
                style={{ maxWidth: 180 }}
                value={workerActiveFilter}
                onChange={(e) => setWorkerActiveFilter(e.target.value)}
              >
                <option value="all">All Workers</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
            </div>

            {filteredWorkers.length === 0 ? (
              <div className="empty-state">No workers found matching your filter.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Worker ID</th>
                      <th>Name</th>
                      <th>Monthly Salary</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredWorkers.map((w) => (
                      <tr key={w.id}>
                        <td>
                          <strong>{w.workerCode}</strong>
                        </td>
                        <td>{w.name}</td>
                        <td>₹{formatMoney(w.monthlySalary)}</td>
                        <td>
                          {w.isActive ? (
                            <span className="badge badge-success">Active</span>
                          ) : (
                            <span className="badge badge-neutral">Inactive</span>
                          )}
                        </td>
                        <td>
                          <div className="actions-cell">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setEditWorker({ ...w })}
                            >
                              <Edit3 size={13} /> Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setResetPwdWorker(w);
                                setResetPwdValue('');
                              }}
                            >
                              <KeyRound size={13} /> Reset Password
                            </button>
                            <button
                              type="button"
                              className={`btn btn-sm ${w.isActive ? 'btn-danger' : 'btn-success'}`}
                              onClick={() => handleToggleActive(w)}
                            >
                              {w.isActive ? (
                                <>
                                  <UserX size={13} /> Deactivate
                                </>
                              ) : (
                                <>
                                  <UserCheck size={13} /> Activate
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === 'attendance' ? (
          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Attendance &amp; Reports</h2>
                <p className="card-subtitle">
                  Daily reports, monthly summaries, exact punch times, and incomplete record review
                </p>
              </div>
            </div>

            <div className="subtabs">
              <button
                type="button"
                className={`btn btn-sm ${reportSubTab === 'daily' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setReportSubTab('daily')}
              >
                Daily Report
              </button>
              <button
                type="button"
                className={`btn btn-sm ${reportSubTab === 'monthly' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setReportSubTab('monthly')}
              >
                Monthly Report
              </button>
              <button
                type="button"
                className={`btn btn-sm ${reportSubTab === 'records' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setReportSubTab('records')}
              >
                All Punch Logs
              </button>
              <button
                type="button"
                className={`btn btn-sm ${reportSubTab === 'incomplete' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setReportSubTab('incomplete')}
              >
                <AlertTriangle size={14} /> Incomplete ({incompleteRecords.length})
              </button>
            </div>

            {reportSubTab === 'daily' && (
              <>
                <div className="toolbar" style={{ marginBottom: 14 }}>
                  <label htmlFor="daily-date" style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                    Date:
                  </label>
                  <input
                    id="daily-date"
                    type="date"
                    className="input"
                    style={{ width: 'auto' }}
                    value={selectedDate}
                    onChange={(e) => {
                      setSelectedDate(e.target.value);
                      loadReportsAndSalaries(e.target.value, selectedMonth);
                    }}
                  />
                </div>

                {dailyReport && (
                  <>
                    <div className="stats-grid">
                      <div className="stat-card">
                        <div className="stat-label">Present</div>
                        <div className="stat-value success">{dailyReport.summary.presentCount}</div>
                      </div>
                      <div className="stat-card">
                        <div className="stat-label">Complete Shifts</div>
                        <div className="stat-value primary">
                          {dailyReport.summary.completeCount}
                        </div>
                      </div>
                      <div className="stat-card">
                        <div className="stat-label">Incomplete</div>
                        <div className="stat-value warning">
                          {dailyReport.summary.incompleteCount}
                        </div>
                      </div>
                      <div className="stat-card">
                        <div className="stat-label">Absent</div>
                        <div className="stat-value danger">{dailyReport.summary.absentCount}</div>
                      </div>
                      <div className="stat-card">
                        <div className="stat-label">Total Hours</div>
                        <div className="stat-value">
                          {dailyReport.summary.totalHours.toFixed(2)} hrs
                        </div>
                      </div>
                    </div>

                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Worker ID</th>
                            <th>Name</th>
                            <th>Punch In</th>
                            <th>Punch Out</th>
                            <th>Hours</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dailyReport.rows.map((r) => (
                            <tr key={`${r.workerId}-${r.workDate}`}>
                              <td>{r.workerCode}</td>
                              <td>{r.workerName}</td>
                              <td>{r.punchIn || '—'}</td>
                              <td>{r.punchOut || '—'}</td>
                              <td>
                                {r.totalHours !== null ? `${r.totalHours.toFixed(2)} hrs` : '—'}
                              </td>
                              <td>
                                <StatusBadge status={r.status} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </>
            )}

            {reportSubTab === 'monthly' && (
              <>
                <div className="toolbar" style={{ marginBottom: 14 }}>
                  <label htmlFor="monthly-month" style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                    Month:
                  </label>
                  <input
                    id="monthly-month"
                    type="month"
                    className="input"
                    style={{ width: 'auto' }}
                    value={selectedMonth}
                    onChange={(e) => {
                      setSelectedMonth(e.target.value);
                      loadReportsAndSalaries(selectedDate, e.target.value);
                    }}
                  />
                </div>

                {monthlyReport && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Worker ID</th>
                          <th>Name</th>
                          <th>Present Days</th>
                          <th>Absent Days</th>
                          <th>Incomplete</th>
                          <th>Total Hours</th>
                          <th>Net Salary</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthlyReport.rows.map((r) => (
                          <tr key={r.workerId}>
                            <td>{r.workerCode}</td>
                            <td>
                              {r.workerName}{' '}
                              {!r.isActive && <span className="badge badge-neutral">Inactive</span>}
                            </td>
                            <td>{r.presentDays}</td>
                            <td>{r.absentDays}</td>
                            <td>{r.incompleteDays}</td>
                            <td>{r.totalHours.toFixed(2)} hrs</td>
                            <td>₹{formatMoney(r.netSalary)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {reportSubTab === 'records' && (
              <>
                <div className="toolbar" style={{ marginBottom: 14 }}>
                  <input
                    type="month"
                    className="input"
                    style={{ width: 'auto' }}
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                  />
                  <select
                    className="select"
                    style={{ maxWidth: 210 }}
                    value={attFilterWorker}
                    onChange={(e) => setAttFilterWorker(e.target.value)}
                  >
                    <option value="">All Workers</option>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.workerCode} — {w.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select"
                    style={{ maxWidth: 160 }}
                    value={attFilterStatus}
                    onChange={(e) => setAttFilterStatus(e.target.value)}
                  >
                    <option value="">All Statuses</option>
                    <option value="COMPLETE">Complete</option>
                    <option value="INCOMPLETE">Incomplete</option>
                  </select>
                </div>

                {attendanceRecords.length === 0 ? (
                  <div className="empty-state">No attendance records match your filters.</div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Worker ID</th>
                          <th>Name</th>
                          <th>Punch In</th>
                          <th>Punch Out</th>
                          <th>Hours</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {attendanceRecords.map((r) => (
                          <tr key={r.id}>
                            <td>{r.workDate}</td>
                            <td>{r.workerCode}</td>
                            <td>{r.workerName}</td>
                            <td>{r.punchIn}</td>
                            <td>{r.punchOut || '—'}</td>
                            <td>
                              {r.totalHours !== null ? `${r.totalHours.toFixed(2)} hrs` : '—'}
                            </td>
                            <td>
                              <StatusBadge status={r.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {reportSubTab === 'incomplete' &&
              (incompleteRecords.length === 0 ? (
                <div className="empty-state">All attendance records are complete.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Worker ID</th>
                        <th>Name</th>
                        <th>Punch In</th>
                        <th>Notes</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {incompleteRecords.map((rec) => (
                        <tr key={rec.id}>
                          <td>{rec.workDate}</td>
                          <td>{rec.workerCode}</td>
                          <td>{rec.workerName}</td>
                          <td>{rec.punchIn}</td>
                          <td>{rec.notes || '—'}</td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setReviewRecord(rec);
                                setReviewPunchOut('18:00');
                                setReviewNotes(rec.notes || '');
                              }}
                            >
                              <Edit3 size={14} /> Complete Record
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
          </div>
        ) : (
          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Monthly Salaries &amp; PDF Salary Slips</h2>
                <p className="card-subtitle">
                  Adjust monthly salaries, publish PDF slips, and download copies
                </p>
              </div>
              <div className="toolbar">
                <input
                  type="month"
                  className="input"
                  style={{ width: 'auto' }}
                  value={selectedMonth}
                  onChange={(e) => {
                    setSelectedMonth(e.target.value);
                    loadReportsAndSalaries(selectedDate, e.target.value);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handlePublishSlip({ publishAll: true })}
                >
                  <FileText size={16} /> Publish All Active Slips
                </button>
              </div>
            </div>

            {salaries.length === 0 ? (
              <div className="empty-state">No workers found for payroll.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Worker</th>
                      <th>Attendance</th>
                      <th>Base</th>
                      <th>Bonus</th>
                      <th>Deductions</th>
                      <th>Net Salary</th>
                      <th>Slip Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {salaries.map((item) => (
                      <tr key={item.workerId}>
                        <td>
                          <strong>{item.workerCode}</strong> — {item.workerName}
                        </td>
                        <td>
                          {item.presentDays}P / {item.absentDays}A ({item.totalHours.toFixed(1)}h)
                        </td>
                        <td>₹{formatMoney(item.salary.baseSalary)}</td>
                        <td>₹{formatMoney(item.salary.bonus)}</td>
                        <td>₹{formatMoney(item.salary.deductions)}</td>
                        <td>
                          <strong>₹{formatMoney(item.salary.netSalary)}</strong>
                        </td>
                        <td>
                          {item.slip ? (
                            <span className="badge badge-success">
                              <CheckCircle2 size={12} /> Published
                            </span>
                          ) : (
                            <span className="badge badge-neutral">Not Published</span>
                          )}
                        </td>
                        <td>
                          <div className="actions-cell">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setEditSalaryItem(item);
                                setSalaryForm({
                                  baseSalary: String(item.salary.baseSalary),
                                  bonus: String(item.salary.bonus),
                                  deductions: String(item.salary.deductions),
                                  notes: item.salary.notes || '',
                                  updateDefaultSalary: true,
                                });
                              }}
                            >
                              <Edit3 size={13} /> Edit Salary
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handlePublishSlip({ workerId: item.workerId })}
                            >
                              {item.slip ? 'Re-Publish' : 'Publish Slip'}
                            </button>
                            {item.slip && (
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                onClick={() => handleDownloadSlipPdf(item.slip)}
                              >
                                <Download size={13} /> PDF
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Add Worker Modal */}
      {showAddWorker && (
        <Modal title="Add New Worker" onClose={() => setShowAddWorker(false)}>
          <form onSubmit={handleAddWorker}>
            <div className="form-grid">
              <div className="field">
                <label>Full Name</label>
                <input
                  className="input"
                  required
                  value={addForm.name}
                  onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                  placeholder="e.g. Rahul Sharma"
                />
              </div>
              <div className="field">
                <label>Unique Worker ID</label>
                <input
                  className="input"
                  required
                  value={addForm.workerId}
                  onChange={(e) => setAddForm({ ...addForm, workerId: e.target.value })}
                  placeholder="e.g. EMP001"
                />
              </div>
              <div className="field">
                <label>Password (min 6 chars)</label>
                <input
                  className="input"
                  type="password"
                  required
                  minLength={6}
                  value={addForm.password}
                  onChange={(e) => setAddForm({ ...addForm, password: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Monthly Salary</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={addForm.monthlySalary}
                  onChange={(e) => setAddForm({ ...addForm, monthlySalary: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowAddWorker(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Create Worker
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Worker Modal */}
      {editWorker && (
        <Modal title={`Edit Worker (${editWorker.workerCode})`} onClose={() => setEditWorker(null)}>
          <form onSubmit={handleEditWorker}>
            <div className="form-grid">
              <div className="field">
                <label>Full Name</label>
                <input
                  className="input"
                  required
                  value={editWorker.name}
                  onChange={(e) => setEditWorker({ ...editWorker, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Worker ID</label>
                <input
                  className="input"
                  required
                  value={editWorker.workerCode}
                  onChange={(e) => setEditWorker({ ...editWorker, workerCode: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Default Monthly Salary</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={editWorker.monthlySalary}
                  onChange={(e) =>
                    setEditWorker({ ...editWorker, monthlySalary: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setEditWorker(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save Changes
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Reset Worker Password Modal */}
      {resetPwdWorker && (
        <Modal
          title={`Reset Password: ${resetPwdWorker.workerCode}`}
          onClose={() => setResetPwdWorker(null)}
        >
          <form onSubmit={handleResetPassword}>
            <div className="field">
              <label>New Password (min 6 chars)</label>
              <input
                className="input"
                type="password"
                minLength={6}
                required
                value={resetPwdValue}
                onChange={(e) => setResetPwdValue(e.target.value)}
              />
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setResetPwdWorker(null)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Reset Password
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Review Incomplete Record Modal */}
      {reviewRecord && (
        <Modal
          title={`Review Attendance: ${reviewRecord.workerCode} (${reviewRecord.workDate})`}
          onClose={() => setReviewRecord(null)}
        >
          <form onSubmit={handleCompleteIncomplete}>
            <p style={{ marginTop: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              Punch In: <strong>{reviewRecord.punchIn}</strong>
            </p>
            <div className="field" style={{ marginBottom: 12 }}>
              <label>Punch Out Time (HH:mm or YYYY-MM-DD HH:mm:ss)</label>
              <input
                className="input"
                required
                value={reviewPunchOut}
                onChange={(e) => setReviewPunchOut(e.target.value)}
                placeholder="e.g. 18:00"
              />
            </div>
            <div className="field">
              <label>Owner Review Note (optional)</label>
              <input
                className="input"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="e.g. Verified exit time with supervisor"
              />
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setReviewRecord(null)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Mark Complete
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Monthly Salary Modal */}
      {editSalaryItem && (
        <Modal
          title={`Set Salary: ${editSalaryItem.workerCode} (${selectedMonth})`}
          onClose={() => setEditSalaryItem(null)}
        >
          <form onSubmit={handleSaveSalary}>
            <div className="form-grid">
              <div className="field">
                <label>Base Monthly Salary</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={salaryForm.baseSalary}
                  onChange={(e) => setSalaryForm({ ...salaryForm, baseSalary: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Bonus</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={salaryForm.bonus}
                  onChange={(e) => setSalaryForm({ ...salaryForm, bonus: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Deductions</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={salaryForm.deductions}
                  onChange={(e) => setSalaryForm({ ...salaryForm, deductions: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Notes</label>
                <input
                  className="input"
                  value={salaryForm.notes}
                  onChange={(e) => setSalaryForm({ ...salaryForm, notes: e.target.value })}
                  placeholder="Optional remark for slip"
                />
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontSize: '0.86rem' }}>
              <input
                type="checkbox"
                checked={salaryForm.updateDefaultSalary}
                onChange={(e) =>
                  setSalaryForm({ ...salaryForm, updateDefaultSalary: e.target.checked })
                }
              />
              Also update worker&apos;s default monthly salary
            </label>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setEditSalaryItem(null)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save Salary
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Owner Change Password Modal */}
      {showOwnerPwdModal && (
        <Modal title="Change Owner Password" onClose={() => setShowOwnerPwdModal(false)}>
          <form onSubmit={handleOwnerPasswordChange}>
            <div className="field" style={{ marginBottom: 12 }}>
              <label>Current Password</label>
              <input
                className="input"
                type="password"
                required
                value={ownerPwdForm.currentPassword}
                onChange={(e) =>
                  setOwnerPwdForm({ ...ownerPwdForm, currentPassword: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label>New Password (min 6 chars)</label>
              <input
                className="input"
                type="password"
                minLength={6}
                required
                value={ownerPwdForm.newPassword}
                onChange={(e) =>
                  setOwnerPwdForm({ ...ownerPwdForm, newPassword: e.target.value })
                }
              />
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowOwnerPwdModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Update Password
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
