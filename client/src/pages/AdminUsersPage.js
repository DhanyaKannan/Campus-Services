import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LockOpen, Search, Shield, UserCheck, UserX } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import Pagination from '../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';

const ROLES = ['student', 'warden', 'staff', 'security', 'office', 'admin'];

export default function AdminUsersPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [users, setUsers] = useState([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [roleModalUser, setRoleModalUser] = useState(null);
  const [selectedRole, setSelectedRole] = useState('student');
  const [hostelBlocksInput, setHostelBlocksInput] = useState('');
  const [canPostNotices, setCanPostNotices] = useState(false);
  const [selectedMessId, setSelectedMessId] = useState('');
  const [messes, setMesses] = useState([]);
  const [saving, setSaving] = useState(false);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 20 };
      if (search.trim()) params.search = search.trim();
      if (roleFilter) params.role = roleFilter;

      const res = await api.get('/admin/users', { params });
      setUsers(res.data?.data?.users || []);
      setMeta(res.data?.meta || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, page]);

  useEffect(() => {
    const timer = setTimeout(fetchUsers, 250);
    return () => clearTimeout(timer);
  }, [fetchUsers]);

  async function openRoleModal(u) {
    setRoleModalUser(u);
    setSelectedRole(u.role);
    setHostelBlocksInput((u.hostelBlocks || []).join(', '));
    setCanPostNotices(Boolean(u.canPostNotices));
    setSelectedMessId(u.messId?._id || u.messId || '');
    try {
      const mRes = await api.get('/mess');
      setMesses(mRes.data?.data?.messes || []);
    } catch {
      setMesses([]);
    }
  }

  async function handleRoleSave(e) {
    e.preventDefault();
    if (!roleModalUser) return;

    setSaving(true);
    try {
      const payload = { role: selectedRole };
      if (selectedRole === 'warden') {
        payload.hostelBlocks = hostelBlocksInput
          .split(',')
          .map((b) => b.trim())
          .filter(Boolean);
      }
      if (selectedRole === 'staff') {
        payload.canPostNotices = Boolean(canPostNotices);
        payload.messId = selectedMessId || null;
      }

      await api.patch(`/admin/users/${roleModalUser._id}/role`, payload);
      showToast(t('adminUsers.roleUpdated'), 'success');
      setRoleModalUser(null);
      fetchUsers();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(u) {
    try {
      await api.patch(`/admin/users/${u._id}/status`, { isActive: !u.isActive });
      showToast(t('adminUsers.statusUpdated'), 'success');
      fetchUsers();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleUnlock(u) {
    try {
      await api.patch(`/admin/users/${u._id}/unlock`);
      showToast(t('adminUsers.unlockedMsg'), 'success');
      fetchUsers();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">{t('adminUsers.title')}</h2>
        <p className="mt-1 text-sm text-slate-600">{t('adminUsers.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t('adminUsers.searchPlaceholder')}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-brand-primary"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">
            {t('adminUsers.role')}: {t('app.all')}
          </option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchUsers} />
      ) : users.length === 0 ? (
        <EmptyState
          message={search.trim() || roleFilter ? t('adminUsers.emptyFiltered') : t('adminUsers.empty')}
        />
      ) : (
        <div className="space-y-3">
          {users.map((u) => (
            <div
              key={u._id}
              className="campus-card flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">{u.name}</h3>
                  <span className="rounded-md bg-brand-primarySoft px-2 py-0.5 text-xs font-semibold text-brand-primaryDark">
                    {t(`roles.${u.role}`)}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {u.isActive ? t('adminUsers.active') : t('adminUsers.inactive')}
                  </span>
                  {u.isLocked && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      {t('adminUsers.locked')}
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-600">{u.email}</p>
                {u.role === 'student' && u.hostelBlock && (
                  <p className="text-xs text-slate-500">
                    {t('auth.hostelBlock')}: {u.hostelBlock}
                  </p>
                )}
                {u.role === 'warden' && u.hostelBlocks?.length > 0 && (
                  <p className="text-xs text-slate-500">
                    {t('adminUsers.hostelBlocks')}: {u.hostelBlocks.join(', ')}
                  </p>
                )}
                {u.role === 'staff' && (
                  <p className="text-xs text-slate-500">
                    {u.canPostNotices ? t('adminUsers.canPostNotices') : ''}
                    {u.canPostNotices && u.messId ? ' • ' : ''}
                    {u.messId ? `${t('adminUsers.assignedMess')}: ${u.messId.name || u.messId}` : ''}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openRoleModal(u)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Shield className="h-4 w-4 text-brand-primary" />
                  <span>{t('adminUsers.changeRole')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleStatus(u)}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold ${
                    u.isActive
                      ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                      : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                  }`}
                >
                  {u.isActive ? (
                    <>
                      <UserX className="h-4 w-4" />
                      <span>{t('adminUsers.deactivate')}</span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-4 w-4" />
                      <span>{t('adminUsers.activate')}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleUnlock(u)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <LockOpen className="h-4 w-4" />
                  <span>{t('adminUsers.unlock')}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Pagination meta={meta} onPageChange={setPage} />

      {roleModalUser && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{t('adminUsers.changeRole')}</h3>
            <p className="mt-1 text-sm text-slate-600">{roleModalUser.email}</p>

            <form onSubmit={handleRoleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('adminUsers.role')}
                </label>
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {t(`roles.${r}`)}
                    </option>
                  ))}
                </select>
              </div>

              {selectedRole === 'warden' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {t('adminUsers.hostelBlocks')}
                  </label>
                  <input
                    type="text"
                    value={hostelBlocksInput}
                    onChange={(e) => setHostelBlocksInput(e.target.value)}
                    placeholder="Block-A, Block-B"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
              )}

              {selectedRole === 'staff' && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={canPostNotices}
                      onChange={(e) => setCanPostNotices(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    <span>{t('adminUsers.canPostNotices')}</span>
                  </label>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {t('adminUsers.assignedMess')}
                    </label>
                    <select
                      value={selectedMessId}
                      onChange={(e) => setSelectedMessId(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="">{t('adminUsers.noMess')}</option>
                      {messes.map((m) => (
                        <option key={m._id} value={m._id}>
                          {m.name} ({(m.hostelTypes || []).join('/')})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRoleModalUser(null)}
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
