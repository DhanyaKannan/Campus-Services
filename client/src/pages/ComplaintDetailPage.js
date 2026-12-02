import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BellRing, CheckCircle2, Clock, RotateCcw, ShieldAlert, Star, UserCheck } from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ErrorState, LoadingState } from '../components/StateViews';
import PrivatePhoto from '../components/PrivatePhoto';
import { formatCountdown, formatIST } from '../utils/date';
import { statusBadgeClass } from './MyComplaintsPage';

const REOPEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export default function ComplaintDetailPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [complaint, setComplaint] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedWorkerId, setSelectedWorkerId] = useState('');
  const [assignNote, setAssignNote] = useState('');
  const [nextStatus, setNextStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [busy, setBusy] = useState(false);

  const [rateOpen, setRateOpen] = useState(false);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');

  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenNote, setReopenNote] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmNote, setConfirmNote] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isManager = user?.role === 'warden' || user?.role === 'admin';

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/complaints/${id}`);
      const c = res.data?.data?.complaint;
      setComplaint(c);
      setSelectedWorkerId(c?.assignedWorkerId?._id || '');
      if (isManager) {
        const wRes = await api.get('/maintenance-workers', {
          params: { verified: 'true', limit: 100 },
        });
        setWorkers(wRes.data?.data?.workers || []);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id, isManager]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={fetchDetail} />;
  if (!complaint) return null;

  const isStudentOwner =
    user?.role === 'student' &&
    String(complaint.studentId?._id || complaint.studentId) === String(user?._id);

  const canReopen =
    isStudentOwner &&
    complaint.status === 'resolved' &&
    (complaint.reopenCount || 0) < 1 &&
    complaint.resolvedAt &&
    Date.now() - new Date(complaint.resolvedAt).getTime() <= REOPEN_WINDOW_MS;

  const canRate =
    isStudentOwner &&
    (complaint.status === 'resolved' || complaint.status === 'closed') &&
    !complaint.rating?.stars;

  function getAvailableNextStatuses() {
    if (!complaint) return [];
    const map = {
      open: ['in_progress'],
      assigned: ['in_progress', 'resolved'],
      in_progress: ['resolved'],
      reopened: ['in_progress', 'resolved'],
      resolved: [],
      closed: [],
    };
    const list = [...(map[complaint.status] || [])];
    if (user?.role === 'admin' && complaint.status !== 'closed' && !list.includes('closed')) {
      list.push('closed');
    }
    return list;
  }

  async function handleAcknowledge() {
    setBusy(true);
    try {
      await api.patch(`/complaints/${complaint._id}/acknowledge`, {});
      showToast(t('complaints.acknowledgedMsg'), 'success');
      fetchDetail();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleNudge() {
    setBusy(true);
    try {
      await api.post(`/complaints/${complaint._id}/nudge`);
      showToast(t('complaints.nudgedMsg'), 'success');
      fetchDetail();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmResolution(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/complaints/${complaint._id}/confirm-resolution`, {
        note: confirmNote.trim(),
      });
      showToast(t('complaints.confirmedMsg'), 'success');
      setConfirmOpen(false);
      setConfirmNote('');
      fetchDetail();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleAssign(e) {
    e.preventDefault();
    if (!selectedWorkerId) return;
    setBusy(true);
    try {
      await api.patch(`/complaints/${complaint._id}/assign`, {
        workerId: selectedWorkerId,
        note: assignNote.trim(),
      });
      showToast(t('complaints.workerAssigned'), 'success');
      setAssignNote('');
      fetchDetail();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusUpdate(e) {
    e.preventDefault();
    if (!nextStatus) return;
    setBusy(true);
    try {
      await api.patch(`/complaints/${complaint._id}/status`, {
        status: nextStatus,
        note: statusNote.trim(),
      });
      showToast(t('complaints.statusUpdated'), 'success');
      setNextStatus('');
      setStatusNote('');
      fetchDetail();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleReopen(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/complaints/${complaint._id}/reopen`, {
        note: reopenNote.trim(),
      });
      showToast(t('complaints.reopenedMsg'), 'success');
      setReopenOpen(false);
      setReopenNote('');
      fetchDetail();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleRate(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/complaints/${complaint._id}/rate`, {
        stars: Number(stars),
        comment: comment.trim(),
      });
      showToast(t('complaints.ratedMsg'), 'success');
      setRateOpen(false);
      fetchDetail();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  const nextOptions = getAvailableNextStatuses();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={isManager ? '/complaints/queue' : '/complaints'}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t('complaints.backToList')}</span>
        </Link>

        <div className="flex flex-wrap gap-2">
          {isManager &&
            !complaint.acknowledgedAt &&
            complaint.status !== 'resolved' &&
            complaint.status !== 'closed' && (
              <button
                type="button"
                disabled={busy}
                onClick={handleAcknowledge}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-brand-primary/25 bg-brand-primarySoft px-4 text-sm font-semibold text-brand-primaryDark hover:bg-brand-primary/15"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{t('complaints.acknowledge')}</span>
              </button>
            )}
          {isStudentOwner &&
            !['resolved', 'closed'].includes(complaint.status) && (
              <button
                type="button"
                disabled={busy || !complaint.canNudge}
                onClick={handleNudge}
                title={
                  complaint.nextNudgeAt
                    ? t('complaints.nudgeCooldown', { time: formatIST(complaint.nextNudgeAt) })
                    : ''
                }
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-brand-accent/40 bg-brand-accent/20 px-4 text-sm font-semibold text-brand-accentText hover:bg-brand-accent/30 disabled:opacity-50"
              >
                <BellRing className="h-4 w-4" />
                <span>{t('complaints.nudge')}</span>
              </button>
            )}
          {isStudentOwner && complaint.status === 'resolved' && (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primaryDark"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{t('complaints.confirmResolution')}</span>
            </button>
          )}
          {canReopen && (
            <button
              type="button"
              onClick={() => setReopenOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-900 hover:bg-amber-100"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t('complaints.reopen')}</span>
            </button>
          )}
          {canRate && (
            <button
              type="button"
              onClick={() => setRateOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <Star className="h-4 w-4" />
              <span>{t('complaints.rateAction')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Detail Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadgeClass(complaint.status)}`}>
            {t(`complaints.statuses.${complaint.status}`)}
          </span>
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
            {t(`complaints.categories.${complaint.category}`)}
          </span>
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
            {t(`complaints.priorities.${complaint.priority}`)}
          </span>
          {complaint.isOverdue && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-800">
              <Clock className="h-3.5 w-3.5" />
              {t('complaints.overdueBadge')}
            </span>
          )}
          {complaint.isStale && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-800">
              <ShieldAlert className="h-3.5 w-3.5" />
              {t('complaints.staleBadge')}
            </span>
          )}
        </div>

        <h2 className="text-xl font-bold text-slate-900">{complaint.title}</h2>
        <p className="text-sm text-slate-600 whitespace-pre-line">{complaint.description}</p>

        {/* SLA Clock & Ownership Panel */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-4 text-xs text-slate-700 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="font-semibold text-slate-500">{t('complaints.currentOwner')}</p>
            <p className="mt-0.5 font-bold text-slate-900">
              {complaint.currentOwnerId?.name
                ? `${complaint.currentOwnerId.name} (${t(`roles.${complaint.currentOwnerId.role || 'warden'}`)})`
                : t('complaints.unassignedOwner')}
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-500">{t('complaints.escalationStatus')}</p>
            <p className="mt-0.5 font-bold text-slate-900">
              {t(`complaints.escalationLevels.${complaint.escalationLevel || 0}`)}
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-500">{t('complaints.ackDue')}</p>
            <p className={`mt-0.5 font-bold ${complaint.ackOverdue ? 'text-rose-700' : 'text-slate-900'}`}>
              {complaint.acknowledgedAt
                ? `${t('complaints.acknowledged')} (${formatIST(complaint.acknowledgedAt)})`
                : complaint.ackDueAt
                ? formatCountdown(complaint.ackDueAt, nowMs) || formatIST(complaint.ackDueAt)
                : '-'}
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-500">{t('complaints.resolveDue')}</p>
            <p className={`mt-0.5 font-bold ${complaint.resolveOverdue ? 'text-rose-700' : 'text-slate-900'}`}>
              {complaint.resolveDueAt
                ? formatCountdown(complaint.resolveDueAt, nowMs) || formatIST(complaint.resolveDueAt)
                : '-'}
            </p>
          </div>
        </div>

        {isStudentOwner && complaint.status === 'resolved' && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
            {t('complaints.autoCloseHint')}
          </div>
        )}

        {isStudentOwner && complaint.nextNudgeAt && !['resolved', 'closed'].includes(complaint.status) && (
          <p className="text-xs text-slate-500">
            {t('complaints.nudgeCooldown', { time: formatIST(complaint.nextNudgeAt) })}
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-xs text-slate-600 sm:grid-cols-3">
          <div>
            <span className="font-semibold text-slate-800">{t('complaints.hostelBlock')}:</span>{' '}
            {complaint.hostelBlock} ({t('complaints.roomNumber')} {complaint.roomNumber})
          </div>
          <div>
            <span className="font-semibold text-slate-800">{t('complaints.assignedWorker')}:</span>{' '}
            {complaint.assignedWorkerId
              ? `${complaint.assignedWorkerId.name} (${complaint.assignedWorkerId.trade})`
              : t('complaints.unassigned')}
          </div>
          <div>
            <span className="font-semibold text-slate-800">Filed:</span>{' '}
            {formatIST(complaint.createdAt)}
          </div>
        </div>

        {complaint.photos?.length > 0 && (
          <div className="border-t border-slate-100 pt-4">
            <h3 className="mb-3 text-sm font-bold text-slate-800">{t('complaints.photos')}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {complaint.photos.map((photo) => (
                <PrivatePhoto
                  key={photo.fileId}
                  fileId={photo.fileId}
                  className="h-48 w-full rounded-xl border border-slate-200 object-cover"
                />
              ))}
            </div>
          </div>
        )}

        {complaint.rating?.stars && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <p className="font-bold">
              {t('complaints.stars')}: {complaint.rating.stars} / 5
            </p>
            {complaint.rating.comment && <p className="mt-1">{complaint.rating.comment}</p>}
          </div>
        )}
      </section>

      {/* Manager Controls */}
      {isManager && complaint.status !== 'closed' && (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {complaint.status !== 'resolved' && (
            <form
              onSubmit={handleAssign}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <UserCheck className="h-4 w-4 text-brand-primary" />
                <span>{t('complaints.assignWorker')}</span>
              </h3>
              <select
                value={selectedWorkerId}
                onChange={(e) => setSelectedWorkerId(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">{t('complaints.selectWorker')}</option>
                {workers.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.name} — {t(`workers.trades.${w.trade}`)}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={assignNote}
                onChange={(e) => setAssignNote(e.target.value)}
                placeholder={t('complaints.noteOptional')}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
              <button
                type="submit"
                disabled={busy || !selectedWorkerId}
                className="min-h-[44px] w-full rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primaryDark disabled:opacity-60"
              >
                {t('complaints.assignWorker')}
              </button>
            </form>
          )}

          {nextOptions.length > 0 && (
            <form
              onSubmit={handleStatusUpdate}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <h3 className="text-base font-bold text-slate-900">
                {t('complaints.updateStatus')}
              </h3>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">{t('complaints.updateStatus')}</option>
                {nextOptions.map((st) => (
                  <option key={st} value={st}>
                    {t(`complaints.statuses.${st}`)}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder={t('complaints.noteOptional')}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
              <button
                type="submit"
                disabled={busy || !nextStatus}
                className="min-h-[44px] w-full rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {t('complaints.updateStatus')}
              </button>
            </form>
          )}
        </section>
      )}

      {/* Timeline */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-bold text-slate-900">{t('complaints.timeline')}</h3>
        <ol className="mt-4 space-y-3 border-l-2 border-slate-200 pl-4">
          {(complaint.statusHistory || []).map((entry, idx) => (
            <li key={`${entry.status}-${idx}`} className="relative text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(entry.status)}`}>
                  {t(`complaints.statuses.${entry.status}`)}
                </span>
                <span className="text-xs text-slate-500">{formatIST(entry.timestamp)}</span>
                {entry.updatedBy?.name && (
                  <span className="text-xs text-slate-600">• {entry.updatedBy.name}</span>
                )}
              </div>
              {entry.note && <p className="mt-1 text-xs text-slate-700">{entry.note}</p>}
            </li>
          ))}
        </ol>
      </section>

      {/* Confirm Resolution Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {t('complaints.confirmResolution')}
            </h3>
            <form onSubmit={handleConfirmResolution} className="mt-4 space-y-4">
              <textarea
                rows={3}
                value={confirmNote}
                onChange={(e) => setConfirmNote(e.target.value)}
                placeholder={t('complaints.confirmResolutionNote')}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-primaryDark"
                >
                  {t('complaints.confirmResolution')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reopen Modal */}
      {reopenOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{t('complaints.reopen')}</h3>
            <form onSubmit={handleReopen} className="mt-4 space-y-4">
              <textarea
                rows={3}
                value={reopenNote}
                onChange={(e) => setReopenNote(e.target.value)}
                placeholder={t('complaints.noteOptional')}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReopenOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-700"
                >
                  {t('complaints.reopen')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rating Modal */}
      {rateOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{t('complaints.ratingTitle')}</h3>
            <form onSubmit={handleRate} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('complaints.stars')}
                </label>
                <select
                  value={stars}
                  onChange={(e) => setStars(Number(e.target.value))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} ★
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  {t('complaints.comment')}
                </label>
                <textarea
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRateOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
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
