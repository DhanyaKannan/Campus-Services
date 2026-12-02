import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Mail, Pencil, Phone, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import CopyPhoneButton from '../components/CopyPhoneButton';
import Pagination from '../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

const CATEGORIES = [
  'Sound and Lighting',
  'Stage and Tent/Decor',
  'Catering and Equipment',
  'Photography and AV',
  'Logistics/Other',
];

const INITIAL_FORM = {
  businessName: '',
  category: 'Sound and Lighting',
  contactPerson: '',
  phone: '',
  email: '',
  priceRange: '',
  campusTagsText: '',
  consentGiven: true,
};

export default function EventVendorsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [vendors, setVendors] = useState([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [includeUnconsented, setIncludeUnconsented] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);

  const fetchVendors = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 12 };
      if (search.trim()) params.search = search.trim();
      if (category) params.category = category;
      if (isAdmin && includeUnconsented) params.includeUnconsented = 'true';

      const res = await api.get('/event-vendors', { params });
      setVendors(res.data?.data?.vendors || []);
      setMeta(res.data?.meta || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, category, isAdmin, includeUnconsented, page]);

  useEffect(() => {
    const timer = setTimeout(fetchVendors, 250);
    return () => clearTimeout(timer);
  }, [fetchVendors]);

  function openCreate() {
    setEditingId(null);
    setForm(INITIAL_FORM);
    setModalOpen(true);
  }

  function openEdit(v) {
    setEditingId(v._id);
    setForm({
      businessName: v.businessName,
      category: v.category,
      contactPerson: v.contactPerson,
      phone: v.phone || '',
      email: v.email || '',
      priceRange: v.priceRange || '',
      campusTagsText: (v.campusTags || []).join(', '),
      consentGiven: Boolean(v.consentGiven),
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        businessName: form.businessName.trim(),
        category: form.category,
        contactPerson: form.contactPerson.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        priceRange: form.priceRange.trim(),
        campusTags: form.campusTagsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        consentGiven: Boolean(form.consentGiven),
      };

      if (editingId) {
        await api.patch(`/event-vendors/${editingId}`, payload);
      } else {
        await api.post('/event-vendors', payload);
      }

      showToast(t('vendors.saved'), 'success');
      setModalOpen(false);
      fetchVendors();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleVerifyToggle(v) {
    try {
      await api.patch(`/event-vendors/${v._id}/verify`, { isVerified: !v.isVerified });
      showToast(t('vendors.verifiedMsg'), 'success');
      fetchVendors();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleDelete(id) {
    if (!window.confirm(t('vendors.confirmDelete'))) return;
    try {
      await api.delete(`/event-vendors/${id}`);
      showToast(t('vendors.deleted'), 'success');
      fetchVendors();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('vendors.title')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('vendors.subtitle')}</p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primaryDark"
          >
            <Plus className="h-4 w-4" />
            <span>{t('app.create')}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t('vendors.searchPlaceholder')}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 pl-9 pr-3 text-sm"
          />
        </div>

        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">
            {t('vendors.category')}: {t('app.all')}
          </option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        {isAdmin && (
          <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700 sm:col-span-2">
            <input
              type="checkbox"
              checked={includeUnconsented}
              onChange={(e) => {
                setIncludeUnconsented(e.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 rounded border-slate-300 text-brand-primary accent-brand-primary"
            />
            <span>{t('vendors.includeUnconsented')}</span>
          </label>
        )}
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchVendors} />
      ) : vendors.length === 0 ? (
        <EmptyState
          message={search.trim() || category ? t('vendors.emptyFiltered') : t('vendors.empty')}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {vendors.map((v) => (
            <div
              key={v._id}
              className="campus-card-interactive relative flex flex-col justify-between overflow-hidden p-5"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-primary to-brand-accent" />
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-lg bg-brand-primarySoft px-2.5 py-1 text-xs font-semibold text-brand-primaryDark">
                    {v.category}
                  </span>
                  {v.isVerified ? (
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

                <h3 className="mt-3 text-lg font-bold text-slate-900">{v.businessName}</h3>
                <p className="text-sm text-slate-600">{v.contactPerson}</p>

                {v.priceRange && (
                  <p className="mt-1 text-xs font-medium text-slate-700">
                    {t('vendors.priceRange')}: {v.priceRange}
                  </p>
                )}

                {v.email && (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600">
                    <Mail className="h-3.5 w-3.5 text-slate-400" />
                    <span>{v.email}</span>
                  </p>
                )}

                {v.campusTags?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {v.campusTags.map((tag) => (
                      <span key={tag} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                {v.phone ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`tel:${v.phone.replace(/\s+/g, '')}`}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
                    >
                      <Phone className="h-4 w-4" />
                      <span>
                        {t('contacts.callNow')}: {v.phone}
                      </span>
                    </a>
                    <CopyPhoneButton phone={v.phone} className="min-h-[44px]" />
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">Phone hidden without consent</span>
                )}

                {isAdmin && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleVerifyToggle(v)}
                      className="min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {v.isVerified ? t('workers.unverify') : t('workers.verify')}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(v)}
                      className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 px-3 text-xs text-slate-700 hover:bg-slate-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(v._id)}
                      className="inline-flex min-h-[44px] items-center rounded-xl border border-rose-200 px-3 text-xs text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Pagination meta={meta} onPageChange={setPage} />

      {modalOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <div className="my-8 w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {editingId ? t('vendors.editTitle') : t('vendors.addTitle')}
            </h3>

            <form onSubmit={handleSave} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('vendors.businessName')}
                </label>
                <input
                  type="text"
                  required
                  value={form.businessName}
                  onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('vendors.category')}
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {t('vendors.contactPerson')}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.contactPerson}
                    onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {t('contacts.callNow')}
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {t('vendors.email')}
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {t('vendors.priceRange')}
                  </label>
                  <input
                    type="text"
                    value={form.priceRange}
                    onChange={(e) => setForm({ ...form, priceRange: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('vendors.campusTags')}
                </label>
                <input
                  type="text"
                  value={form.campusTagsText}
                  onChange={(e) => setForm({ ...form, campusTagsText: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>

              <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.consentGiven}
                  onChange={(e) => setForm({ ...form, consentGiven: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-brand-primary accent-brand-primary"
                />
                <span>{t('vendors.consentGiven')}</span>
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primaryDark disabled:opacity-60"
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
