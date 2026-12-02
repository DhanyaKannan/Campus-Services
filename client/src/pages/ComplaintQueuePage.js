import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarClock, CheckCircle2, Clock, ShieldAlert, Wrench } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Pagination from '../components/Pagination';
import WardenLeaveModal from '../components/WardenLeaveModal';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';
import { statusBadgeClass } from './MyComplaintsPage';

const STATUSES = ['open', 'assigned', 'in_progress', 'resolved', 'closed', 'reopened'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const CATEGORIES = ['Electrical', 'Plumbing', 'Carpentry', 'Masonry', 'Painting', 'Cleaning', 'Other'];

export default function ComplaintQueuePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [complaints, setComplaints] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [filters, setFilters] = useState({
    status: '',
    priority: '',
    category: '',
    block: '',
    overdue: false,
    stale: false,
  });

  const [wardenScope, setWardenScope] = useState(null);
  const [leaveTarget, setLeaveTarget] = useState(null);

  const [assignTarget, setAssignTarget] = useState(null);
  const [workerId, setWorkerId] = useState('');
  const [saving, setSaving] = useState(false);

  const updateFilters = (patch) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };

  const fetchWardenScope = useCallback(async () => {
    if (user?.role !== 'warden') return;
    try {
      const res = await api.get('/hostel/warden/scope');
      setWardenScope(res.data?.data || null);
    } catch {
      setWardenScope(null);
    }
  }, [user?.role]);

  useEffect(() => {
    fetchWardenScope();
  }, [fetchWardenScope]);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 15 };
      if (filters.status) params.status = filters.status;
      if (filters.priority) params.priority = filters.priority;
      if (filters.category) params.category = filters.category;
      if (filters.block.trim()) params.block = filters.block.trim();
      if (filters.overdue) params.overdue = 'true';
      if (filters.stale) params.stale = 'true';

      const [qRes, wRes] = await Promise.all([
        api.get('/complaints/queue', { params }),
        api.get('/maintenance-workers', { params: { verified: 'true', limit: 100 } }),
      ]);
      setComplaints(qRes.data?.data?.complaints || []);
      setMeta(qRes.data?.meta || null);
      setWorkers(wRes.data?.data?.workers || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    const timer = setTimeout(fetchQueue, 200);
    return () => clearTimeout(timer);
  }, [fetchQueue]);

  async function handleAssignSubmit(e) {
    e.preventDefault();
    if (!assignTarget || !workerId) return;
    setSaving(true);
    try {
      await api.patch(`/complaints/${assignTarget._id}/assign`, { workerId });
      showToast(t('complaints.workerAssigned'), 'success');
      setAssignTarget(null);
      setWorkerId('');
      fetchQueue();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleAcknowledge(complaintId) {
    try {
      await api.patch(`/complaints/${complaintId}/acknowledge`, {});
      showToast(t('complaints.acknowledgedMsg'), 'success');
      fetchQueue();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleQuickStatus(complaintId, status) {
    try {
      await api.patch(`/complaints/${complaintId}/status`, { status });
      showToast(t('complaints.statusUpdated'), 'success');
      fetchQueue();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  const hasFilters =
    filters.status ||
    filters.priority ||
    filters.category ||
    filters.block.trim() ||
    filters.overdue ||
    filters.stale;

  const isOnLeave = (wardenScope?.assignments || []).some((a) => a.isCurrentlyOnLeave);
  const scopeSubtitle =
    user?.role === 'warden' && wardenScope?.pairs?.length
      ? `${t('complaints.queueSubtitle')}: ${wardenScope.pairs
          .map((p) => `${p.blockName} (${p.level}${p.delegated ? ' • delegated' : ''})`)
          .join(', ')}`
      : user?.role === 'warden' && user?.hostelBlocks?.length
      ? `${t('complaints.queueSubtitle')}: ${user.hostelBlocks.join(', ')}`
      : t('complaints.queueSubtitle');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('complaints.queueTitle')}</h2>
          <p className="mt-1 text-sm text-slate-600">{scopeSubtitle}</p>
        </div>

        {user?.role === 'warden' && wardenScope?.assignments?.length > 0 && (
          <button
            type="button"
            onClick={() => setLeaveTarget(wardenScope.assignments[0])}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition ${
              isOnLeave
                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            <CalendarClock className="h-4 w-4" />
            <span>
              {isOnLeave ? t('hostel.onLeaveActive') : t('hostel.onDuty')} —{' '}
              {t('hostel.manageLeave')}
            </span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <select
          value={filters.status}
          onChange={(e) => updateFilters({ status: e.target.value })}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">
            {t('adminUsers.status')}: {t('app.all')}
          </option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`complaints.statuses.${s}`)}
            </option>
          ))}
        </select>

        <select
          value={filters.priority}
          onChange={(e) => updateFilters({ priority: e.target.value })}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">
            {t('complaints.priority')}: {t('app.all')}
          </option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {t(`complaints.priorities.${p}`)}
            </option>
          ))}
        </select>

        <select
          value={filters.category}
          onChange={(e) => updateFilters({ category: e.target.value })}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">
            {t('complaints.category')}: {t('app.all')}
          </option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`complaints.categories.${c}`)}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={filters.block}
          onChange={(e) => updateFilters({ block: e.target.value })}
          placeholder={t('complaints.blockFilter')}
          className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
        />

        <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={filters.overdue}
            onChange={(e) => updateFilters({ overdue: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-brand-primary accent-brand-primary"
          />
          <span>{t('complaints.overdueOnly')}</span>
        </label>

        <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={filters.stale}
            onChange={(e) => updateFilters({ stale: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-brand-primary accent-brand-primary"
          />
          <span>{t('complaints.staleOnly')}</span>
        </label>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchQueue} />
      ) : complaints.length === 0 ? (
        <EmptyState
          message={hasFilters ? t('complaints.emptyFiltered') : t('complaints.emptyQueue')}
        />
      ) : (
        <div className="space-y-3">
          {complaints.map((c) => (
            <div
              key={c._id}
              className="campus-card-interactive flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(c.status)}`}>
                    {t(`complaints.statuses.${c.status}`)}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {t(`complaints.categories.${c.category}`)}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {t(`complaints.priorities.${c.priority}`)}
                  </span>
                  {c.isOverdue && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                      <Clock className="h-3.5 w-3.5" />
                      {t('complaints.overdueBadge')}
                    </span>
                  )}
                  {c.isStale && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {t('complaints.staleBadge')}
                    </span>
                  )}
                  {(c.escalationLevel || 0) > 0 && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      {t(`complaints.escalationLevels.${c.escalationLevel}`)}
                    </span>
                  )}
                </div>

                <h3 className="text-base font-bold text-slate-900">{c.title}</h3>
                <p className="text-xs text-slate-500">
                  {c.hostelBlock}
                  {c.level ? ` (${c.level})` : ''} • {t('complaints.roomNumber')}: {c.roomNumber} •{' '}
                  {c.studentId?.name || ''} • {formatIST(c.createdAt)}
                  {c.currentOwnerId?.name
                    ? ` • ${t('complaints.currentOwner')}: ${c.currentOwnerId.name}`
                    : ''}
                </p>

                {c.assignedWorkerId && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <Wrench className="h-3.5 w-3.5 text-brand-primary" />
                    <span>
                      {t('complaints.assignedWorker')}: {c.assignedWorkerId.name} (
                      {c.assignedWorkerId.trade})
                    </span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!c.acknowledgedAt && c.status !== 'resolved' && c.status !== 'closed' && (
                  <button
                    type="button"
                    onClick={() => handleAcknowledge(c._id)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{t('complaints.acknowledge')}</span>
                  </button>
                )}
                {c.status !== 'resolved' && c.status !== 'closed' && (
                  <button
                    type="button"
                    onClick={() => {
                      setAssignTarget(c);
                      setWorkerId(c.assignedWorkerId?._id || '');
                    }}
                    className="min-h-[44px] rounded-xl border border-brand-primary/25 bg-brand-primarySoft px-3.5 text-xs font-semibold text-brand-primaryDark hover:bg-brand-primary/15"
                  >
                    {t('complaints.assignWorker')}
                  </button>
                )}
                {(c.status === 'assigned' || c.status === 'open' || c.status === 'reopened') && (
                  <button
                    type="button"
                    onClick={() => handleQuickStatus(c._id, 'in_progress')}
                    className="min-h-[44px] rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {t('complaints.statuses.in_progress')}
                  </button>
                )}
                {(c.status === 'assigned' || c.status === 'in_progress' || c.status === 'reopened') && (
                  <button
                    type="button"
                    onClick={() => handleQuickStatus(c._id, 'resolved')}
                    className="min-h-[44px] rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    {t('complaints.statuses.resolved')}
                  </button>
                )}
                <Link
                  to={`/complaints/${c._id}`}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {t('complaints.viewDetails')}
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <Pagination meta={meta} onPageChange={setPage} />

      {assignTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{t('complaints.assignWorker')}</h3>
            <p className="mt-1 text-sm text-slate-600">{assignTarget.title}</p>

            <form onSubmit={handleAssignSubmit} className="mt-4 space-y-4">
              <select
                value={workerId}
                onChange={(e) => setWorkerId(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">{t('complaints.selectWorker')}</option>
                {workers.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.name} — {t(`workers.trades.${w.trade}`)}
                  </option>
                ))}
              </select>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAssignTarget(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving || !workerId}
                  className="min-h-[44px] rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primaryDark disabled:opacity-60"
                >
                  {t('app.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {leaveTarget && (
        <WardenLeaveModal
          assignment={leaveTarget}
          eligibleDelegates={wardenScope?.eligibleDelegates || []}
          onClose={() => setLeaveTarget(null)}
          onSaved={() => {
            fetchWardenScope();
            fetchQueue();
          }}
        />
      )}
    </div>
  );
}
