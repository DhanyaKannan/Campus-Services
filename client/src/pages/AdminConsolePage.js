import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, BarChart3, ShieldBan } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import Pagination from '../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';
import AdminUsersPage from './AdminUsersPage';
import ComplaintQueuePage from './ComplaintQueuePage';

function BarRow({ label, value, max, colorClass = 'bg-brand-primary' }) {
  const pct = max > 0 ? Math.max(4, Math.round((value / max) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs font-medium text-slate-700">
        <span>{label}</span>
        <span className="font-bold">{value}</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${colorClass}`} style={{ width: value > 0 ? `${pct}%` : '0%' }} />
      </div>
    </div>
  );
}

export default function AdminConsolePage() {
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [tab, setTab] = useState('analytics');

  // Analytics state
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState('');

  // Verification queues state
  const [pendingWorkers, setPendingWorkers] = useState([]);
  const [pendingVendors, setPendingVendors] = useState([]);
  const [pendingFreelancers, setPendingFreelancers] = useState([]);
  const [queuesLoading, setQueuesLoading] = useState(false);

  // Audit logs state
  const [logs, setLogs] = useState([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditMeta, setAuditMeta] = useState(null);
  const [logsLoading, setLogsLoading] = useState(false);
  const [auditFilters, setAuditFilters] = useState({ action: '', targetModel: '', actorRole: '' });

  const loadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    setAnalyticsError('');
    try {
      const res = await api.get('/admin/analytics');
      setAnalytics(res.data?.data?.analytics || null);
    } catch (err) {
      setAnalyticsError(getErrorMessage(err));
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  const loadVerificationQueues = useCallback(async () => {
    setQueuesLoading(true);
    try {
      const [wRes, vRes, fRes] = await Promise.all([
        api.get('/maintenance-workers', { params: { verified: 'false', includeUnconsented: 'true', limit: 50 } }),
        api.get('/event-vendors', { params: { verified: 'false', includeUnconsented: 'true', limit: 50 } }),
        api.get('/freelancers', { params: { verified: 'false', limit: 50 } }),
      ]);
      setPendingWorkers(wRes.data?.data?.workers || []);
      setPendingVendors(vRes.data?.data?.vendors || []);
      setPendingFreelancers(fRes.data?.data?.freelancers || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setQueuesLoading(false);
    }
  }, [showToast]);

  const loadAuditLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const params = { page: auditPage, limit: 25 };
      if (auditFilters.action.trim()) params.action = auditFilters.action.trim();
      if (auditFilters.targetModel.trim()) params.targetModel = auditFilters.targetModel.trim();
      if (auditFilters.actorRole) params.actorRole = auditFilters.actorRole;

      const res = await api.get('/admin/audit-logs', { params });
      setLogs(res.data?.data?.logs || []);
      setAuditMeta(res.data?.meta || null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLogsLoading(false);
    }
  }, [auditFilters, auditPage, showToast]);

  useEffect(() => {
    if (tab === 'analytics') loadAnalytics();
    if (tab === 'verifications') loadVerificationQueues();
    if (tab === 'auditLogs') loadAuditLogs();
  }, [tab, loadAnalytics, loadVerificationQueues, loadAuditLogs]);

  async function verifyWorker(id) {
    try {
      await api.patch(`/maintenance-workers/${id}/verify`, { isVerified: true });
      showToast(t('workers.verifiedMsg'), 'success');
      loadVerificationQueues();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function verifyVendor(id) {
    try {
      await api.patch(`/event-vendors/${id}/verify`, { isVerified: true });
      showToast(t('vendors.verifiedMsg'), 'success');
      loadVerificationQueues();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function verifyFreelancer(id) {
    try {
      await api.patch(`/freelancers/${id}/verify`, { isVerified: true });
      loadVerificationQueues();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function suspendFreelancer(id) {
    try {
      await api.patch(`/freelancers/${id}/suspend`, { isSuspended: true, reason: 'Admin review' });
      loadVerificationQueues();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  const tabs = [
    { id: 'analytics', label: t('adminConsole.tabs.analytics') },
    { id: 'verifications', label: t('adminConsole.tabs.verifications') },
    { id: 'complaints', label: t('adminConsole.tabs.complaints') },
    { id: 'directory', label: t('adminConsole.tabs.directory') },
    { id: 'users', label: t('adminConsole.tabs.users') },
    { id: 'auditLogs', label: t('adminConsole.tabs.auditLogs') },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">{t('adminConsole.title')}</h2>
        <p className="mt-1 text-sm text-slate-600">{t('adminConsole.subtitle')}</p>
      </div>

      {/* Tabs */}
      <div className="campus-card flex flex-wrap gap-2 p-2">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[44px] rounded-xl px-4 text-sm font-semibold transition ${
              tab === item.id
                ? 'bg-brand-primary text-white shadow-sm shadow-brand-primary/20'
                : 'text-slate-600 hover:bg-slate-100 hover:text-brand-ink'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Analytics */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          {analyticsLoading ? (
            <LoadingState />
          ) : analyticsError ? (
            <ErrorState message={analyticsError} onRetry={loadAnalytics} />
          ) : analytics ? (
            <>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
                <div className="campus-card p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {t('adminConsole.metrics.totalComplaints')}
                  </p>
                  <p className="mt-1.5 text-3xl font-extrabold text-slate-900">
                    {analytics.complaints.total}
                  </p>
                </div>
                <div className="campus-card p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {t('adminConsole.metrics.overdueComplaints')}
                  </p>
                  <p className="mt-1.5 text-3xl font-extrabold text-rose-600">
                    {analytics.complaints.overdue}
                  </p>
                </div>
                <div className="campus-card p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {t('adminConsole.metrics.avgResolutionHours')}
                  </p>
                  <p className="mt-1.5 text-3xl font-extrabold text-brand-primary">
                    {analytics.complaints.averageResolutionHours}
                  </p>
                </div>
                <div className="campus-card p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {t('adminConsole.metrics.portionsRescued')}
                  </p>
                  <p className="mt-1.5 text-3xl font-extrabold text-emerald-600">
                    {analytics.foodRescue.portionsRescued}
                  </p>
                </div>
                <div className="campus-card p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {t('adminConsole.metrics.portionsWaste')}
                  </p>
                  <p className="mt-1.5 text-3xl font-extrabold text-amber-600">
                    {analytics.foodRescue.portionsExpiredUnclaimed}
                  </p>
                </div>
                <div className="campus-card p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {t('adminConsole.metrics.noShows')}
                  </p>
                  <p className="mt-1.5 text-3xl font-extrabold text-slate-800">
                    {analytics.foodRescue.noShowCount}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                {/* Complaints Bar Chart */}
                <div className="campus-card space-y-3 p-5">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <BarChart3 className="h-4 w-4 text-brand-primary" />
                    <span>{t('adminConsole.metrics.complaintsBreakdown')}</span>
                  </h3>
                  <BarRow
                    label={t('adminConsole.metrics.openComplaints')}
                    value={analytics.complaints.open}
                    max={analytics.complaints.total || 1}
                    colorClass="bg-amber-500"
                  />
                  <BarRow
                    label={t('adminConsole.metrics.inProgressComplaints')}
                    value={analytics.complaints.inProgress}
                    max={analytics.complaints.total || 1}
                    colorClass="bg-info"
                  />
                  <BarRow
                    label={t('adminConsole.metrics.resolvedComplaints')}
                    value={analytics.complaints.resolved}
                    max={analytics.complaints.total || 1}
                    colorClass="bg-emerald-600"
                  />
                </div>

                {/* Food Rescue Chart */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-brand-ink">
                    <BarChart3 className="h-4 w-4 text-emerald-600" />
                    <span>{t('adminConsole.metrics.foodImpact')}</span>
                  </h3>
                  {(() => {
                    const maxFood =
                      Math.max(
                        analytics.foodRescue.portionsRescued,
                        analytics.foodRescue.portionsClaimed,
                        analytics.foodRescue.portionsExpiredUnclaimed,
                        1
                      );
                    return (
                      <>
                        <BarRow
                          label={t('adminConsole.metrics.portionsRescued')}
                          value={analytics.foodRescue.portionsRescued}
                          max={maxFood}
                          colorClass="bg-emerald-600"
                        />
                        <BarRow
                          label={t('adminConsole.metrics.portionsClaimed')}
                          value={analytics.foodRescue.portionsClaimed}
                          max={maxFood}
                          colorClass="bg-brand-primary"
                        />
                        <BarRow
                          label={t('adminConsole.metrics.portionsWaste')}
                          value={analytics.foodRescue.portionsExpiredUnclaimed}
                          max={maxFood}
                          colorClass="bg-rose-500"
                        />
                      </>
                    );
                  })()}
                </div>

                {/* Workers Per Trade */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-brand-ink">
                    <BarChart3 className="h-4 w-4 text-brand-primary" />
                    <span>{t('adminConsole.metrics.workersPerTrade')}</span>
                  </h3>
                  {(() => {
                    const entries = Object.entries(analytics.countsPerTrade || {});
                    const maxTrade = Math.max(...entries.map(([, c]) => c), 1);
                    return entries.map(([trade, count]) => (
                      <BarRow
                        key={trade}
                        label={t(`workers.trades.${trade}`)}
                        value={count}
                        max={maxTrade}
                      />
                    ));
                  })()}
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Tab 2: Verification Queues */}
      {tab === 'verifications' && (
        <div className="space-y-6">
          {queuesLoading ? (
            <LoadingState />
          ) : (
            <>
              <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  {t('adminConsole.queues.pendingWorkers')} ({pendingWorkers.length})
                </h3>
                {pendingWorkers.length === 0 ? (
                  <p className="text-sm text-slate-500">{t('adminConsole.queues.nonePending')}</p>
                ) : (
                  pendingWorkers.map((w) => (
                    <div
                      key={w._id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3"
                    >
                      <div className="text-sm">
                        <span className="font-bold text-slate-900">{w.name}</span> —{' '}
                        {t(`workers.trades.${w.trade}`)} ({w.phone})
                      </div>
                      <button
                        type="button"
                        onClick={() => verifyWorker(w._id)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <BadgeCheck className="h-4 w-4" />
                        <span>{t('workers.verify')}</span>
                      </button>
                    </div>
                  ))
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  {t('adminConsole.queues.pendingVendors')} ({pendingVendors.length})
                </h3>
                {pendingVendors.length === 0 ? (
                  <p className="text-sm text-slate-500">{t('adminConsole.queues.nonePending')}</p>
                ) : (
                  pendingVendors.map((v) => (
                    <div
                      key={v._id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3"
                    >
                      <div className="text-sm">
                        <span className="font-bold text-slate-900">{v.businessName}</span> —{' '}
                        {v.category} ({v.contactPerson})
                      </div>
                      <button
                        type="button"
                        onClick={() => verifyVendor(v._id)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <BadgeCheck className="h-4 w-4" />
                        <span>{t('workers.verify')}</span>
                      </button>
                    </div>
                  ))
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  {t('adminConsole.queues.pendingFreelancers')} ({pendingFreelancers.length})
                </h3>
                {pendingFreelancers.length === 0 ? (
                  <p className="text-sm text-slate-500">{t('adminConsole.queues.nonePending')}</p>
                ) : (
                  pendingFreelancers.map((f) => (
                    <div
                      key={f._id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3"
                    >
                      <div className="text-sm">
                        <span className="font-bold text-slate-900">{f.headline}</span> —{' '}
                        {f.studentId?.name || ''} ({f.category})
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => verifyFreelancer(f._id)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <BadgeCheck className="h-4 w-4" />
                          <span>{t('workers.verify')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => suspendFreelancer(f._id)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          <ShieldBan className="h-4 w-4" />
                          <span>{t('freelancers.suspend')}</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* Tab 3: Complaints Oversight */}
      {tab === 'complaints' && <ComplaintQueuePage />}

      {/* Tab 4: Directory Management */}
      {tab === 'directory' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Link
            to="/contacts"
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm hover:border-brand-primary/50"
          >
            <h3 className="text-base font-bold text-brand-ink">{t('nav.managementContacts')}</h3>
            <p className="mt-1 text-sm text-slate-600">{t('dashboard.cards.contactsDesc')}</p>
          </Link>
          <Link
            to="/workers"
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm hover:border-brand-primary/50"
          >
            <h3 className="text-base font-bold text-brand-ink">{t('nav.maintenanceDirectory')}</h3>
            <p className="mt-1 text-sm text-slate-600">{t('dashboard.cards.workersDesc')}</p>
          </Link>
          <Link
            to="/vendors"
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm hover:border-brand-primary/50"
          >
            <h3 className="text-base font-bold text-brand-ink">{t('nav.eventVendors')}</h3>
            <p className="mt-1 text-sm text-slate-600">{t('dashboard.cards.vendorsDesc')}</p>
          </Link>
        </div>
      )}

      {/* Tab 5: Users */}
      {tab === 'users' && <AdminUsersPage />}

      {/* Tab 6: Audit Log */}
      {tab === 'auditLogs' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
            <input
              type="text"
              value={auditFilters.action}
              onChange={(e) => {
                setAuditFilters({ ...auditFilters, action: e.target.value });
                setAuditPage(1);
              }}
              placeholder={t('adminConsole.audit.action')}
              className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
            />
            <input
              type="text"
              value={auditFilters.targetModel}
              onChange={(e) => {
                setAuditFilters({ ...auditFilters, targetModel: e.target.value });
                setAuditPage(1);
              }}
              placeholder={t('adminConsole.audit.targetModel')}
              className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
            />
            <select
              value={auditFilters.actorRole}
              onChange={(e) => {
                setAuditFilters({ ...auditFilters, actorRole: e.target.value });
                setAuditPage(1);
              }}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">
                {t('adminConsole.audit.actor')}: {t('app.all')}
              </option>
              {['admin', 'warden', 'staff', 'student', 'system'].map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          {logsLoading ? (
            <LoadingState />
          ) : logs.length === 0 ? (
            <EmptyState message={t('adminConsole.audit.empty')} />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-700">
                  <tr>
                    <th className="px-4 py-3">{t('adminConsole.audit.timestamp')}</th>
                    <th className="px-4 py-3">{t('adminConsole.audit.action')}</th>
                    <th className="px-4 py-3">{t('adminConsole.audit.targetModel')}</th>
                    <th className="px-4 py-3">{t('adminConsole.audit.actor')}</th>
                    <th className="px-4 py-3">{t('adminConsole.audit.ip')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((log) => (
                    <tr key={log._id} className="hover:bg-slate-50">
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {formatIST(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{log.action}</td>
                      <td className="px-4 py-3 text-slate-700">{log.targetModel}</td>
                      <td className="px-4 py-3 text-slate-700">
                        {log.actorId?.email || log.actorRole}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-500">{log.ip}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Pagination meta={auditMeta} onPageChange={setAuditPage} />
        </div>
      )}
    </div>
  );
}
