import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Bell,
  Clock,
  Phone,
  PlusCircle,
  QrCode,
  RefreshCw,
  Timer,
  XCircle,
} from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Pagination from '../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatCountdown, formatIST } from '../utils/date';

export function outPassStatusClass(status) {
  switch (status) {
    case 'approved':
      return 'bg-emerald-100 text-emerald-900';
    case 'active':
      return 'bg-emerald-100 text-emerald-900';
    case 'returned':
      return 'bg-emerald-100 text-emerald-900';
    case 'late_return':
    case 'rejected':
    case 'expired':
      return 'bg-rose-100 text-rose-800';
    case 'cancelled':
      return 'bg-slate-100 text-slate-600';
    default:
      return 'bg-amber-100 text-amber-800';
  }
}

export default function OutPassPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();

  const isPendingAllocation = user?.role === 'student' && user?.allocationStatus === 'pending';

  const [activePass, setActivePass] = useState(null);
  const [settings, setSettings] = useState(null);
  const [wardenContact, setWardenContact] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');

  const [history, setHistory] = useState([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(!isPendingAllocation);
  const [error, setError] = useState('');

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [browserAlertEnabled, setBrowserAlertEnabled] = useState(
    () => localStorage.getItem('outpass_browser_alerts') === 'true'
  );
  const alertedPassRef = useRef('');

  // Request OutPass form
  const [fromInput, setFromInput] = useState('');
  const [toInput, setToInput] = useState('');
  const [reasonCategory, setReasonCategory] = useState('');
  const [reasonNote, setReasonNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Extension modal
  const [extOpen, setExtOpen] = useState(false);
  const [extToInput, setExtToInput] = useState('');
  const [extNote, setExtNote] = useState('');

  const loadData = useCallback(async () => {
    if (isPendingAllocation) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [activeRes, histRes, contactRes] = await Promise.all([
        api.get('/outpasses/my/active'),
        api.get('/outpasses/my', { params: { page, limit: 10 } }),
        api.get('/outpasses/my/warden-contact').catch(() => ({ data: { data: { contact: null } } })),
      ]);

      const aPass = activeRes.data?.data?.activePass || null;
      const outCfg = activeRes.data?.data?.settings || null;
      setActivePass(aPass);
      setSettings(outCfg);
      if (outCfg?.reasonCategories?.length && !reasonCategory) {
        setReasonCategory(outCfg.reasonCategories[0]);
      }
      setHistory(histRes.data?.data?.outPasses || []);
      setMeta(histRes.data?.meta || null);
      setWardenContact(contactRes.data?.data?.contact || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [isPendingAllocation, page, reasonCategory]);

  const refreshActiveOnly = useCallback(async () => {
    if (isPendingAllocation) return;
    try {
      const res = await api.get('/outpasses/my/active');
      setActivePass(res.data?.data?.activePass || null);
    } catch {
      // Ignore background refresh error
    }
  }, [isPendingAllocation]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Generate QR data URL whenever rotating totp payload updates
  useEffect(() => {
    let cancelled = false;
    if (!activePass?.totp?.qrPayload) {
      setQrDataUrl('');
      return undefined;
    }
    QRCode.toDataURL(activePass.totp.qrPayload, { width: 220, margin: 1 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [activePass?.totp?.qrPayload]);

  // 1-second timer for countdowns + auto-refresh when 30s TOTP step expires
  useEffect(() => {
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (activePass?.totp?.expiresAt && current >= new Date(activePass.totp.expiresAt).getTime()) {
        refreshActiveOnly();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [activePass?.totp?.expiresAt, refreshActiveOnly]);

  // Optional browser Notification at <= 5 minutes before end (only if user opted in)
  useEffect(() => {
    if (
      !browserAlertEnabled ||
      !activePass ||
      !['approved', 'active'].includes(activePass.status) ||
      !activePass.effectiveEnd
    ) {
      return;
    }
    const diffMs = new Date(activePass.effectiveEnd).getTime() - nowMs;
    if (diffMs > 0 && diffMs <= 5 * 60 * 1000 && alertedPassRef.current !== activePass._id) {
      alertedPassRef.current = activePass._id;
      if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
        // eslint-disable-next-line no-new
        new window.Notification(t('outPass.title'), {
          body: t('outPass.endingSoonBanner'),
        });
      }
    }
  }, [browserAlertEnabled, activePass, nowMs, t]);

  async function toggleBrowserAlerts() {
    if (browserAlertEnabled) {
      localStorage.setItem('outpass_browser_alerts', 'false');
      setBrowserAlertEnabled(false);
      return;
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      const perm =
        window.Notification.permission === 'granted'
          ? 'granted'
          : await window.Notification.requestPermission();
      if (perm !== 'granted') {
        showToast('Browser notifications blocked by browser settings', 'error');
        return;
      }
    }
    localStorage.setItem('outpass_browser_alerts', 'true');
    setBrowserAlertEnabled(true);
    showToast(t('outPass.browserAlertsOn'), 'success');
  }

  async function handleRequestSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/outpasses', {
        from: new Date(fromInput).toISOString(),
        to: new Date(toInput).toISOString(),
        reasonCategory,
        reasonNote: reasonNote.trim(),
      });
      showToast(t('outPass.requestSubmitted'), 'success');
      setFromInput('');
      setToInput('');
      setReasonNote('');
      loadData();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleExtensionSubmit(e) {
    e.preventDefault();
    if (!activePass) return;
    setSubmitting(true);
    try {
      await api.post(`/outpasses/${activePass._id}/extend`, {
        from: activePass.effectiveEnd,
        to: new Date(extToInput).toISOString(),
        note: extNote.trim(),
      });
      showToast(t('outPass.extensionSubmitted'), 'success');
      setExtOpen(false);
      setExtToInput('');
      setExtNote('');
      loadData();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelPass() {
    if (!activePass) return;
    setSubmitting(true);
    try {
      await api.post(`/outpasses/${activePass._id}/cancel`);
      showToast(t('outPass.cancelledMsg'), 'success');
      loadData();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  if (isPendingAllocation) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-slate-900">{t('outPass.title')}</h2>
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-950">
          <h3 className="text-base font-bold">{t('hostel.pendingAllocationTitle')}</h3>
          <p className="mt-1 text-sm text-amber-900">{t('hostel.pendingAllocationDesc')}</p>
        </div>
      </div>
    );
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  const endMs = activePass?.effectiveEnd ? new Date(activePass.effectiveEnd).getTime() : 0;
  const remainingMs = endMs ? endMs - nowMs : 0;
  const remainingMinutes = remainingMs > 0 ? remainingMs / 60000 : 0;
  const countdownText = activePass?.effectiveEnd ? formatCountdown(activePass.effectiveEnd, nowMs) : null;

  let countdownBadgeStyle = 'bg-emerald-50 border-emerald-200 text-emerald-900';
  if (activePass?.isOverdue || (remainingMs > 0 && remainingMinutes <= 5)) {
    countdownBadgeStyle = 'bg-rose-50 border-rose-300 text-rose-900';
  } else if (remainingMs > 0 && remainingMinutes <= 15) {
    countdownBadgeStyle = 'bg-amber-50 border-amber-300 text-amber-900';
  }

  const totpSecondsLeft = activePass?.totp?.expiresAt
    ? Math.max(0, Math.ceil((new Date(activePass.totp.expiresAt).getTime() - nowMs) / 1000))
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('outPass.title')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('outPass.subtitle')}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {wardenContact?.phone ? (
            <a
              href={`tel:${wardenContact.phone}`}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <Phone className="h-4 w-4" />
              <span>
                {t('outPass.callWarden')}: {wardenContact.name}
              </span>
            </a>
          ) : (
            <span className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500">
              {t('outPass.noWardenContact')}
            </span>
          )}

          <button
            type="button"
            onClick={toggleBrowserAlerts}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition ${
              browserAlertEnabled
                ? 'border-brand-primary/30 bg-brand-primarySoft text-brand-primaryDark'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Bell className="h-4 w-4" />
            <span>
              {browserAlertEnabled ? t('outPass.browserAlertsOn') : t('outPass.enableBrowserAlerts')}
            </span>
          </button>
        </div>
      </div>

      {/* Active / My Pass Screen OR New Pass Form */}
      {activePass ? (
        <section className="campus-card space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900">{t('outPass.myPassTitle')}</h3>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${outPassStatusClass(
                  activePass.status
                )}`}
              >
                {t(`outPass.statuses.${activePass.status}`)}
              </span>
              {activePass.isOverdue && (
                <span className="rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white">
                  {t('outPass.lateBy', { minutes: activePass.overdueMinutes })}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {activePass.canRequestExtension && (
                <button
                  type="button"
                  onClick={() => setExtOpen(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-accent px-3.5 text-xs font-bold text-brand-accentText hover:brightness-95"
                >
                  <PlusCircle className="h-4 w-4" />
                  <span>{t('outPass.requestExtension')}</span>
                </button>
              )}
              {['requested', 'approved'].includes(activePass.status) && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCancelPass}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <XCircle className="h-4 w-4" />
                  <span>{t('outPass.cancelPass')}</span>
                </button>
              )}
            </div>
          </div>

          {activePass.endingSoon && (
            <div className="flex items-center gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{t('outPass.endingSoonBanner')}</span>
            </div>
          )}

          {/* Countdown & Effective Window */}
          <div className={`rounded-2xl border p-4 ${countdownBadgeStyle}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase">
                <Timer className="h-4 w-4" />
                <span>{t('outPass.remainingWindow')}</span>
              </div>
              <span className="font-mono text-xl font-extrabold">
                {activePass.isOverdue
                  ? t('outPass.lateBy', { minutes: activePass.overdueMinutes })
                  : countdownText || '-'}
              </span>
            </div>
            <p className="mt-1 text-xs">
              {t('outPass.effectiveWindow')}: {formatIST(activePass.effectiveStart)} →{' '}
              {formatIST(activePass.effectiveEnd)}
            </p>
          </div>

          {/* Rotating QR + 6-digit TOTP Code */}
          {activePass.totp && (
            <div className="grid grid-cols-1 items-center gap-6 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 md:grid-cols-2">
              <div className="flex flex-col items-center justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Out Pass Gate QR"
                    className="h-48 w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
                  />
                ) : (
                  <div className="flex h-48 w-48 items-center justify-center rounded-xl border border-slate-200 bg-white">
                    <QrCode className="h-12 w-12 text-slate-300" />
                  </div>
                )}
              </div>

              <div className="space-y-3 text-center md:text-left">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  {t('outPass.rotatingCodeTitle')}
                </p>
                <p className="font-mono text-4xl font-extrabold tracking-[0.2em] text-slate-900">
                  {activePass.totp.code}
                </p>
                <div className="flex items-center justify-center gap-2 text-xs font-semibold text-brand-primary md:justify-start">
                  <Clock className="h-4 w-4" />
                  <span>{t('outPass.codeExpiresIn', { seconds: totpSecondsLeft })}</span>
                  <button
                    type="button"
                    onClick={refreshActiveOnly}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    <RefreshCw className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Segment & Movement Timeline */}
          <div>
            <h4 className="mb-2 text-sm font-bold text-slate-900">{t('outPass.timeline')}</h4>
            <div className="space-y-2 border-l-2 border-slate-200 pl-4 text-xs">
              {(activePass.segments || []).map((seg, i) => (
                <div key={seg._id || i} className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold uppercase text-slate-800">{seg.kind}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                      {t(`outPass.segmentStatuses.${seg.status}`)}
                    </span>
                    <span className="text-slate-600">
                      {formatIST(seg.from)} → {formatIST(seg.to)}
                    </span>
                  </div>
                  {seg.note && <p className="text-slate-500">{seg.note}</p>}
                </div>
              ))}
              {(activePass.movements || []).map((m, i) => (
                <div key={`mov-${i}`} className="flex flex-wrap items-center gap-2 font-semibold text-brand-primary">
                  <span>Gate {m.type}</span>
                  <span>• {formatIST(m.at)}</span>
                  <span>({m.method})</span>
                  {m.lateByMinutes > 0 && (
                    <span className="text-rose-700">
                      • {t('outPass.lateBy', { minutes: m.lateByMinutes })}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : (
        <section className="campus-card space-y-4 p-6">
          <div>
            <h3 className="text-base font-bold text-slate-900">{t('outPass.requestTitle')}</h3>
            {settings && (
              <p className="mt-1 text-xs text-slate-500">
                {t('outPass.rulesHint', {
                  start: settings.allowedStart,
                  end: settings.allowedEnd,
                  hours: settings.maxHoursPerPass,
                  weekly: settings.maxPassesPerWeek,
                  ext: settings.maxExtensions,
                })}
              </p>
            )}
          </div>

          <form onSubmit={handleRequestSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('outPass.from')}
                </label>
                <input
                  type="datetime-local"
                  required
                  value={fromInput}
                  onChange={(e) => setFromInput(e.target.value)}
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
                  value={toInput}
                  onChange={(e) => setToInput(e.target.value)}
                  className="campus-input mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('outPass.reasonCategory')}
                </label>
                <select
                  value={reasonCategory}
                  onChange={(e) => setReasonCategory(e.target.value)}
                  className="campus-input mt-1"
                >
                  {(settings?.reasonCategories || ['Home Visit', 'Medical', 'Other']).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('outPass.reasonNote')}
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={reasonNote}
                  onChange={(e) => setReasonNote(e.target.value)}
                  className="campus-input mt-1"
                />
              </div>
            </div>

            <button type="submit" disabled={submitting} className="campus-btn-primary">
              {t('outPass.submitRequest')}
            </button>
          </form>
        </section>
      )}

      {/* History */}
      <section className="space-y-3">
        <h3 className="text-base font-bold text-slate-900">{t('outPass.historyTitle')}</h3>
        {history.length === 0 ? (
          <EmptyState message={t('outPass.emptyHistory')} />
        ) : (
          <div className="space-y-2.5">
            {history.map((item) => (
              <div
                key={item._id}
                className="campus-card flex flex-wrap items-center justify-between gap-3 p-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-semibold ${outPassStatusClass(
                        item.status
                      )}`}
                    >
                      {t(`outPass.statuses.${item.status}`)}
                    </span>
                    <span className="font-bold text-slate-900">{item.reasonCategory}</span>
                    {item.isOverdue && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
                        {t('outPass.lateBy', { minutes: item.overdueMinutes })}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600">
                    {formatIST(item.effectiveStart)} → {formatIST(item.effectiveEnd)}
                  </p>
                  {item.rejectionReason && (
                    <p className="text-rose-700">Reason: {item.rejectionReason}</p>
                  )}
                </div>
                <span className="text-slate-400">{formatIST(item.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
        <Pagination meta={meta} onPageChange={setPage} />
      </section>

      {/* Extension Modal */}
      {extOpen && activePass && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{t('outPass.requestExtension')}</h3>
            <form onSubmit={handleExtensionSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('outPass.extensionFrom')}
                </label>
                <input
                  type="text"
                  readOnly
                  value={formatIST(activePass.effectiveEnd)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-100 px-3 text-sm text-slate-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('outPass.extensionTo')}
                </label>
                <input
                  type="datetime-local"
                  required
                  value={extToInput}
                  onChange={(e) => setExtToInput(e.target.value)}
                  className="campus-input mt-1"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('outPass.extensionNote')}
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={extNote}
                  onChange={(e) => setExtNote(e.target.value)}
                  className="campus-input mt-1"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setExtOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium"
                >
                  {t('app.cancel')}
                </button>
                <button type="submit" disabled={submitting} className="campus-btn-primary">
                  {t('outPass.requestExtension')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
