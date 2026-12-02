import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Clock, Plus, Wrench } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import Pagination from '../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';

const STATUSES = ['open', 'assigned', 'in_progress', 'resolved', 'closed', 'reopened'];

export function statusBadgeClass(status) {
  switch (status) {
    case 'resolved':
      return 'bg-emerald-50 text-emerald-800';
    case 'closed':
      return 'bg-emerald-100 text-emerald-900';
    case 'in_progress':
      return 'bg-amber-100 text-amber-900';
    case 'assigned':
      return 'bg-info/15 text-info';
    case 'reopened':
      return 'bg-amber-100 text-amber-900';
    default:
      return 'bg-slate-100 text-slate-800';
  }
}

export default function MyComplaintsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isPendingAllocation = user?.role === 'student' && user?.allocationStatus === 'pending';

  const [complaints, setComplaints] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(!isPendingAllocation);
  const [error, setError] = useState('');

  const fetchComplaints = useCallback(async () => {
    if (isPendingAllocation) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 15 };
      if (statusFilter) params.status = statusFilter;
      const res = await api.get('/complaints/my', { params });
      setComplaints(res.data?.data?.complaints || []);
      setMeta(res.data?.meta || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page, isPendingAllocation]);

  useEffect(() => {
    fetchComplaints();
  }, [fetchComplaints]);

  if (isPendingAllocation) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-slate-900">{t('complaints.myTitle')}</h2>
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-950">
          <h3 className="text-base font-bold">{t('hostel.pendingAllocationTitle')}</h3>
          <p className="mt-1 text-sm text-amber-900">{t('hostel.pendingAllocationDesc')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('complaints.myTitle')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('complaints.mySubtitle')}</p>
        </div>

        <Link
          to="/complaints/new"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-primaryDark"
        >
          <Plus className="h-4 w-4" />
          <span>{t('nav.newComplaint')}</span>
        </Link>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm sm:w-64"
        >
          <option value="">
            {t('adminUsers.status')}: {t('app.all')}
          </option>
          {STATUSES.map((st) => (
            <option key={st} value={st}>
              {t(`complaints.statuses.${st}`)}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchComplaints} />
      ) : complaints.length === 0 ? (
        <EmptyState
          message={statusFilter ? t('complaints.emptyFiltered') : t('complaints.emptyMy')}
        />
      ) : (
        <div className="space-y-3">
          {complaints.map((c) => (
            <div
              key={c._id}
              className="campus-card-interactive flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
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
                  {(c.escalationLevel || 0) > 0 && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      {t(`complaints.escalationLevels.${c.escalationLevel}`)}
                    </span>
                  )}
                  {c.isStale && (
                    <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                      {t('complaints.staleBadge')}
                    </span>
                  )}
                </div>

                <h3 className="text-base font-bold text-slate-900">{c.title}</h3>
                <p className="text-xs text-slate-500">
                  {c.hostelBlock} • {t('complaints.roomNumber')}: {c.roomNumber} •{' '}
                  {formatIST(c.createdAt)}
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

              <Link
                to={`/complaints/${c._id}`}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-semibold text-brand-primary hover:bg-brand-primarySoft"
              >
                {t('complaints.viewDetails')}
              </Link>
            </div>
          ))}
        </div>
      )}

      <Pagination meta={meta} onPageChange={setPage} />
    </div>
  );
}
