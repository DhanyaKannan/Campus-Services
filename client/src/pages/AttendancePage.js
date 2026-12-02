import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  Edit3,
  MapPin,
  Plus,
  QrCode,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import api, { getErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatIST } from '../utils/date';

function statusBadge(status) {
  switch (status) {
    case 'present':
      return 'bg-emerald-100 text-emerald-800';
    case 'on_outpass':
      return 'bg-info/15 text-info';
    case 'on_leave':
      return 'bg-amber-100 text-amber-900';
    case 'absent':
      return 'bg-rose-100 text-rose-800';
    default:
      return 'bg-slate-100 text-slate-700';
  }
}

export default function AttendancePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();

  const isStudent = user?.role === 'student';
  const isPendingAllocation = isStudent && user?.allocationStatus === 'pending';

  if (isStudent) {
    return <StudentAttendanceView isPending={isPendingAllocation} t={t} showToast={showToast} />;
  }
  return <WardenAttendanceView user={user} t={t} showToast={showToast} />;
}

function StudentAttendanceView({ isPending, t, showToast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(!isPending);
  const [error, setError] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [scanning, setScanning] = useState(false);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);

  const loadMyAttendance = useCallback(async () => {
    if (isPending) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/attendance/my');
      const d = res.data?.data || null;
      setData(d);
      if (d?.openSessions?.length > 0 && !selectedSessionId) {
        setSelectedSessionId(d.openSessions[0]._id);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [isPending, selectedSessionId]);

  useEffect(() => {
    loadMyAttendance();
  }, [loadMyAttendance]);

  const stopScanner = useCallback(() => {
    setScanning(false);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => () => stopScanner(), [stopScanner]);

  async function submitMark(sessionId, candidateCode, method) {
    if (!consentChecked) {
      showToast(t('attendance.consentCheckbox'), 'error');
      return;
    }
    if (!navigator.geolocation) {
      showToast('Browser geolocation is not supported on this device.', 'error');
      return;
    }

    setSubmitting(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await api.post(`/attendance/sessions/${sessionId}/mark`, {
            code: candidateCode.trim(),
            method,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyMeters: Math.round(pos.coords.accuracy || 0),
            geoConsent: true,
          });
          showToast(t('attendance.markedSuccess'), 'success');
          setCode('');
          loadMyAttendance();
        } catch (err) {
          showToast(getErrorMessage(err), 'error');
        } finally {
          setSubmitting(false);
        }
      },
      (geoErr) => {
        setSubmitting(false);
        showToast(geoErr.message || 'Could not acquire GPS location.', 'error');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function startScanner() {
    if (!consentChecked) {
      showToast(t('attendance.consentCheckbox'), 'error');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast(t('gate.cameraUnsupported'), 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
          scanTick();
        }
      }, 100);
    } catch {
      showToast(t('gate.cameraUnsupported'), 'error');
    }
  }

  function scanTick() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const qr = jsQR(imageData.data, imageData.width, imageData.height);
      if (qr?.data) {
        try {
          const parsed = JSON.parse(qr.data);
          if (parsed.sessionId && parsed.code) {
            stopScanner();
            setSelectedSessionId(parsed.sessionId);
            setCode(parsed.code);
            submitMark(parsed.sessionId, parsed.code, 'qr');
            return;
          }
        } catch {
          // Ignore unrelated QR payloads
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanTick);
  }

  if (isPending) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-slate-900">{t('attendance.title')}</h2>
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-950">
          <h3 className="text-base font-bold">{t('hostel.pendingAllocationTitle')}</h3>
          <p className="mt-1 text-sm text-amber-900">{t('hostel.pendingAllocationDesc')}</p>
        </div>
      </div>
    );
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={loadMyAttendance} />;

  const openSession = (data?.openSessions || []).find((s) => s._id === selectedSessionId) || data?.openSessions?.[0];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">{t('attendance.title')}</h2>
        <p className="mt-1 text-sm text-slate-600">{t('attendance.subtitle')}</p>
      </div>

      {/* Summary Cards */}
      {data?.summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="campus-card p-4">
            <p className="text-xs font-semibold text-slate-500">{t('attendance.percentage')}</p>
            <p className="mt-1 text-2xl font-extrabold text-brand-primary">
              {data.summary.percentage}%
            </p>
          </div>
          <div className="campus-card p-4">
            <p className="text-xs font-semibold text-slate-500">{t('attendance.counts.present')}</p>
            <p className="mt-1 text-2xl font-extrabold text-emerald-700">{data.summary.present}</p>
          </div>
          <div className="campus-card p-4">
            <p className="text-xs font-semibold text-slate-500">{t('attendance.counts.on_outpass')}</p>
            <p className="mt-1 text-2xl font-extrabold text-info">{data.summary.on_outpass}</p>
          </div>
          <div className="campus-card p-4">
            <p className="text-xs font-semibold text-slate-500">{t('attendance.counts.on_leave')}</p>
            <p className="mt-1 text-2xl font-extrabold text-amber-700">{data.summary.on_leave}</p>
          </div>
          <div className="campus-card p-4">
            <p className="text-xs font-semibold text-slate-500">{t('attendance.counts.absent')}</p>
            <p className="mt-1 text-2xl font-extrabold text-rose-600">{data.summary.absent}</p>
          </div>
        </div>
      )}

      {/* Active Session Marking Panel */}
      <section className="campus-card space-y-4 p-6">
        {!openSession ? (
          <EmptyState message={t('attendance.noOpenSessions')} />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {openSession.blockName} ({openSession.level}) • {openSession.date}
                </h3>
                <p className="text-xs text-slate-500">
                  {formatIST(openSession.windowStart)} → {formatIST(openSession.windowEnd)}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${statusBadge(
                  openSession.myStatus
                )}`}
              >
                {t(`attendance.statuses.${openSession.myStatus}`)}
              </span>
            </div>

            {openSession.myStatus === 'not_marked' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-brand-primary/25 bg-brand-primarySoft/70 p-4 text-xs text-brand-ink space-y-2">
                  <div className="flex items-center gap-2 font-bold text-brand-primaryDark">
                    <MapPin className="h-4 w-4" />
                    <span>{t('attendance.consentTitle')}</span>
                  </div>
                  <p>
                    {t('attendance.consentDesc', {
                      radius: openSession.radiusMeters,
                      accuracy: openSession.maxAccuracyMeters,
                    })}
                  </p>
                  <label className="flex items-center gap-2 font-semibold text-slate-900 pt-1">
                    <input
                      type="checkbox"
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    <span>{t('attendance.consentCheckbox')}</span>
                  </label>
                </div>

                {!scanning ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitMark(openSession._id, code, 'code');
                    }}
                    className="flex flex-wrap items-end gap-3"
                  >
                    <div className="flex-1 min-w-[180px]">
                      <label className="block text-xs font-semibold text-slate-700">
                        {t('attendance.codeInputLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        pattern="\d{6}"
                        placeholder="000000"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        className="campus-input mt-1 font-mono text-lg tracking-widest"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting || !consentChecked}
                      className="campus-btn-primary"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      <span>
                        {submitting ? t('attendance.marking') : t('attendance.markPresentBtn')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={startScanner}
                      disabled={!consentChecked}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Camera className="h-4 w-4" />
                      <span>{t('attendance.scanQrBtn')}</span>
                    </button>
                  </form>
                ) : (
                  <div className="space-y-2">
                    <video ref={videoRef} className="w-full max-w-sm rounded-xl border border-slate-200" />
                    <canvas ref={canvasRef} className="hidden" />
                    <button
                      type="button"
                      onClick={stopScanner}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>{t('attendance.stopScanBtn')}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Personal Attendance History */}
      <section className="campus-card p-6 space-y-3">
        <h3 className="text-base font-bold text-slate-900">{t('attendance.myHistoryTitle')}</h3>
        {!data?.history?.length ? (
          <EmptyState message={t('attendance.noSessions')} />
        ) : (
          <div className="divide-y divide-slate-100">
            {data.history.map((rec) => (
              <div
                key={rec._id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
              >
                <div>
                  <p className="font-bold text-slate-900">
                    {rec.sessionId?.date || formatIST(rec.createdAt)} • {rec.blockId?.name} ({rec.level})
                  </p>
                  <p className="text-slate-500">
                    {rec.markedAt ? `Marked: ${formatIST(rec.markedAt)}` : ''}
                    {rec.overrideReason ? ` • ${rec.overrideReason}` : ''}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 font-semibold ${statusBadge(rec.status)}`}>
                  {t(`attendance.statuses.${rec.status}`)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function WardenAttendanceView({ user, t, showToast }) {
  const [tab, setTab] = useState('sessions');
  const [blocks, setBlocks] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [detail, setDetail] = useState(null);
  const [liveCode, setLiveCode] = useState(null);
  const [qrUrl, setQrUrl] = useState('');
  const [summary, setSummary] = useState({ totalSessions: 0, students: [] });
  const [loading, setLoading] = useState(true);

  const [newForm, setNewForm] = useState({
    blockId: '',
    level: '',
    windowStart: new Date(Date.now() - 5 * 60 * 1000).toISOString().slice(0, 16),
    windowEnd: new Date(Date.now() + 25 * 60 * 1000).toISOString().slice(0, 16),
  });
  const [filterBlockId, setFilterBlockId] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [overrideForm, setOverrideForm] = useState({ status: 'present', reason: '' });
  const [saving, setSaving] = useState(false);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, bRes] = await Promise.all([
        api.get('/attendance/sessions'),
        user?.role === 'warden' ? api.get('/hostel/warden/scope') : api.get('/hostel/blocks'),
      ]);
      const sessList = sRes.data?.data?.sessions || [];
      setSessions(sessList);
      if (sessList.length > 0 && !selectedSessionId) {
        setSelectedSessionId(sessList[0]._id);
      }

      if (user?.role === 'warden') {
        const pairs = bRes.data?.data?.pairs || [];
        const uniqueBlocks = [];
        const seen = new Set();
        pairs.forEach((p) => {
          if (!seen.has(String(p.blockId))) {
            seen.add(String(p.blockId));
            uniqueBlocks.push({ _id: p.blockId, name: p.blockName, hostelType: p.hostelType });
          }
        });
        setBlocks(uniqueBlocks);
        if (uniqueBlocks.length > 0 && !newForm.blockId) {
          setNewForm((f) => ({ ...f, blockId: uniqueBlocks[0]._id }));
        }
      } else {
        const allBlocks = (bRes.data?.data?.blocks || []).filter((b) => b.active);
        setBlocks(allBlocks);
        if (allBlocks.length > 0 && !newForm.blockId) {
          setNewForm((f) => ({ ...f, blockId: allBlocks[0]._id }));
        }
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [user?.role, showToast, selectedSessionId, newForm.blockId]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const loadSessionDetailAndCode = useCallback(async () => {
    if (!selectedSessionId) {
      setDetail(null);
      setLiveCode(null);
      setQrUrl('');
      return;
    }
    try {
      const [dRes, cRes] = await Promise.all([
        api.get(`/attendance/sessions/${selectedSessionId}`),
        api.get(`/attendance/sessions/${selectedSessionId}/live-code`),
      ]);
      setDetail(dRes.data?.data || null);
      const lc = cRes.data?.data?.liveCode || null;
      setLiveCode(lc);
      if (lc?.qrPayload) {
        const url = await QRCode.toDataURL(lc.qrPayload, { width: 180, margin: 1 });
        setQrUrl(url);
      } else {
        setQrUrl('');
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }, [selectedSessionId, showToast]);

  useEffect(() => {
    loadSessionDetailAndCode();
    if (!selectedSessionId) return undefined;
    const timer = setInterval(loadSessionDetailAndCode, 5000);
    return () => clearInterval(timer);
  }, [selectedSessionId, loadSessionDetailAndCode]);

  const loadSummary = useCallback(async () => {
    try {
      const params = {};
      if (filterBlockId) params.blockId = filterBlockId;
      if (filterFrom) params.from = filterFrom;
      if (filterTo) params.to = filterTo;
      const res = await api.get('/attendance/summary', { params });
      setSummary(res.data?.data || { totalSessions: 0, students: [] });
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }, [filterBlockId, filterFrom, filterTo, showToast]);

  useEffect(() => {
    if (tab === 'summary') loadSummary();
  }, [tab, loadSummary]);

  async function handleOpenSession(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post('/attendance/sessions', {
        blockId: newForm.blockId,
        level: newForm.level,
        windowStart: new Date(newForm.windowStart).toISOString(),
        windowEnd: new Date(newForm.windowEnd).toISOString(),
      });
      const created = res.data?.data?.session;
      showToast(t('attendance.sessionOpened'), 'success');
      await loadInitial();
      if (created?._id) setSelectedSessionId(created._id);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleCloseSession() {
    if (!selectedSessionId) return;
    try {
      await api.post(`/attendance/sessions/${selectedSessionId}/close`);
      showToast(t('attendance.sessionClosed'), 'success');
      loadSessionDetailAndCode();
      loadInitial();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  async function handleOverrideSubmit(e) {
    e.preventDefault();
    if (!overrideTarget || !selectedSessionId) return;
    setSaving(true);
    try {
      await api.patch(`/attendance/sessions/${selectedSessionId}/override`, {
        studentId: overrideTarget.studentId,
        status: overrideForm.status,
        reason: overrideForm.reason,
      });
      showToast(t('attendance.overrideSaved'), 'success');
      setOverrideTarget(null);
      loadSessionDetailAndCode();
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleExportCsv() {
    try {
      const params = {};
      if (filterBlockId) params.blockId = filterBlockId;
      if (filterFrom) params.from = filterFrom;
      if (filterTo) params.to = filterTo;
      const res = await api.get('/attendance/export', { params, responseType: 'blob' });
      const blobUrl = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = 'hostel-attendance.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  }

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('attendance.title')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('attendance.subtitle')}</p>
        </div>

        <div className="campus-card flex gap-1.5 p-1.5">
          <button
            type="button"
            onClick={() => setTab('sessions')}
            className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold ${
              tab === 'sessions' ? 'bg-brand-primary text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t('attendance.sessionsListTitle')}
          </button>
          <button
            type="button"
            onClick={() => setTab('summary')}
            className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold ${
              tab === 'summary' ? 'bg-brand-primary text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t('attendance.summaryTab')}
          </button>
        </div>
      </div>

      {tab === 'sessions' && (
        <div className="space-y-6">
          {/* Open New Session */}
          <form onSubmit={handleOpenSession} className="campus-card p-5 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Plus className="h-4 w-4 text-brand-primary" />
              <span>{t('attendance.openSessionTitle')}</span>
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('attendance.blockLabel')}
                </label>
                <select
                  required
                  value={newForm.blockId}
                  onChange={(e) => setNewForm({ ...newForm, blockId: e.target.value })}
                  className="campus-input mt-1"
                >
                  {blocks.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({t(`hostel.${b.hostelType}`)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('attendance.levelLabel')}
                </label>
                <select
                  value={newForm.level}
                  onChange={(e) => setNewForm({ ...newForm, level: e.target.value })}
                  className="campus-input mt-1"
                >
                  <option value="">{t('attendance.allScopedLevels')}</option>
                  <option value="UG">UG</option>
                  <option value="PG">PG</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('attendance.windowStart')}
                </label>
                <input
                  type="datetime-local"
                  required
                  value={newForm.windowStart}
                  onChange={(e) => setNewForm({ ...newForm, windowStart: e.target.value })}
                  className="campus-input mt-1"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('attendance.windowEnd')}
                </label>
                <input
                  type="datetime-local"
                  required
                  value={newForm.windowEnd}
                  onChange={(e) => setNewForm({ ...newForm, windowEnd: e.target.value })}
                  className="campus-input mt-1"
                />
              </div>
              <button
                type="submit"
                disabled={saving || !newForm.blockId}
                className="campus-btn-primary w-full"
              >
                {t('attendance.openAction')}
              </button>
            </div>
          </form>

          {/* Session Picker + Live Display */}
          {sessions.length === 0 ? (
            <EmptyState message={t('attendance.noSessions')} />
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="campus-card p-4 space-y-2 lg:col-span-1 max-h-[540px] overflow-y-auto">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  {t('attendance.sessionsListTitle')}
                </h3>
                {sessions.map((s) => (
                  <button
                    key={s._id}
                    type="button"
                    onClick={() => setSelectedSessionId(s._id)}
                    className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                      selectedSessionId === s._id
                        ? 'border-brand-primary bg-brand-primarySoft'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold text-slate-900">
                      <span>
                        {s.blockId?.name} ({s.coveredLevels?.join('/')})
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] ${
                          s.status === 'open'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {s.status.toUpperCase()}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-500">
                      {s.date} • P:{s.counts?.present || 0} / A:{s.counts?.absent || 0} / OP:
                      {s.counts?.on_outpass || 0}
                    </p>
                  </button>
                ))}
              </div>

              <div className="space-y-4 lg:col-span-2">
                {detail && (
                  <>
                    {/* Live Code Card */}
                    {liveCode?.status === 'open' && (
                      <div className="campus-card flex flex-wrap items-center justify-between gap-4 border-brand-primary/25 bg-gradient-to-br from-brand-primarySoft to-white p-6">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs font-bold uppercase text-brand-primaryDark">
                            <QrCode className="h-4 w-4" />
                            <span>{t('attendance.liveCodeTitle')}</span>
                          </div>
                          <p className="font-mono text-5xl font-black tracking-[0.25em] text-brand-ink">
                            {liveCode.code}
                          </p>
                          <p className="text-xs text-slate-600">{t('attendance.liveCodeHint')}</p>
                          <div className="flex items-center gap-3 pt-1">
                            <span className="rounded-full bg-brand-primarySoft px-2.5 py-0.5 text-xs font-bold text-brand-primaryDark">
                              {t('attendance.expiresIn', { seconds: liveCode.remainingSeconds })}
                            </span>
                            <button
                              type="button"
                              onClick={handleCloseSession}
                              className="text-xs font-semibold text-rose-700 hover:underline"
                            >
                              {t('attendance.closeSession')}
                            </button>
                          </div>
                        </div>
                        {qrUrl && (
                          <img
                            src={qrUrl}
                            alt="Attendance Session QR"
                            className="h-36 w-36 rounded-xl border border-slate-200 bg-white p-2"
                          />
                        )}
                      </div>
                    )}

                    {/* Live Counts */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                      <div className="campus-card p-3">
                        <p className="text-[11px] font-semibold text-slate-500">
                          {t('attendance.counts.present')}
                        </p>
                        <p className="text-xl font-extrabold text-emerald-600">
                          {detail.counts.present}
                        </p>
                      </div>
                      <div className="campus-card p-3">
                        <p className="text-[11px] font-semibold text-slate-500">
                          {t('attendance.counts.on_outpass')}
                        </p>
                        <p className="text-xl font-extrabold text-info">
                          {detail.counts.on_outpass}
                        </p>
                      </div>
                      <div className="campus-card p-3">
                        <p className="text-[11px] font-semibold text-slate-500">
                          {t('attendance.counts.on_leave')}
                        </p>
                        <p className="text-xl font-extrabold text-amber-700">
                          {detail.counts.on_leave}
                        </p>
                      </div>
                      <div className="campus-card p-3">
                        <p className="text-[11px] font-semibold text-slate-500">
                          {t('attendance.counts.absent')}
                        </p>
                        <p className="text-xl font-extrabold text-rose-600">
                          {detail.counts.absent}
                        </p>
                      </div>
                      <div className="campus-card p-3">
                        <p className="text-[11px] font-semibold text-slate-500">
                          {t('attendance.counts.notYetMarked')}
                        </p>
                        <p className="text-xl font-extrabold text-slate-700">
                          {detail.counts.notYetMarked}
                        </p>
                      </div>
                    </div>

                    {/* Roster Table */}
                    <div className="campus-card p-5 space-y-3">
                      <h4 className="text-sm font-bold text-slate-900">
                        {t('attendance.rosterTitle')} ({detail.roster.length})
                      </h4>
                      <div className="divide-y divide-slate-100">
                        {detail.roster.map((row) => (
                          <div
                            key={row.studentId}
                            className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                          >
                            <div>
                              <p className="font-bold text-slate-900">
                                {row.name} ({row.rollNumber}) • {row.level} • Room {row.roomNumber}
                              </p>
                              <p className="text-slate-500">
                                {row.locationProof
                                  ? `${Math.round(row.locationProof.distanceMeters)}m • acc ${Math.round(
                                      row.locationProof.accuracyMeters
                                    )}m • net: ${row.locationProof.onCampusNetwork}`
                                  : row.overrideReason || ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded-full px-2.5 py-0.5 font-semibold ${statusBadge(
                                  row.status
                                )}`}
                              >
                                {t(`attendance.statuses.${row.status}`)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setOverrideTarget(row);
                                  setOverrideForm({
                                    status: row.status === 'present' ? 'absent' : 'present',
                                    reason: '',
                                  });
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <Edit3 className="h-3 w-3" />
                                <span>{t('attendance.overrideAction')}</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'summary' && (
        <div className="space-y-4">
          <div className="campus-card flex flex-wrap items-end gap-3 p-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t('attendance.blockLabel')}
              </label>
              <select
                value={filterBlockId}
                onChange={(e) => setFilterBlockId(e.target.value)}
                className="mt-1 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
              >
                <option value="">All</option>
                {blocks.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">From</label>
              <input
                type="date"
                value={filterFrom}
                onChange={(e) => setFilterFrom(e.target.value)}
                className="mt-1 min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">To</label>
              <input
                type="date"
                value={filterTo}
                onChange={(e) => setFilterTo(e.target.value)}
                className="mt-1 min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-brand-primary/30 bg-brand-primarySoft px-4 text-xs font-semibold text-brand-primaryDark hover:bg-brand-primary/15"
            >
              <Download className="h-4 w-4" />
              <span>{t('attendance.exportCsv')}</span>
            </button>
          </div>

          {summary.students.length === 0 ? (
            <EmptyState message={t('attendance.noSessions')} />
          ) : (
            <div className="campus-card overflow-x-auto p-5">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Roll No</th>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Block</th>
                    <th className="py-2 pr-3">{t('attendance.counts.present')}</th>
                    <th className="py-2 pr-3">{t('attendance.counts.absent')}</th>
                    <th className="py-2 pr-3">{t('attendance.counts.on_outpass')}</th>
                    <th className="py-2">{t('attendance.percentage')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.students.map((st) => (
                    <tr key={st.studentId}>
                      <td className="py-2.5 pr-3 font-mono font-bold">{st.rollNumber}</td>
                      <td className="py-2.5 pr-3">{st.name}</td>
                      <td className="py-2.5 pr-3">
                        {st.blockName} ({st.level})
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-emerald-700">{st.present}</td>
                      <td className="py-2.5 pr-3 font-semibold text-rose-700">{st.absent}</td>
                      <td className="py-2.5 pr-3">{st.on_outpass}</td>
                      <td className="py-2.5 font-extrabold text-brand-primary">{st.percentage}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Override Modal */}
      {overrideTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">{t('attendance.overrideTitle')}</h3>
            <p className="mt-1 text-xs text-slate-600">
              {overrideTarget.name} ({overrideTarget.rollNumber})
            </p>
            <form onSubmit={handleOverrideSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Status</label>
                <select
                  value={overrideForm.status}
                  onChange={(e) => setOverrideForm({ ...overrideForm, status: e.target.value })}
                  className="campus-input mt-1"
                >
                  <option value="present">{t('attendance.statuses.present')}</option>
                  <option value="absent">{t('attendance.statuses.absent')}</option>
                  <option value="on_leave">{t('attendance.statuses.on_leave')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('attendance.overrideReasonLabel')}
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={3}
                  value={overrideForm.reason}
                  onChange={(e) => setOverrideForm({ ...overrideForm, reason: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOverrideTarget(null)}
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
