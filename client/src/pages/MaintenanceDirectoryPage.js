import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Pencil, Phone, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

const TRADES = ['mason', 'painter', 'electrician', 'carpenter', 'plumber', 'other'];
const AVAILABILITIES = ['available', 'busy', 'unavailable'];

const INITIAL_WORKER_FORM = {
  trade: 'electrician',
  name: '',
  phone: '',
  alternatePhone: '',
  specialtiesText: '',
  rateNotes: '',
  availability: 'available',
  consentGiven: true,
  previousWorksText: '',
};

export default function MaintenanceDirectoryPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [workers, setWorkers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [page, setPage] = useState(1);

  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [verifiedFilter, setVerifiedFilter] = useState('');
  const [includeUnconsented, setIncludeUnconsented] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(INITIAL_WORKER_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const fetchWorkers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 12 };
      if (search.trim()) params.search = search.trim();
      if (tradeFilter) params.trade = tradeFilter;
      if (availabilityFilter) params.availability = availabilityFilter;
      if (verifiedFilter !== '') params.verified = verifiedFilter;
      if (isAdmin && includeUnconsented) params.includeUnconsented = 'true';

      const res = await api.get('/maintenance-workers', { params });
      setWorkers(res.data?.data?.workers || []);
      setMeta(res.data?.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, search, tradeFilter, availabilityFilter, verifiedFilter, isAdmin, includeUnconsented]);

  useEffect(() => {
    const timer = setTimeout(fetchWorkers, 250);
    return () => clearTimeout(timer);
  }, [fetchWorkers]);

  function openCreate() {
    setEditingId(null);
    setForm(INITIAL_WORKER_FORM);
    setFormErrors({});
    setModalOpen(true);
  }

  function openEdit(worker) {
    setEditingId(worker._id);
    setForm({
      trade: worker.trade,
      name: worker.name,
      phone: worker.phone,
      alternatePhone: worker.alternatePhone || '',
      specialtiesText: (worker.specialties || []).join(', '),
      rateNotes: worker.rateNotes || '',
      availability: worker.availability || 'available',
      consentGiven: Boolean(worker.consentGiven),
      previousWorksText: (worker.previousCampusWorks || []).join(', '),
    });
    setFormErrors({});
    setModalOpen(true);
  }

  function validateForm() {
    const errs = {};
    if (form.name.trim().length < 2) errs.name = 'Name is required';
    if (form.phone.trim().length < 5) errs.phone = 'Valid phone number is required';
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!validateForm()) return;

    setSaving(true);
    try {
      const payload = {
        trade: form.trade,
        name: form.name.trim(),
        phone: form.phone.trim(),
        alternatePhone: form.alternatePhone.trim(),
        specialties: form.specialtiesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        rateNotes: form.rateNotes.trim(),
        availability: form.availability,
        consentGiven: Boolean(form.consentGiven),
        previousCampusWorks: form.previousWorksText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };

      if (editingId) {
        await api.patch(`/maintenance-workers/${editingId}`, payload);
      } else {
        await api.post('/maintenance-workers', payload);
      }

      showToast(t('workers.saved'), 'success');
      setModalOpen(false);
      fetchWorkers();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleVerify(worker) {
    try {
      await api.patch(`/maintenance-workers/${worker._id}/verify`, {
        isVerified: !worker.isVerified,
      });
      showToast(t('workers.verifiedMsg'), 'success');
      fetchWorkers();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleDelete(id) {
    if (!window.confirm(t('workers.confirmDelete'))) return;
    try {
      await api.delete(`/maintenance-workers/${id}`);
      showToast(t('workers.deleted'), 'success');
      fetchWorkers();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('workers.title')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('workers.subtitle')}</p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            <span>{t('app.create')}</span>
          </button>
        )}
      </div>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder={t('workers.searchPlaceholder')}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-brand-600"
          />
        </div>

        <select
          value={tradeFilter}
          onChange={(e) => {
            setPage(1);
            setTradeFilter(e.target.value);
          }}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">
            {t('workers.trade')}: {t('app.all')}
          </option>
          {TRADES.map((tr) => (
            <option key={tr} value={tr}>
              {t(`workers.trades.${tr}`)}
            </option>
          ))}
        </select>

        <select
          value={availabilityFilter}
          onChange={(e) => {
            setPage(1);
            setAvailabilityFilter(e.target.value);
          }}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">
            {t('workers.availability')}: {t('app.all')}
          </option>
          {AVAILABILITIES.map((av) => (
            <option key={av} value={av}>
              {t(`workers.availabilities.${av}`)}
            </option>
          ))}
        </select>

        <select
          value={verifiedFilter}
          onChange={(e) => {
            setPage(1);
            setVerifiedFilter(e.target.value);
          }}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">
            {t('workers.verifiedFilter')}: {t('app.all')}
          </option>
          <option value="true">{t('workers.verifiedOnly')}</option>
          <option value="false">{t('workers.unverifiedOnly')}</option>
        </select>

        {isAdmin && (
          <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700 sm:col-span-2 lg:col-span-4">
            <input
              type="checkbox"
              checked={includeUnconsented}
              onChange={(e) => {
                setPage(1);
                setIncludeUnconsented(e.target.checked);
              }}
              className="h-4 w-4 rounded border-slate-300 text-brand-600"
            />
            <span>{t('workers.includeUnconsented')}</span>
          </label>
        )}
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchWorkers} />
      ) : workers.length === 0 ? (
        <EmptyState
          message={
            search.trim() || tradeFilter || availabilityFilter || verifiedFilter !== ''
              ? t('workers.emptyFiltered')
              : t('workers.empty')
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {workers.map((w) => {
              const availStyles =
                w.availability === 'available'
                  ? 'bg-emerald-50 text-emerald-700'
                  : w.availability === 'busy'
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-slate-100 text-slate-600';

              return (
                <div
                  key={w._id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
                        {t(`workers.trades.${w.trade}`)}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${availStyles}`}>
                          {t(`workers.availabilities.${w.availability}`)}
                        </span>
                        {w.isVerified ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                            <BadgeCheck className="h-3.5 w-3.5" />
                            {t('workers.verifiedBadge')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            {t('workers.pendingBadge')}
                          </span>
                        )}
                      </div>
                    </div>

                    <h3 className="mt-3 text-lg font-bold text-slate-900">{w.name}</h3>

                    {w.specialties?.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {w.specialties.map((sp) => (
                          <span
                            key={sp}
                            className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                          >
                            {sp}
                          </span>
                        ))}
                      </div>
                    )}

                    {w.rateNotes && (
                      <p className="mt-2 text-xs text-slate-600">{w.rateNotes}</p>
                    )}

                    {w.previousCampusWorks?.length > 0 && (
                      <p className="mt-1.5 text-xs text-slate-500">
                        {w.previousCampusWorks.join(' • ')}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                    <a
                      href={`tel:${w.phone.replace(/\s+/g, '')}`}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
                    >
                      <Phone className="h-4 w-4" />
                      <span>
                        {t('workers.call')}: {w.phone}
                      </span>
                    </a>

                    {isAdmin && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleVerify(w)}
                          className="min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          {w.isVerified ? t('workers.unverify') : t('workers.verify')}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(w)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(w._id)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-200 px-3 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium disabled:opacity-40"
              >
                Prev
              </button>
              <span className="text-sm text-slate-600">
                {meta.page} / {meta.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <div className="my-8 w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {editingId ? t('workers.editTitle') : t('workers.addTitle')}
            </h3>

            <form onSubmit={handleSave} className="mt-4 space-y-3.5" noValidate>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {t('workers.trade')}
                  </label>
                  <select
                    value={form.trade}
                    onChange={(e) => setForm({ ...form, trade: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    {TRADES.map((tr) => (
                      <option key={tr} value={tr}>
                        {t(`workers.trades.${tr}`)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {t('workers.availability')}
                  </label>
                  <select
                    value={form.availability}
                    onChange={(e) => setForm({ ...form, availability: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    {AVAILABILITIES.map((av) => (
                      <option key={av} value={av}>
                        {t(`workers.availabilities.${av}`)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">{t('auth.name')}</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
                {formErrors.name && <p className="mt-1 text-xs text-rose-600">{formErrors.name}</p>}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {t('workers.call')}
                  </label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                  />
                  {formErrors.phone && (
                    <p className="mt-1 text-xs text-rose-600">{formErrors.phone}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {t('workers.alternatePhone')}
                  </label>
                  <input
                    type="tel"
                    value={form.alternatePhone}
                    onChange={(e) => setForm({ ...form, alternatePhone: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('workers.specialties')}
                </label>
                <input
                  type="text"
                  value={form.specialtiesText}
                  onChange={(e) => setForm({ ...form, specialtiesText: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('workers.rateNotes')}
                </label>
                <input
                  type="text"
                  value={form.rateNotes}
                  onChange={(e) => setForm({ ...form, rateNotes: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('workers.previousWorks')}
                </label>
                <input
                  type="text"
                  value={form.previousWorksText}
                  onChange={(e) => setForm({ ...form, previousWorksText: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>

              <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.consentGiven}
                  onChange={(e) => setForm({ ...form, consentGiven: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600"
                />
                <span>{t('workers.consentGiven')}</span>
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                >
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
