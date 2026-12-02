import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building, Pencil, Phone, Plus, Search, Trash2 } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import CopyPhoneButton from '../components/CopyPhoneButton';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

const INITIAL_FORM = {
  title: '',
  name: '',
  phone: '',
  office: '',
  order: 0,
};

export default function ManagementContactsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [contacts, setContacts] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const fetchContacts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/management-contacts', {
        params: search.trim() ? { search: search.trim() } : {},
      });
      setContacts(res.data?.data?.contacts || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(fetchContacts, 250);
    return () => clearTimeout(timer);
  }, [fetchContacts]);

  function openCreate() {
    setEditingId(null);
    setForm(INITIAL_FORM);
    setFormErrors({});
    setModalOpen(true);
  }

  function openEdit(contact) {
    setEditingId(contact._id);
    setForm({
      title: contact.title,
      name: contact.name,
      phone: contact.phone,
      office: contact.office,
      order: contact.order ?? 0,
    });
    setFormErrors({});
    setModalOpen(true);
  }

  function validateForm() {
    const errs = {};
    if (form.title.trim().length < 2) errs.title = 'Title is required';
    if (form.name.trim().length < 2) errs.name = 'Name is required';
    if (form.phone.trim().length < 5) errs.phone = 'Valid phone number is required';
    if (form.office.trim().length < 2) errs.office = 'Office location is required';
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!validateForm()) return;

    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        name: form.name.trim(),
        phone: form.phone.trim(),
        office: form.office.trim(),
        order: Number(form.order) || 0,
      };

      if (editingId) {
        await api.patch(`/management-contacts/${editingId}`, payload);
      } else {
        await api.post('/management-contacts', payload);
      }

      showToast(t('contacts.saved'), 'success');
      setModalOpen(false);
      fetchContacts();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm(t('contacts.confirmDelete'))) return;
    try {
      await api.delete(`/management-contacts/${id}`);
      showToast(t('contacts.deleted'), 'success');
      fetchContacts();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('contacts.title')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('contacts.subtitle')}</p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="campus-btn-primary"
          >
            <Plus className="h-4 w-4" />
            <span>{t('app.create')}</span>
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('contacts.searchPlaceholder')}
          className="campus-input bg-white pl-10"
        />
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchContacts} />
      ) : contacts.length === 0 ? (
        <EmptyState message={search.trim() ? t('contacts.emptySearch') : t('contacts.empty')} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {contacts.map((contact) => (
            <div
              key={contact._id}
              className="campus-card-interactive relative flex flex-col justify-between overflow-hidden p-5"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />
              <div>
                <span className="inline-block rounded-lg bg-brand-primarySoft px-2.5 py-1 text-xs font-semibold text-brand-primaryDark">
                  {contact.title}
                </span>
                <h3 className="mt-3 text-lg font-bold text-slate-900">{contact.name}</h3>
                <p className="mt-1.5 flex items-center gap-2 text-sm text-slate-600">
                  <Building className="h-4 w-4 shrink-0 text-slate-400" />
                  <span>{contact.office}</span>
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`tel:${contact.phone.replace(/\s+/g, '')}`}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
                  >
                    <Phone className="h-4 w-4" />
                    <span>
                      {t('contacts.callNow')}: {contact.phone}
                    </span>
                  </a>
                  <CopyPhoneButton phone={contact.phone} className="min-h-[44px]" />
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(contact)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Pencil className="h-4 w-4" />
                      <span>{t('app.edit')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(contact._id)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-sm font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {editingId ? t('contacts.editTitle') : t('contacts.addTitle')}
            </h3>

            <form onSubmit={handleSave} className="mt-4 space-y-3.5" noValidate>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('contacts.contactTitle')}
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
                {formErrors.title && <p className="mt-1 text-xs text-rose-600">{formErrors.title}</p>}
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

              <div>
                <label className="block text-sm font-medium text-slate-700">{t('contacts.callNow')}</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
                {formErrors.phone && <p className="mt-1 text-xs text-rose-600">{formErrors.phone}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('contacts.office')}
                </label>
                <input
                  type="text"
                  value={form.office}
                  onChange={(e) => setForm({ ...form, office: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
                {formErrors.office && (
                  <p className="mt-1 text-xs text-rose-600">{formErrors.office}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('contacts.order')}
                </label>
                <input
                  type="number"
                  min="0"
                  value={form.order}
                  onChange={(e) => setForm({ ...form, order: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>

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
