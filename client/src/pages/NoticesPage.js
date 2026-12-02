import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Eye,
  Megaphone,
  Pin,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Pagination from '../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';

const NOTICE_TYPES = ['general', 'holiday', 'event', 'mess', 'urgent'];
const PRIORITIES = ['normal', 'important', 'urgent'];

function typeBadgeClass(type) {
  switch (type) {
    case 'urgent':
      return 'bg-rose-100 text-rose-800';
    case 'holiday':
      return 'bg-emerald-100 text-emerald-800';
    case 'event':
      return 'bg-info/15 text-info';
    case 'mess':
      return 'bg-amber-100 text-amber-800';
    default:
      return 'bg-slate-100 text-slate-800';
  }
}

export default function NoticesPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();

  const isPendingAllocation = user?.role === 'student' && user?.allocationStatus === 'pending';
  const canPost =
    user?.role === 'admin' ||
    user?.role === 'warden' ||
    (user?.role === 'staff' && user?.canPostNotices);

  const [tab, setTab] = useState('inbox');
  const [notices, setNotices] = useState([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [highlights, setHighlights] = useState({ banners: [], upcomingEvents: [] });
  const [typeFilter, setTypeFilter] = useState('');
  const [loading, setLoading] = useState(!isPendingAllocation);
  const [error, setError] = useState('');

  // Manage / Composer state
  const [managedNotices, setManagedNotices] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [compose, setCompose] = useState({
    title: '',
    body: '',
    titleTa: '',
    bodyTa: '',
    type: 'general',
    priority: 'normal',
    pinned: false,
    requiresAcknowledgement: false,
    startsOn: '',
    endsOn: '',
    publishAt: '',
    expiresAt: '',
    roles: ['student'],
    hostelTypes: [],
    blockIds: [],
    levels: [],
  });
  const [previewInfo, setPreviewInfo] = useState(null);
  const [busy, setBusy] = useState(false);

  // Acknowledgements modal
  const [acksData, setAcksData] = useState(null);

  const fetchInbox = useCallback(async () => {
    if (isPendingAllocation) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 15 };
      if (typeFilter) params.type = typeFilter;
      const [nRes, uRes, hRes] = await Promise.all([
        api.get('/notices', { params }),
        api.get('/notices/unread-count'),
        api.get('/notices/highlights'),
      ]);
      setNotices(nRes.data?.data?.notices || []);
      setMeta(nRes.data?.meta || null);
      setUnreadCount(uRes.data?.data?.unreadCount || 0);
      setHighlights(hRes.data?.data || { banners: [], upcomingEvents: [] });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [isPendingAllocation, page, typeFilter]);

  const fetchManage = useCallback(async () => {
    if (!canPost) return;
    try {
      const [mRes, bRes] = await Promise.all([
        api.get('/notices/manage', { params: { limit: 30 } }),
        api.get('/hostel/blocks', { params: { active: 'true' } }),
      ]);
      setManagedNotices(mRes.data?.data?.notices || []);
      setBlocks(bRes.data?.data?.blocks || []);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }, [canPost, showToast]);

  useEffect(() => {
    if (tab === 'inbox') fetchInbox();
    if (tab === 'manage') fetchManage();
  }, [tab, fetchInbox, fetchManage]);

  async function handleMarkRead(noticeId) {
    try {
      await api.post(`/notices/${noticeId}/read`);
      fetchInbox();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleAcknowledge(noticeId) {
    try {
      await api.post(`/notices/${noticeId}/acknowledge`);
      showToast(t('notices.acknowledgedLabel'), 'success');
      fetchInbox();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  function toggleArrayField(field, value) {
    setCompose((prev) => {
      const arr = prev[field] || [];
      return {
        ...prev,
        [field]: arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value],
      };
    });
  }

  async function handlePreviewAudience(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post('/notices/preview-audience', {
        audience: {
          roles: compose.roles,
          hostelTypes: compose.hostelTypes,
          blockIds: compose.blockIds,
          levels: compose.levels,
        },
      });
      setPreviewInfo(res.data?.data?.preview || null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmPublish() {
    setBusy(true);
    try {
      await api.post('/notices', {
        title: compose.title.trim(),
        body: compose.body.trim(),
        titleTa: compose.titleTa.trim(),
        bodyTa: compose.bodyTa.trim(),
        type: compose.type,
        priority: compose.priority,
        pinned: compose.pinned,
        requiresAcknowledgement: compose.requiresAcknowledgement,
        startsOn: compose.startsOn ? new Date(compose.startsOn).toISOString() : null,
        endsOn: compose.endsOn ? new Date(compose.endsOn).toISOString() : null,
        publishAt: compose.publishAt ? new Date(compose.publishAt).toISOString() : undefined,
        expiresAt: compose.expiresAt ? new Date(compose.expiresAt).toISOString() : null,
        audience: {
          roles: compose.roles,
          hostelTypes: compose.hostelTypes,
          blockIds: compose.blockIds,
          levels: compose.levels,
        },
      });
      showToast(t('notices.publishedMsg'), 'success');
      setPreviewInfo(null);
      setCompose({
        title: '',
        body: '',
        titleTa: '',
        bodyTa: '',
        type: 'general',
        priority: 'normal',
        pinned: false,
        requiresAcknowledgement: false,
        startsOn: '',
        endsOn: '',
        publishAt: '',
        expiresAt: '',
        roles: ['student'],
        hostelTypes: [],
        blockIds: [],
        levels: [],
      });
      fetchManage();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteNotice(id) {
    if (!window.confirm(t('notices.confirmDelete'))) return;
    try {
      await api.delete(`/notices/${id}`);
      showToast(t('notices.deletedMsg'), 'success');
      fetchManage();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleViewAcks(noticeId) {
    try {
      const res = await api.get(`/notices/${noticeId}/acknowledgements`);
      setAcksData(res.data?.data || null);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  if (isPendingAllocation) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-slate-900">{t('notices.title')}</h2>
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-950">
          <h3 className="text-base font-bold">{t('hostel.pendingAllocationTitle')}</h3>
          <p className="mt-1 text-sm text-amber-900">{t('hostel.pendingAllocationDesc')}</p>
        </div>
      </div>
    );
  }

  const isTamil = i18n.language === 'ta';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-bold text-slate-900">{t('notices.title')}</h2>
            {unreadCount > 0 && (
              <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white">
                {t('notices.unreadCount', { count: unreadCount })}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">{t('notices.subtitle')}</p>
        </div>

        {canPost && (
          <div className="campus-card flex gap-1.5 p-1.5">
            <button
              type="button"
              onClick={() => setTab('inbox')}
              className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold ${
                tab === 'inbox' ? 'bg-brand-primary text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t('notices.inboxTab')}
            </button>
            <button
              type="button"
              onClick={() => setTab('manage')}
              className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold ${
                tab === 'manage' ? 'bg-brand-primary text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t('notices.manageTab')}
            </button>
          </div>
        )}
      </div>

      {tab === 'inbox' && (
        <div className="space-y-5">
          {/* Upcoming Holidays & Events Strip */}
          {highlights.upcomingEvents?.length > 0 && (
            <section className="campus-card p-4">
              <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                <Calendar className="h-4 w-4 text-brand-primary" />
                <span>{t('notices.holidaysEventsStrip')}</span>
              </h3>
              <div className="flex flex-wrap gap-2.5">
                {highlights.upcomingEvents.map((ev) => (
                  <div
                    key={ev._id}
                    className="rounded-xl border border-info/25 bg-info/10 px-3.5 py-2 text-xs"
                  >
                    <p className="font-bold text-brand-ink">
                      {isTamil && ev.titleTa ? ev.titleTa : ev.title}
                    </p>
                    <p className="text-info">
                      {ev.startsOn ? formatIST(ev.startsOn, { timeStyle: undefined }) : '-'}
                      {ev.endsOn ? ` → ${formatIST(ev.endsOn, { timeStyle: undefined })}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Filter */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm sm:w-64"
            >
              <option value="">
                {t('notices.typeLabel')}: {t('app.all')}
              </option>
              {NOTICE_TYPES.map((nt) => (
                <option key={nt} value={nt}>
                  {t(`notices.types.${nt}`)}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <LoadingState />
          ) : error ? (
            <ErrorState message={error} onRetry={fetchInbox} />
          ) : notices.length === 0 ? (
            <EmptyState message={t('notices.empty')} />
          ) : (
            <div className="space-y-3">
              {notices.map((n) => {
                const dispTitle = isTamil && n.titleTa ? n.titleTa : n.title;
                const dispBody = isTamil && n.bodyTa ? n.bodyTa : n.body;
                return (
                  <article
                    key={n._id}
                    className={`campus-card space-y-3 p-5 ${
                      !n.isRead ? 'border-l-4 border-l-brand-primary' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${typeBadgeClass(
                            n.type
                          )}`}
                        >
                          {t(`notices.types.${n.type}`)}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                          {t(`notices.priorities.${n.priority}`)}
                        </span>
                        {n.pinned && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                            <Pin className="h-3 w-3" />
                            <span>Pinned</span>
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-500">{formatIST(n.publishAt)}</span>
                    </div>

                    <h3 className="text-base font-bold text-slate-900">{dispTitle}</h3>
                    <p className="whitespace-pre-line text-sm text-slate-700">{dispBody}</p>

                    {(n.startsOn || n.endsOn) && (
                      <p className="text-xs font-medium text-info">
                        {formatIST(n.startsOn, { timeStyle: undefined })}
                        {n.endsOn ? ` → ${formatIST(n.endsOn, { timeStyle: undefined })}` : ''}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <span className="text-xs text-slate-500">
                        {n.postedBy?.name || ''}
                      </span>

                      <div className="flex flex-wrap gap-2">
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(n._id)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>{t('notices.markRead')}</span>
                          </button>
                        )}
                        {n.requiresAcknowledgement && (
                          n.isAcknowledged ? (
                            <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-50 px-3 text-xs font-bold text-emerald-800">
                              <CheckCircle2 className="h-4 w-4" />
                              <span>{t('notices.acknowledgedLabel')}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleAcknowledge(n._id)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 text-xs font-semibold text-white hover:bg-brand-primaryDark"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              <span>{t('notices.ackButton')}</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <Pagination meta={meta} onPageChange={setPage} />
        </div>
      )}

      {tab === 'manage' && canPost && (
        <div className="space-y-6">
          {/* Composer */}
          <section className="campus-card space-y-4 p-6">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Megaphone className="h-4 w-4 text-brand-primary" />
              <span>{t('notices.composeTitle')}</span>
            </h3>

            <form onSubmit={handlePreviewAudience} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('notices.titleLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={compose.title}
                    onChange={(e) => setCompose({ ...compose, title: e.target.value })}
                    className="campus-input mt-1"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('notices.titleTaLabel')}
                  </label>
                  <input
                    type="text"
                    value={compose.titleTa}
                    onChange={(e) => setCompose({ ...compose, titleTa: e.target.value })}
                    className="campus-input mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('notices.bodyLabel')}
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={3}
                    value={compose.body}
                    onChange={(e) => setCompose({ ...compose, body: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-brand-surface/70 p-3 text-sm outline-none focus:border-brand-primary focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('notices.bodyTaLabel')}
                  </label>
                  <textarea
                    rows={3}
                    value={compose.bodyTa}
                    onChange={(e) => setCompose({ ...compose, bodyTa: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-brand-surface/70 p-3 text-sm outline-none focus:border-brand-primary focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('notices.typeLabel')}
                  </label>
                  <select
                    value={compose.type}
                    onChange={(e) => setCompose({ ...compose, type: e.target.value })}
                    className="campus-input mt-1"
                  >
                    {NOTICE_TYPES.map((nt) => (
                      <option key={nt} value={nt}>
                        {t(`notices.types.${nt}`)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('notices.priorityLabel')}
                  </label>
                  <select
                    value={compose.priority}
                    onChange={(e) => setCompose({ ...compose, priority: e.target.value })}
                    className="campus-input mt-1"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {t(`notices.priorities.${p}`)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('notices.startsOn')}
                  </label>
                  <input
                    type="date"
                    value={compose.startsOn}
                    onChange={(e) => setCompose({ ...compose, startsOn: e.target.value })}
                    className="campus-input mt-1"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('notices.endsOn')}
                  </label>
                  <input
                    type="date"
                    value={compose.endsOn}
                    onChange={(e) => setCompose({ ...compose, endsOn: e.target.value })}
                    className="campus-input mt-1"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-5 text-xs font-medium text-slate-700">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={compose.pinned}
                    onChange={(e) => setCompose({ ...compose, pinned: e.target.checked })}
                  />
                  <span>{t('notices.pinned')}</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={compose.requiresAcknowledgement}
                    onChange={(e) =>
                      setCompose({ ...compose, requiresAcknowledgement: e.target.checked })
                    }
                  />
                  <span>{t('notices.requiresAck')}</span>
                </label>
              </div>

              {/* Audience Selectors */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                <p className="font-bold text-slate-800">{t('notices.audienceTitle')}</p>
                <div className="flex flex-wrap gap-3">
                  {['boys', 'girls'].map((ht) => (
                    <label key={ht} className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={compose.hostelTypes.includes(ht)}
                        onChange={() => toggleArrayField('hostelTypes', ht)}
                      />
                      <span>{t(`hostel.${ht}`)}</span>
                    </label>
                  ))}
                  {['UG', 'PG'].map((lvl) => (
                    <label key={lvl} className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={compose.levels.includes(lvl)}
                        onChange={() => toggleArrayField('levels', lvl)}
                      />
                      <span>{lvl}</span>
                    </label>
                  ))}
                </div>
                {blocks.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {blocks.map((b) => (
                      <label
                        key={b._id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1"
                      >
                        <input
                          type="checkbox"
                          checked={compose.blockIds.includes(b._id)}
                          onChange={() => toggleArrayField('blockIds', b._id)}
                        />
                        <span>{b.name}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <button type="submit" disabled={busy} className="campus-btn-primary">
                <Plus className="h-4 w-4" />
                <span>{t('notices.previewAndConfirm')}</span>
              </button>
            </form>
          </section>

          {/* Posted Notices List */}
          <section className="space-y-3">
            {managedNotices.length === 0 ? (
              <EmptyState message={t('notices.emptyManage')} />
            ) : (
              managedNotices.map((n) => (
                <div
                  key={n._id}
                  className="campus-card flex flex-wrap items-center justify-between gap-4 p-5 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${typeBadgeClass(
                          n.type
                        )}`}
                      >
                        {t(`notices.types.${n.type}`)}
                      </span>
                      <span className="font-bold text-slate-900">{n.title}</span>
                    </div>
                    <p className="text-slate-500">
                      {t('notices.readCountLabel', { count: n.readCount || 0 })}
                      {n.requiresAcknowledgement
                        ? ` • ${t('notices.ackCountLabel', { count: n.ackCount || 0 })}`
                        : ''}
                      {' • '}
                      {formatIST(n.publishAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {n.requiresAcknowledgement && ['admin', 'warden'].includes(user.role) && (
                      <button
                        type="button"
                        onClick={() => handleViewAcks(n._id)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-brand-primary/25 bg-brand-primarySoft px-3 font-semibold text-brand-primaryDark hover:bg-brand-primary/15"
                      >
                        <Users className="h-3.5 w-3.5" />
                        <span>{t('notices.viewAcks')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteNotice(n._id)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-200 px-3 font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t('app.delete')}</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {/* Confirm Audience Modal */}
      {previewInfo && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2 text-brand-primary">
              <Bell className="h-5 w-5" />
              <h3 className="text-lg font-bold text-slate-900">{t('notices.confirmTitle')}</h3>
            </div>

            <p className="text-sm text-slate-700">
              {t('notices.confirmRecipients', { count: previewInfo.recipientCount })}
            </p>

            {(compose.type === 'urgent' || compose.priority === 'urgent') && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                {previewInfo.exceedsLimit
                  ? t('notices.exceedsEmailLimit', { max: previewInfo.maxEmailRecipients })
                  : t('notices.urgentEmailNotice', { max: previewInfo.maxEmailRecipients })}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewInfo(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  ((compose.type === 'urgent' || compose.priority === 'urgent') &&
                    previewInfo.exceedsLimit)
                }
                onClick={handleConfirmPublish}
                className="campus-btn-primary"
              >
                {t('notices.publishNow')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pending Acknowledgements Modal */}
      {acksData && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">{t('notices.acksModalTitle')}</h3>
            <p className="text-xs font-semibold text-slate-600">
              {t('notices.pendingStudents', { count: acksData.pendingCount })} /{' '}
              {acksData.totalTargeted}
            </p>

            {acksData.pendingStudents.length === 0 ? (
              <p className="rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
                {t('notices.allAcknowledged')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs">
                {acksData.pendingStudents.map((s) => (
                  <div key={s._id} className="flex items-center justify-between px-3 py-2">
                    <span className="font-bold text-slate-900">
                      {s.rollNumber} — {s.name}
                    </span>
                    <span className="text-slate-500">
                      {s.hostelBlock} ({s.level}, Rm {s.roomNumber})
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setAcksData(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
              >
                {t('app.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
