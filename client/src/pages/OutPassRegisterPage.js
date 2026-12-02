import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Download, Plus, Search, X } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import Pagination from '../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';
import { outPassStatusClass } from './OutPassPage';

const STATUSES = [
  'requested',
  'approved',
  'active',
  'returned',
  'late_return',
  'rejected',
  'expired',
  'cancelled',
];

export default function OutPassRegisterPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [passes, setPasses] = useState([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [filters, setFilters] = useState({
    search: '',
    status: '',
    level: '',
    fromDate: '',
    toDate: '',
    overdue: false,
    pending: false,
  });

  const [directModal, setDirectModal] = useState(false);
  const [directForm, setDirectForm] = useState({
    rollNumber: '',
    from: '',
    to: '',
    reasonCategory: 'Other',
    reasonNote: '',
  });
  const [saving, setSaving] = useState(false);

  const updateFilters = (patch) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };

  const buildParams = useCallback(() => {
    const params = { page, limit: 25 };
    if (filters.search.trim()) params.search = filters.search.trim();
    if (filters.status) params.status = filters.status;
    if (filters.level) params.level = filters.level;
    if (filters.fromDate) params.fromDate = new Date(filters.fromDate).toISOString();
    if (filters.toDate) params.toDate = new Date(`${filters.toDate}T23:59:59`).toISOString();
    if (filters.overdue) params.overdue = 'true';
    if (filters.pending) params.pending = 'true';
    return params;
  }, [filters, page]);

  const fetchRegister = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/outpasses/register', { params: buildParams() });
      setPasses(res.data?.data?.outPasses || []);
      setMeta(res.data?.meta || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    const timer = setTimeout(fetchRegister, 200);
    return () => clearTimeout(timer);
  }, [fetchRegister]);

  async function handleExportCsv() {
    try {
      const params = buildParams();
      delete params.page;
      delete params.limit;
      const res = await api.get('/outpasses/register/export', {
        params,
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'outpass-register.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleDecide(passId, decision) {
    let reason = '';
    if (decision === 'reject') {
      reason = window.prompt(t('outPass.rejectReasonPrompt')) || '';
      if (!reason.trim()) return;
    }
    try {
      await api.patch(`/outpasses/${passId}/decide`, { decision, reason });
      showToast(t('outPass.decidedMsg'), 'success');
      fetchRegister();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleDirectSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/outpasses/generate', {
        rollNumber: directForm.rollNumber.trim().toUpperCase(),
        from: new Date(directForm.from).toISOString(),
        to: new Date(directForm.to).toISOString(),
        reasonCategory: directForm.reasonCategory,
        reasonNote: directForm.reasonNote.trim(),
      });
      showToast(t('outPass.directCreated'), 'success');
      setDirectModal(false);
      setDirectForm({ rollNumber: '', from: '', to: '', reasonCategory: 'Other', reasonNote: '' });
      fetchRegister();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('outPass.registerTitle')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('outPass.registerSubtitle')}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            <span>{t('outPass.exportCsv')}</span>
          </button>
          <button
            type="button"
            onClick={() => setDirectModal(true)}
            className="campus-btn-primary"
          >
            <Plus className="h-4 w-4" />
            <span>{t('outPass.generateDirect')}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => updateFilters({ search: e.target.value })}
            placeholder={t('hostel.searchAllocationsPlaceholder')}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 pl-9 pr-3 text-sm"
          />
        </div>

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
              {t(`outPass.statuses.${s}`)}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={filters.fromDate}
          onChange={(e) => updateFilters({ fromDate: e.target.value })}
          aria-label={t('outPass.fromDate')}
          className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
        />

        <input
          type="date"
          value={filters.toDate}
          onChange={(e) => updateFilters({ toDate: e.target.value })}
          aria-label={t('outPass.toDate')}
          className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
        />

        <div className="flex flex-col justify-center gap-1 text-xs font-medium text-slate-700">
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={filters.pending}
              onChange={(e) => updateFilters({ pending: e.target.checked })}
            />
            <span>{t('outPass.pendingOnly')}</span>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={filters.overdue}
              onChange={(e) => updateFilters({ overdue: e.target.checked })}
            />
            <span>{t('outPass.overdueOnly')}</span>
          </label>
        </div>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchRegister} />
      ) : passes.length === 0 ? (
        <EmptyState message={t('outPass.emptyRegister')} />
      ) : (
        <div className="space-y-3">
          {passes.map((p) => {
            const outMove = (p.movements || []).find((m) => m.type === 'OUT');
            const inMove = (p.movements || []).find((m) => m.type === 'IN');
            const needsDecision = p.status === 'requested' || p.hasPendingExtension;
            return (
              <div
                key={p._id}
                className="campus-card flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono font-bold text-white">
                      {p.rollNumber}
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      {p.studentId?.name || ''}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-semibold ${outPassStatusClass(
                        p.status
                      )}`}
                    >
                      {t(`outPass.statuses.${p.status}`)}
                    </span>
                    {p.hasPendingExtension && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">
                        {t('outPass.pendingExtensions')}
                      </span>
                    )}
                    {p.isOverdue && (
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-semibold text-rose-800">
                        {t('outPass.lateBy', { minutes: p.overdueMinutes })}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600">
                    {p.hostelBlock} ({p.level}) • {p.reasonCategory}
                    {p.reasonNote ? `: ${p.reasonNote}` : ''}
                  </p>
                  <p className="text-slate-500">
                    {formatIST(p.effectiveStart)} → {formatIST(p.effectiveEnd)}
                    {outMove ? ` • OUT: ${formatIST(outMove.at)}` : ''}
                    {inMove ? ` • IN: ${formatIST(inMove.at)}` : ''}
                  </p>
                </div>

                {needsDecision && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleDecide(p._id, 'approve')}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{t('outPass.approve')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecide(p._id, 'reject')}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>{t('outPass.reject')}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Pagination meta={meta} onPageChange={setPage} />

      {/* Direct Pass Modal */}
      {directModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{t('outPass.generateDirect')}</h3>
            <form onSubmit={handleDirectSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('outPass.studentRoll')}
                </label>
                <input
                  type="text"
                  required
                  value={directForm.rollNumber}
                  onChange={(e) => setDirectForm({ ...directForm, rollNumber: e.target.value })}
                  className="campus-input mt-1 uppercase"
                  placeholder="24CS001"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('outPass.from')}
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={directForm.from}
                    onChange={(e) => setDirectForm({ ...directForm, from: e.target.value })}
                    className="campus-input mt-1"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('outPass.to')}
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={directForm.to}
                    onChange={(e) => setDirectForm({ ...directForm, to: e.target.value })}
                    className="campus-input mt-1"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('outPass.reasonCategory')}
                </label>
                <input
                  type="text"
                  required
                  value={directForm.reasonCategory}
                  onChange={(e) => setDirectForm({ ...directForm, reasonCategory: e.target.value })}
                  className="campus-input mt-1"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('outPass.reasonNote')}
                </label>
                <input
                  type="text"
                  value={directForm.reasonNote}
                  onChange={(e) => setDirectForm({ ...directForm, reasonNote: e.target.value })}
                  className="campus-input mt-1"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDirectModal(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button type="submit" disabled={saving} className="campus-btn-primary">
                  {t('app.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
